import { rpxToStyleLength } from "@/utils/styleLength";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { View, Text, Image } from "@tarojs/components";
import Taro, { useDidShow, useDidHide, usePullDownRefresh, useUnload } from "@tarojs/taro";

import TigLayout from "@/components/tig/tig-layout/TigLayout";
import MainHeader from "@/components/mainHeader";
import FormatPrice from "@/components/format-price/FormatPrice";
import ActivityCard, { isActivityVisible } from "@/components/masonry/ActivityCard";
import { getCart, updateCartItemData, updateCartCheck, removeCartItemData } from "@/api/cart/cart";
import { getCollectProduct, updateCollectProduct } from "@/api/product/product";
import { getDeliveryOptions } from "@/api/store/store";
import { useConfigStore } from "@/store/config";
import { useThemeStore } from "@/store/theme";
import { useCartStore } from "@/store/cart";
import { useUserStore } from "@/store/user";
import { useTabbarDerived } from "@/store/tabbar";
import { useProductStyle } from "@/hooks";
import { usePageGuards } from "@/utils/pageMixin";
import { productImage } from "@/utils/format";
import { redirect, getSkuValueList, getSkuValueText, toStoreOrShopHome, isOverseas } from "@/utils";
import { isProductUnavailable } from "@/utils/productSale";
import { t } from "@/utils/i18n";
import type { updateCartCheckitem } from "@/types/cart/cart";

import { createKeyedLatestTaskScheduler, createLatestRequestGuard } from "./src/cartAsync";
import Checkbox from "./src/Checkbox";
import NumberStepper from "./src/NumberStepper";
import WholesaleCartStepper from "@/components/wholesale/WholesaleCartStepper";
import { useWholesaleCart } from "@/hooks/useWholesaleCart";
import CartHeard from "./src/CartHeard";
import ToLogin from "./src/ToLogin";
import Detail from "./src/Detail";
// DiscountInfo 已上移到共享组件（订单确认页 totalCard 复用），本地文件保留一份过渡副本
import DiscountInfo from "@/components/product/DiscountInfo/DiscountInfo";
import DeliveryProductPop from "./src/DeliveryProductPop";
import Recommend from "@/components/recommend";
import EmptyBox from "@/components/empty-box/EmptyBox";
import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import CartSwipe from "./src/CartSwipe";
import { groupCartLines, isInvalidCartLine } from "./src/cartGroups";

import "./src/CartProductCard.scss";
import "./index.scss";
import "./cart-h5.scss";

const isH5 = process.env.TARO_ENV === "h5";

/**
 * 购物车页（自旧 pages/cart/index.vue 移植）
 * - 按店铺分组展示购物车商品
 * - 支持单选/全选商品、修改数量、删除商品
 * - 显示商品优惠信息和价格计算
 * - 提供结算入口和推荐商品展示
 *
 * 状态策略：旧版为 Vue reactive 直接改写 cartList 内部字段（勾选联动/全选/预售剔除等
 * 均为就地 mutation），沿用工程内 Specification 移植先例（可变 ref + 手动 rerender）
 * 逐行保留原状态机。
 */
export default function Cart() {
    usePageGuards();
    const cartStoreSetCartCount = useCartStore((s) => s.setCartCount);
    const configStoreCommonHeaderHeight = useConfigStore((s) => s.commonHeaderHeight);
    const configStoreCloseOrder = useConfigStore((s) => s.closeOrder);
    const configStoreIsGuestLikeGoods = useConfigStore((s) => s.isGuestLikeGoods);
    const themeStyle = useThemeStore((s) => s.themeStyle);
    const { currentActiveValue: tabbarCurrentActiveValue } = useTabbarDerived();

    // ===================== 旧 onShow/onHide/onUnload 生命周期 =====================
    const isCartPageActiveRef = useRef(true);
    const hasCartMutationFailureRef = useRef(false);

    useDidShow(() => {
        isCartPageActiveRef.current = true;
        // 对应旧 uni.hideTabBar()：React 版 tabbar 由 TigLayout 自定义渲染（TigTabbar），
        // 不存在原生 tabBar，无需隐藏。
        getCartList();
    });

    // H5 已有顶部刷新指示，避免叠加居中的加载框。
    usePullDownRefresh(() => {
        void getCartList(isH5).finally(() => Taro.stopPullDownRefresh());
    });

    useDidHide(() => {
        isCartPageActiveRef.current = false;
        invalidateCartListRequest();
    });

    useUnload(() => {
        isCartPageActiveRef.current = false;
        invalidateCartListRequest();
        void cartMutationScheduler.close({ flush: true });
    });

    const [, rerender] = useReducer((c: number) => c + 1, 0);

    const cartListRef = useRef<any[]>([]);
    // 旧 cartList ref 的读取封装（模板与逻辑直接读 ref，渲染由 rerender 驱动）
    const cartList = cartListRef.current;

    const totalRef = useRef<any>({
        checkedCount: 0,
        discountAfter: 0,
        discountCouponAmount: 0,
        discountProductPromotionAmount: 0,
        discountSeckillAmount: 0,
        discountTimeDiscountAmount: 0,
        discounts: 0,
        productAmount: 0,
        totalCount: 0
    });
    const total = totalRef.current;

    const [cartManage, setCartManage] = useState(false);
    const cartManageRef = useRef(false);
    const editSelectionRef = useRef(new Set<number>());
    const allCheckedRef = useRef(false);
    const allChecked = allCheckedRef.current;

    const [isLoad, setIsLoad] = useState(true);
    /** 购物车加载失败（非 401）：此前静默落「空购物车」假象，现落错误态+重试 */
    const [cartLoadFailed, setCartLoadFailed] = useState(false);
    const [showLogin, setShowLogin] = useState(!Taro.getStorageSync("token"));

    // 外贸风皮肤开关，默认 false
    const isOverseasSkin = isOverseas();

    /** 外贸皮肤 mainHeader 占位（fixed 后脱离文档流） */
    const mainHeaderSpacerStyle = useMemo(() => {
        if (isOverseasSkin) {
            return { height: `${configStoreCommonHeaderHeight || 0}px` };
        }
        return undefined;
    }, [isOverseasSkin, configStoreCommonHeaderHeight]);

    /** cartHeard 叠在 mainHeader 下时的 top 偏移 */
    const cartHeardOffsetTop = useMemo(() => {
        if (isOverseasSkin) {
            return configStoreCommonHeaderHeight || 0;
        }
        return 0;
    }, [isOverseasSkin, configStoreCommonHeaderHeight]);

    // ===================== 商品行左滑操作 =====================
    /** up-swipe-action-item 的两个操作按钮样式（对应旧 swipeOptions） */
    const swipeOptions = [
        {
            text: t("移入收藏"),
            style: {
                backgroundColor: themeStyle["--vice-bg"] || "#ff8855",
                color: themeStyle["--vice-text"] || "#fff",
                padding: "0"
            }
        },
        {
            text: t("删除"),
            style: {
                backgroundColor: themeStyle["--general"] || "#ff4444",
                color: themeStyle["--main-text"] || "#ffffff",
                padding: "0"
            }
        }
    ];

    const [openCartId, setOpenCartId] = useState<number | null>(null);

    /** up-swipe-action-item 点击事件回调参数（旧 detail.index：0-移入收藏 1-删除） */
    const handleSwipeClick = (index: number, goods: any) => {
        setOpenCartId(null);
        if (index === 0) {
            void handleCollect([goods]);
        } else if (index === 1) {
            handleDel(goods.cartId);
        }
    };

    /**
     * 是否按零售计步器渲染该行
     * - 批发判定包在 wholesale 切割块内，关闭批发时退化为恒 true（所有行走零售控件），行为零变化
     */
    const wholesaleCart = useWholesaleCart();

    const isRetailLine = (goods: any): boolean => {
        if (wholesaleCart.isWholesaleLine(goods)) return false;
        return true;
    };

    // 空态占满一屏仅在无猜你喜欢时生效，否则需要页面可滚动以展示下方推荐
    const isEmptyWithoutRecommend = cartList.length === 0 && !Number(configStoreIsGuestLikeGoods);
    const flatCartProducts = useMemo(() => cartList.flatMap((shop) => shop.carts ?? []), [cartList]);
    const { styleMap: cartProductStyleMap } = useProductStyle(flatCartProducts);

    const displayGroups = useMemo(() => isH5 ? groupCartLines(cartList) : cartList, [cartList]);
    const isCartLineInvalid = (product: any) =>
        isH5 ? isInvalidCartLine(product) : product.sku?.isEnabled === 0 || isProductUnavailable(product);
    const isCartProductDisabled = (product: any) => product.isDisabled || isCartLineInvalid(product);
    const isQuantityDisabled = (product: any) =>
        Number(product.stock) <= 0 || (isCartProductDisabled(product) && product.disabledReason !== "insufficient_stock");
    const canSelect = (product: any) => cartManageRef.current || !isCartProductDisabled(product);
    const isSelected = (product: any) =>
        cartManageRef.current ? editSelectionRef.current.has(product.cartId) : product.isChecked === true;

    const setSelected = (product: any, checked: boolean) => {
        if (!cartManageRef.current) {
            product.isChecked = checked;
        } else if (checked) {
            editSelectionRef.current.add(product.cartId);
        } else {
            editSelectionRef.current.delete(product.cartId);
        }
    };

    type CartMutationTask = { type: "quantity"; cartId: number; quantity: number } | { type: "selection"; checkData: updateCartCheckitem[] };

    const CART_SELECTION_TASK_KEY = "selection";
    const getQuantityTaskKey = (cartId: number) => `quantity:${cartId}`;

    /**
     * @description 全选/取消全选购物车商品
     * 遍历所有店铺下的商品，将未禁用的商品选中状态与全选状态同步
     */
    const onCheckAll = () => {
        cartListRef.current.forEach((item: any) => {
            item.carts.forEach((product: any) => {
                if (canSelect(product)) {
                    setSelected(product, allCheckedRef.current);
                }
            });
        });
        updateCheckbox();
        updateCheckData();
    };

    /**
     * @description 点击全选文字触发全选切换
     */
    const onCheckAllText = () => {
        allCheckedRef.current = !allCheckedRef.current;
        onCheckAll();
    };

    // 按当前显示的分组联动，编辑时失效商品可以单独全选。
    const groupChecked = (lines: any[]) => {
        const selectable = lines.filter(canSelect);
        return selectable.length > 0 && selectable.every(isSelected);
    };
    const onCheckAllItem = (lines: any[]) => {
        const checked = !groupChecked(lines);
        lines.filter(canSelect).forEach((line) => setSelected(line, checked));
        updateCheckbox();
        updateCheckData();
    };

    /**
     * @description 单个商品选中状态变更处理
     */
    const onChangeCheck = () => {
        updateCheckbox();
        updateCheckData();
    };

    /**
     * @description 更新复选框联动状态
     * 根据商品选中情况更新店铺全选状态和总全选状态
     */
    const updateCheckbox = () => {
        const selectable = cartListRef.current.flatMap((item) => item.carts.filter(canSelect));
        allCheckedRef.current = selectable.length > 0 && selectable.every(isSelected);
        rerender();
    };

    /**
     * @description 同步选中状态到服务器
     * 管理模式下不同步，避免影响正常结算流程
     */
    const updateCheckData = async (waitForSync = false) => {
        if (cartManageRef.current) return true;

        invalidateCartListRequest();
        const checkData: updateCartCheckitem[] = [];
        cartListRef.current.forEach((item: any) => {
            item.carts.forEach((product: any) => {
                checkData.push({
                    cartId: product.cartId,
                    isChecked: product.isChecked && !isCartProductDisabled(product) ? 1 : 0
                });
            });
        });
        cartMutationScheduler.schedule(CART_SELECTION_TASK_KEY, { type: "selection", checkData }, 0);

        return waitForSync ? cartMutationScheduler.flush() : true;
    };

    /**
     * @description 登录成功回调，刷新购物车数据
     */
    const loginSuccess = () => {
        getCartList();
    };
    const [cartListRequestGuard] = useState(createLatestRequestGuard);
    const listLoadingVisible = useRef(false);

    const hideListLoading = () => {
        if (!listLoadingVisible.current) return;
        listLoadingVisible.current = false;
        Taro.hideLoading();
    };

    const invalidateCartListRequest = () => {
        cartListRequestGuard.invalidate();
        hideListLoading();
    };

    /**
     * @description 获取购物车列表数据
     * 包含商品信息、店铺分组、优惠计算等
     * 未登录时显示登录引导页
     */
    const getCartList = async (silent = false) => {
        if (!isCartPageActiveRef.current) return undefined;

        const requestId = cartListRequestGuard.begin();
        if (!silent) {
            listLoadingVisible.current = true;
            Taro.showLoading({ title: t("加载中") });
        }
        try {
            const result = await getCart();
            if (!isCartPageActiveRef.current || !cartListRequestGuard.isLatest(requestId)) return undefined;

            // console.log(result);
            totalRef.current = result.total;
            cartListRef.current = result.cartList;
            hasCartMutationFailureRef.current = false;
            setCartLoadFailed(false);
            setShowLogin(false);
            updateCheckbox();
            cartStoreSetCartCount(Number(result.total?.totalCount ?? 0));
            return true;
        } catch (error: any) {
            if (!isCartPageActiveRef.current || !cartListRequestGuard.isLatest(requestId)) return undefined;

            console.error(error);
            if (error.code === 401) {
                setShowLogin(true);
                cartStoreSetCartCount(0);
            } else {
                setCartLoadFailed(true);
            }
            return false;
        } finally {
            if (isCartPageActiveRef.current && cartListRequestGuard.isLatest(requestId)) {
                setIsLoad(false);
                hideListLoading();
            }
        }
    };

    /**
     * @description 实际执行购物车商品数量更新
     * @param cartId 购物车项ID
     * @param quantity 目标数量
     */
    const executeCartMutation = async (_key: string, task: CartMutationTask) => {
        if (task.type === "quantity") {
            await updateCartItemData({ cartId: task.cartId, data: { quantity: task.quantity } });
            return;
        }

        await updateCartCheck({ data: task.checkData });
    };

    const handleCartMutationError = (error: unknown, _key: string, task: CartMutationTask) => {
        console.error(error);
        hasCartMutationFailureRef.current = true;
        if (!isCartPageActiveRef.current) return;

        const message = (error as { message?: string } | null)?.message ||
            t(task.type === "quantity" ? "购物车数量更新失败" : "购物车勾选更新失败");
        Taro.showToast({
            title: message,
            icon: "none",
            duration: 800
        });
    };

    const [cartMutationScheduler] = useState(() => createKeyedLatestTaskScheduler(executeCartMutation, 300, {
        onError: handleCartMutationError,
        onIdle: async () => {
            if (!isCartPageActiveRef.current) return;
            const loaded = await getCartList();
            if (loaded === false) {
                hasCartMutationFailureRef.current = true;
                throw new Error("购物车列表刷新失败");
            }
        }
    }));

    /**
     * @description 更新购物车商品数量（同一商品合并最新值，不同商品独立提交）
     * @param cartId 购物车项ID
     * @param quantity 目标数量
     */
    const updateCartItem = (cartId: number, quantity: number) => {
        const line = cartListRef.current.flatMap((group) => group.carts).find((item) => item.cartId === cartId);
        if (!line || isQuantityDisabled(line) || line.quantity === quantity) return;
        invalidateCartListRequest();
        line.quantity = quantity;
        cartMutationScheduler.schedule(getQuantityTaskKey(cartId), { type: "quantity", cartId, quantity });
        rerender();
    };

    /**
     * @description 切换购物车管理模式
     * 管理模式下可批量删除商品，非管理模式下可正常结算
     */
    const cartManageFun = () => {
        const editing = !cartManageRef.current;
        editSelectionRef.current = new Set(editing ? getSelectedGoods().map((line) => line.cartId) : []);
        cartManageRef.current = editing;
        setCartManage(editing);
        updateCheckbox();
    };

    /**
     * @description 清空购物车确认弹窗
     * （随「清空购物车」入口一并注释保留，对应旧 checkClearCart）
     */
    // const checkClearCart = () => {
    //     Taro.showModal({
    //         title: t("提示"),
    //         content: t("确认要清空购物车吗？"),
    //         success: async (res) => {
    //             if (res.confirm) {
    //                 await clearCart();
    //                 getCartList();
    //             }
    //         }
    //     });
    // };

    /**
     * @description 计算当前选中的购物车项ID列表
     * @returns 选中的cartId数组
     */
    const getCartIds = () => {
        const cartiDs: number[] = [];
        cartListRef.current.forEach((item: any) => {
            item.carts.forEach((product: any) => {
                if (isSelected(product)) cartiDs.push(product.cartId);
            });
        });
        return cartiDs || [];
    };

    /**
     * @description 判断商品是否为预售
     * 兼容后端可能的字段：saleMode/productSaleMode/presaleInfo
     */
    const isPresaleGoods = (goods: any) => {
        const saleMode = Number(goods?.saleMode ?? goods?.productSaleMode ?? 0);
        if (saleMode > 0) return true;
        // 部分接口可能直接带 presaleInfo
        if (goods?.presaleInfo) return true;
        return false;
    };

    /**
     * @description 获取当前勾选的商品列表（扁平化）
     */
    const getSelectedGoods = () => {
        const selected: any[] = [];
        cartListRef.current.forEach((shopGroup: any) => {
            shopGroup.carts.forEach((goods: any) => {
                if (goods.isChecked && !isCartProductDisabled(goods)) {
                    selected.push(goods);
                }
            });
        });
        return selected;
    };

    /**
     * @description 批量删除选中的购物车商品
     */
    const delCartItem = (cartIds = getCartIds(), message = t("确认要删除指定的商品吗？")) => {
        if (cartIds.length == 0) {
            Taro.showToast({ title: t("请选择要删除的商品"), icon: "none" });
            return;
        }
        Taro.showModal({
            title: t("提示"),
            content: message,
            confirmText: t("确定"),
            cancelText: t("取消"),
            success: async (res) => {
                if (res.confirm) {
                    try {
                        invalidateCartListRequest();
                        const selectedCartIds = [...cartIds];
                        await Promise.all(selectedCartIds.map((cartId) => cartMutationScheduler.cancel(getQuantityTaskKey(cartId))));
                        const cartUpdated = await cartMutationScheduler.flush();
                        if (!cartUpdated || hasCartMutationFailureRef.current) return;
                        await removeCartItemData({ cartIds: selectedCartIds });

                        getCartList();
                    } catch (error) {
                        console.error(error);
                    }
                }
            }
        });
    };

    /**
     * @description 去结算入口
     * O2O场景下需先获取配送方式选项（商城配送/到店自提/同城配送）
     */
    const checkoutInProgressRef = useRef(false);
    const handleCheckout = async () => {
        if (checkoutInProgressRef.current) return;

        checkoutInProgressRef.current = true;
        try {
            await executeCheckout();
        } finally {
            checkoutInProgressRef.current = false;
        }
    };

    const executeCheckout = async () => {
        if (configStoreCloseOrder === 1) {
            Taro.showToast({ title: t("商城已关闭下单"), icon: "none" });
            return;
        }

        const cartUpdated = await cartMutationScheduler.flush();
        if (!cartUpdated || hasCartMutationFailureRef.current || !isCartPageActiveRef.current) return;
        if (!(await refreshSaleBeforeCheckout())) return;
        if (totalRef.current.checkedCount == 0 || getSelectedGoods().length === 0) {
            Taro.showToast({ title: t("请选择商品"), icon: "none" });
            return;
        }

        // 批发结算门禁：本地校验倍数 + 起批量（前端自生成文案，不读后端 wholesaleHint）
        const wholesaleTip = wholesaleCart.validateCheckout(getSelectedGoods());
        if (wholesaleTip) {
            Taro.showToast({ title: wholesaleTip, icon: "none", duration: 2500 });
            return;
        }

        // 预售不混单：预售商品必须单独结算（且通常单门店）
        const selectedGoods = getSelectedGoods();
        const presaleGoods = selectedGoods.filter((g) => isPresaleGoods(g));
        if (presaleGoods.length > 0 && selectedGoods.length > 1) {
            // 只保留第一个预售商品，其它一律取消勾选
            const keep = presaleGoods[0];
            cartListRef.current.forEach((shopGroup: any) => {
                shopGroup.carts.forEach((goods: any) => {
                    goods.isChecked = goods.cartId === keep.cartId;
                });
            });
            updateCheckbox();
            const selectionUpdated = await updateCheckData(true);
            if (!selectionUpdated) return;
            Taro.showToast({
                title: t("预售商品需单独结算"),
                icon: "none",
                duration: 1500
            });
            return;
        }
        redirect({
            url: `/pages/order/check`
        });
    };

    /**
     * @description 移入收藏并删除购物车商品
     * @param productId 商品ID
     * @param cartId 购物车项ID
     */
    const handleCollect = async (lines: { productId: number; cartId: number }[]) => {
        invalidateCartListRequest();
        const cartUpdated = await cartMutationScheduler.flush();
        if (!cartUpdated || hasCartMutationFailureRef.current) return;
        try {
            // 同一商品的多个规格只收藏一次，全部收藏成功后再移出购物车。
            for (const productId of new Set(lines.map((line) => line.productId))) {
                try {
                    await updateCollectProduct({ productId });
                } catch (error) {
                    const alreadyCollected = await getCollectProduct({ id: productId }).catch(() => false);
                    if (!alreadyCollected) throw error;
                }
            }
            await removeCartItemData({ cartIds: lines.map((line) => line.cartId) });
            await getCartList();
        } catch (error) {
            Taro.showToast({
                title: (error as { message?: string } | null)?.message || t("移入收藏失败"),
                icon: "none"
            });
            await getCartList();
        }
    };

    const moveInvalidToFavorites = (lines: { productId: number; cartId: number }[]) => {
        Taro.showModal({
            title: t("移入收藏夹"),
            content: t("确认将全部失效商品移入收藏夹并从购物车移除吗？"),
            success: (res) => {
                if (res.confirm) void handleCollect(lines);
            }
        });
    };

    /**
     * @description 删除单个购物车商品
     * @param cartId 购物车项ID
     */
    const handleDel = (cartId: number) => {
        Taro.showModal({
            title: t("提示"),
            content: t("确认要删除该商品吗？"),
            confirmText: t("确定"),
            cancelText: t("取消"),
            success: async (res) => {
                if (res.confirm) {
                    try {
                        invalidateCartListRequest();
                        await cartMutationScheduler.cancel(getQuantityTaskKey(cartId));
                        const cartUpdated = await cartMutationScheduler.flush();
                        if (!cartUpdated || hasCartMutationFailureRef.current) return;
                        await removeCartItemData({ cartIds: [cartId] });

                        getCartList();
                    } catch (error) {
                        console.error(error);
                    }
                }
            }
        });
    };

    /**
     * @description 跳转到店铺/门店详情页
     * O2O 进入门店首页，普通版本进入店铺首页。
     */
    const handleToShop = (id: number) => {
        toStoreOrShopHome(id, { navType: "navigateTo" });
    };

    const getProductUrl = (goods: any, shopId?: number) => {
        let url = `/pages/product/index?id=${goods.productId}`;
        if (goods.skuId > 0) {
            url += `&sku_id=${goods.skuId}`;
        }
        if (shopId && shopId > 0) {
            url += `&shopId=${shopId}`;
        }
        return url;
    };

    const formatActivityList = (data: any, usedPromotions: any = []) => {
        const activityList: any[] = [];
        // 先按可见性过滤（isActivityVisible，与瀑布流卡/详情页同口径）：type=0/未知/无券面描述的条目
        // 在 ActivityCard 内不渲染任何标签，只会留空壳占位，还可能挤掉其后第一个可见条目；
        // 可见条目的选取顺序与文案不变（原版有·我方改口径：原版数据无不可见条目，按条目数判定≡按可见性判定）。
        const list = (Array.isArray(data) ? data : []).filter((item: any) => isActivityVisible(item));
        const usedList = Array.isArray(usedPromotions) ? usedPromotions : [];
        const couponList = list.filter((item: any) => item.type === 2);
        const promotionList = list.filter((item: any) => item.type !== 2);
        const usedCouponList = usedList.filter((item: any) => item.type === 2);
        if (promotionList.length > 0) activityList.push(promotionList[0]);
        // usedCouponList：使用的优惠券；从 couponList 中找到第一个“已使用”的优惠券展示
        if (couponList.length > 0) {
            const usedKeySet = new Set(usedCouponList.map((x: any) => x?.promotionId).filter((x: any) => x !== undefined && x !== null));
            const usedCoupon = couponList.find((c: any) => usedKeySet.has(c?.promotionId));
            activityList.push(usedCoupon || couponList[0]);
        }

        return activityList;
    };

    const [showDetail, setShowDetail] = useState(false);
    const currentDetailRef = useRef<any>({});
    const handleAttr = (item: any) => {
        setShowDetail(true);
        currentDetailRef.current = item;
    };

    const [showDiscountInfo, setShowDiscountInfo] = useState(false);
    const handleShowDiscountInfo = () => {
        if (totalRef.current.checkedCount <= 0) return;
        if (showDetail) setShowDetail(false);
        setShowDiscountInfo(!showDiscountInfo);
    };

    const [showDeliveryProductPop, setShowDeliveryProductPop] = useState(false);

    const [deliveryProducts, setDeliveryProducts] = useState<any[]>([]); // 支持商城配送的商品
    const [pickupProducts, setPickupProducts] = useState<any[]>([]); // 支持到店自提的商品
    const [pickupProductData, setPickupProductData] = useState<any[]>([]); // 自提商品扁平化数据
    const [localDeliveryProducts, setLocalDeliveryProducts] = useState<any[]>([]); // 支持同城配送的商品

    /**
     * @description 获取O2O配送方式选项
     * 根据商品支持的配送方式决定是否需要用户选择
     * deliveryType: 1-全部支持自提或配送 2-部分自提部分配送 3-全部配送 4-全部自提
     */
    const getDeliveryOptionsData = async () => {
        try {
            const result = await getDeliveryOptions();
            const deliveryType = Number(result?.deliveryType);

            if (deliveryType === 2) {
                // 需要用户选择配送方式
                setDeliveryProducts(Array.isArray(result.deliveryProducts) ? result.deliveryProducts : []);
                setPickupProducts(Array.isArray(result.pickupProducts) ? result.pickupProducts : []);
                setLocalDeliveryProducts(Array.isArray(result.shopDeliveryProducts) ? result.shopDeliveryProducts : []);
                setPickupProductData([]);
                (Array.isArray(result.pickupProducts) ? result.pickupProducts : []).forEach((item: any) => {
                    if (Array.isArray(item?.products)) {
                        setPickupProductData((prev) => [...prev, ...item.products]);
                    }
                });
                // 后端返回配送类型为“部分可选”但没有可用商品时，不能打开空弹窗阻塞结算。
                const deliveryCount = Array.isArray(result.deliveryProducts) ? result.deliveryProducts.length : 0;
                const pickupCount = (Array.isArray(result.pickupProducts) ? result.pickupProducts : []).reduce(
                    (acc: number, item: any) => acc + (Array.isArray(item?.products) ? item.products.length : 0),
                    0
                );
                const localCount = Array.isArray(result.shopDeliveryProducts) ? result.shopDeliveryProducts.length : 0;
                if (deliveryCount || pickupCount || localCount) {
                    setShowDeliveryProductPop(true);
                    return;
                }
            } else {
                // 非混合配送场景直接进入结算页
                navigateToCheckout();
                return;
            }

            // 返回数据不完整时回退到原有结算流程，避免按钮点击后无任何响应。
            navigateToCheckout();
        } catch (error) {
            console.error("Error fetching delivery options:", error);
            // 配送方式预检是 O2O 的增强流程，接口异常不能阻断原有结算入口。
            navigateToCheckout();
        }
    };

    /**
     * 进入结算页；配送方式预检失败时也使用该兜底入口。
     */
    const navigateToCheckout = () => {
        redirect({
            url: "/pages/order/check",
            fail: () => {
                Taro.showToast({ title: t("结算页打开失败，请重试"), icon: "none" });
            }
        });
    };

    /**
     * @description 根据配送方式筛选购物车商品
     * 取消不支持当前配送方式的商品选中状态
     * @param type 配送方式：1-商城配送 2-到店自提 3-同城配送
     */
    const changeCart = async (type: number) => {
        const deliveryIds = deliveryProducts.map((item: any) => item.productId);
        const pickupIds = pickupProductData.map((item: any) => item.productId);
        const localIds = localDeliveryProducts.map((item: any) => item.productId);

        const typeMap: Record<number, { keep: number[]; cancel: number[] }> = {
            1: { keep: deliveryIds, cancel: [...pickupIds, ...localIds] },
            2: { keep: pickupIds, cancel: [...deliveryIds, ...localIds] },
            3: { keep: localIds, cancel: [...deliveryIds, ...pickupIds] }
        };

        const config = typeMap[type];
        if (!config) return;

        const keepSet = new Set(config.keep);
        const cancelIds = config.cancel.filter((id: number) => !keepSet.has(id));
        const cancelIdsSet = new Set(cancelIds);

        // 批量更新购物车商品的选中状态
        cartListRef.current.forEach((item: any) => {
            item.carts.forEach((product: any) => {
                if (cancelIdsSet.has(product.productId)) {
                    product.isChecked = false;
                }
            });
        });

        updateCheckbox();
        return updateCheckData(true);
    };

    /**
     * @description 用户选择配送方式后跳转结算页
     * @param type 配送方式：1-商城配送 2-到店自提 3-同城配送
     */
    const handleOrderCheckType = async (type: number) => {
        try {
            const cartUpdated = await changeCart(type);
            if (!cartUpdated) return;

            redirect({
                url: `/pages/order/check?deliveryType=${type}`,
                fail: () => {
                    Taro.showToast({ title: t("结算页打开失败，请重试"), icon: "none" });
                }
            });
        } catch (error) {
            console.error("Error preparing checkout:", error);
            Taro.showToast({ title: t("结算信息准备失败，请重试"), icon: "none" });
        }
    };

    /**
     * 底栏定位：自绘 tabbar 显示时贴在 tabbar 之上（安全区由 tabbar 负责），否则贴底并自行让出安全区。
     */
    const checkOutBarStyle = {
        bottom: tabbarCurrentActiveValue > -1 ? "var(--tabbar-height)" : "0",
        paddingBottom: tabbarCurrentActiveValue > -1 ? "0" : "var(--safe-bottom)"
    } as any;

    const saleCheckoutPendingRef = useRef(false);
    const refreshSaleBeforeCheckout = async () => {
        if (saleCheckoutPendingRef.current) return false;
        saleCheckoutPendingRef.current = true;
        const requestId = cartListRequestGuard.begin();
        const selectedIds = new Set(
            cartListRef.current
                .flatMap((group: any) => group.carts ?? [])
                .filter((line: any) => line.isChecked)
                .map((line: any) => line.cartId)
        );
        try {
            const fresh = await getCart();
            if (!isCartPageActiveRef.current || !cartListRequestGuard.isLatest(requestId)) return false;
            cartListRef.current = fresh.cartList;
            totalRef.current = fresh.total;
            updateCheckbox();
            const lines = fresh.cartList.flatMap((group: any) => group.carts ?? []);
            const blocked = lines.some((line: any) => selectedIds.has(line.cartId) && isCartProductDisabled(line));
            if (blocked) {
                await updateCartCheck({ data: lines.map((line: any) => ({ cartId: line.cartId, isChecked: line.isChecked && !isCartProductDisabled(line) ? 1 : 0 })) });
                Taro.showToast({ title: t("部分商品已失效，请重新选择"), icon: "none" });
                return false;
            }
            return lines.some((line: any) => line.isChecked && !isCartProductDisabled(line));
        } catch (error: any) {
            Taro.showToast({ title: error.message, icon: "none" });
            return false;
        } finally {
            saleCheckoutPendingRef.current = false;
        }
    };

    /** 商品图/跳转的统一点击守卫：不可售商品不跳转（对应旧 navigator :url=""） */
    const handleToProduct = (goods: any, shopId?: number) => {
        if (isProductUnavailable(goods)) return;
        redirect({ url: getProductUrl(goods, shopId) });
    };

    const renderSwipeActions = (goods: any) => (
        <>
            {swipeOptions.map((option, index) => (
                <View
                    key={index}
                    className="swipe-action-btn"
                    style={option.style as any}
                    onClick={() => handleSwipeClick(index, goods)}
                >
                    {option.text}
                </View>
            ))}
        </>
    );

    return (
        <TigLayout onLoginSuccess={loginSuccess}>
            {!showLogin && (
                <>
                    {/* 旧 <mainHeader v-if="isOverseasSkin" position="fixed" />（B6 批次已移植，实挂） */}
                    {isOverseasSkin && <MainHeader position="fixed" />}
                    {isOverseasSkin && <View className="main-header-spacer" style={mainHeaderSpacerStyle as any} />}
                    <CartHeard
                        showEditButton={cartList.length > 0}
                        isEditMode={cartManage}
                        needStatusBar={!isOverseasSkin}
                        offsetTop={cartHeardOffsetTop}
                        onEdit={cartManageFun}
                    />
                    {!isLoad && (
                        <View
                            onClick={() => setOpenCartId(null)}
                            className={`cart-box shoppingCart ${isH5 ? "shoppingCart--h5" : ""} ${cartManage ? "cart-box--edit" : ""} ${cartList.length === 0 ? "cart-box--empty" : ""} ${
                                isEmptyWithoutRecommend ? "cart-box--empty-fill" : ""
                            }`}
                        >
                            {cartList.length > 0 && (
                                <>
                                    <View className="cart_list_wrap">
                                        {displayGroups.map((item: any, index: number) => (
                                            /* 旧 :key="item.cartId"（后端店铺分组沿用首个 cartId；分组缺 cartId 时回退 shopId/索引） */
                                            <View className="cart_table" key={item.cartId ?? item.shopId ?? index}>
                                                <View className="cart_store_title noborder">
                                                    <Checkbox
                                                        checked={groupChecked(item.carts)}
                                                        disabled={!item.carts.some(canSelect)}
                                                        size={19}
                                                        iconSize={18}
                                                        onChange={() => onCheckAllItem(item.carts)}
                                                    />
                                                    {item.invalid ? (
                                                        <>
                                                            <View className="store_label">{t("失效分组")}</View>
                                                            {!cartManage && (
                                                                <View className="cart-invalid-actions">
                                                                    <Text onClick={() => moveInvalidToFavorites(item.carts)}>{t("移入收藏夹")}</Text>
                                                                    <Text onClick={() => delCartItem(item.carts.map((line: any) => line.cartId), t("确认要清空全部失效商品吗？"))}>
                                                                        {t("一键清空")}
                                                                    </Text>
                                                                </View>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <View className="store_label line1" onClick={() => handleToShop(item.shopId)}>
                                                            {item.shopTitle || t("自营")}
                                                        </View>
                                                    )}
                                                </View>
                                                <View className="goods-list-cart">
                                                    {item.carts.map((goods: any) => (
                                                        <View className="cart_item" key={goods.cartId}>
                                                            <CartSwipe
                                                                rightAction={renderSwipeActions(goods)}
                                                                open={openCartId === goods.cartId}
                                                                onOpenChange={(open) => setOpenCartId(open ? goods.cartId : null)}
                                                            >
                                                                <View
                                                                    className={`cart_list_con ${goods.isDisabled && !isCartLineInvalid(goods) ? "cart_item_disabled" : ""}`}
                                                                >
                                                                    <View className={`check-item ${isCartLineInvalid(goods) ? "check-item-disabled" : ""}`}>
                                                                        <Checkbox
                                                                            checked={isSelected(goods)}
                                                                            size={19}
                                                                            iconSize={18}
                                                                            disabled={cartManage ? false : isCartProductDisabled(goods)}
                                                                            onChange={() => {
                                                                                // 旧 v-model:checked + @change：先翻转选中态，再走联动同步
                                                                                setSelected(goods, !isSelected(goods));
                                                                                rerender();
                                                                                onChangeCheck();
                                                                            }}
                                                                        />
                                                                    </View>
                                                                    <View
                                                                        className={`photo ${isCartLineInvalid(goods) ? "photo-disabled" : ""} ${
                                                                            isProductUnavailable(goods) ? "product-link-disabled" : ""
                                                                        }`}
                                                                        onClick={() => handleToProduct(goods, goods.shopId ?? item.shopId)}
                                                                    >
                                                                        <View className="photo-img">
                                                                            <Image className="cart-product-image" src={productImage(goods)} mode="aspectFill" />
                                                                            {cartProductStyleMap[goods.productId]?.borderImage && (
                                                                                <Image className="product-style-border" src={cartProductStyleMap[goods.productId].borderImage ?? ""} mode="scaleToFill" />
                                                                            )}
                                                                            {isProductUnavailable(goods) || (isH5 && goods.disabledReason === "product_offline") ? (
                                                                                <View className="cart-notice-row">{t("已下架")}</View>
                                                                            ) : isH5 && (goods.sku?.isEnabled === 0 || goods.disabledReason === "sku_disabled") ? (
                                                                                <View className="cart-notice-row">{t("规格失效")}</View>
                                                                            ) : Number(goods.stock) === 0 && (!isH5 || isCartLineInvalid(goods)) && (
                                                                                <View className="cart-notice-row">{t("已售罄")}</View>
                                                                            )}
                                                                        </View>
                                                                    </View>
                                                                    <View className={`cart-row ${isCartLineInvalid(goods) ? "cart-row-invalid" : ""}`}>
                                                                        <View
                                                                            className={`cart-name-link ${isCartLineInvalid(goods) ? "product-name-disabled" : ""} ${
                                                                                isProductUnavailable(goods) ? "product-link-disabled" : ""
                                                                            }`}
                                                                            onClick={() => handleToProduct(goods, goods.shopId ?? item.shopId)}
                                                                        >
                                                                            <View className={`cart-cart-product-card-name line2 ${isCartLineInvalid(goods) ? "product-name-disabled" : ""}`}>{goods.productName}</View>
                                                                        </View>
                                                                        {!!getSkuValueText(goods.skuData) && <View className="cart-sku-text line1">{getSkuValueText(goods.skuData)}</View>}

                                                                        {formatActivityList(goods.activityInfo, item.usedPromotions).length > 0 && !isCartLineInvalid(goods) && (
                                                                            <View className="cart-cart-product-card-activity-box">
                                                                                {formatActivityList(goods.activityInfo, item.usedPromotions).map((subItem: any) => (
                                                                                    <View key={subItem.promotionId}>
                                                                                        <ActivityCard activityInfo={subItem} cardType="sub" />
                                                                                    </View>
                                                                                ))}
                                                                            </View>
                                                                        )}

                                                                        {!isCartLineInvalid(goods) ? (
                                                                            <View
                                                                                className={`cart-price ${
                                                                                    (!goods.skuData || goods.skuData.length === 0) && !goods.activityInfo ? "cart-price-margin" : ""
                                                                                }`}
                                                                            >
                                                                                <View className="price-one">
                                                                                    <FormatPrice
                                                                                        showText={false}
                                                                                        fontStyle={{ fontWeight: "bold" }}
                                                                                        decimalsStyle={{
                                                                                            fontSize: rpxToStyleLength(22),
                                                                                            fontWeight: "bold"
                                                                                        }}
                                                                                        currencyStyle={{
                                                                                            fontSize: rpxToStyleLength(23),
                                                                                            fontWeight: "bold"
                                                                                        }}
                                                                                        hideZeroDecimals={isH5}
                                                                                        displayPrice priceData={goods.price}
                                                                                    />
                                                                                </View>
                                                                            <View
                                                                                className={`cart-num-box ${isQuantityDisabled(goods) ? "cart-num-box-disabled" : ""}`}
                                                                            >
                                                                                {wholesaleCart.isWholesaleLine(goods) && (
                                                                                    <WholesaleCartStepper
                                                                                        value={goods.quantity}
                                                                                        multiple={goods.wholesaleMultiple}
                                                                                        moq={goods.wholesaleMoqDimension === 2 ? goods.wholesaleMoq || 0 : 0}
                                                                                        max={goods.stock}
                                                                                        disabled={isQuantityDisabled(goods)}
                                                                                        onChangeValue={(q) => updateCartItem(goods.cartId, q)}
                                                                                        onDelete={() => handleDel(goods.cartId)}
                                                                                    />
                                                                                )}
                                                                                {isRetailLine(goods) && (
                                                                                        <NumberStepper
                                                                                            value={goods.quantity}
                                                                                            disabled={isQuantityDisabled(goods)}
                                                                                            min={goods.minBuyCount && goods.minBuyCount >= 2 ? goods.minBuyCount : 1}
                                                                                            max={goods.stock}
                                                                                            isDelete={true}
                                                                                            onChange={(e) => updateCartItem(goods.cartId, e?.value ?? goods.quantity)}
                                                                                            onDelete={() => handleDel(goods.cartId)}
                                                                                        />
                                                                                    )}
                                                                                </View>
                                                                            </View>
                                                                        ) : (
                                                                            <View className="cart-invalid-text">
                                                                                <Text className="invalid-message">
                                                                                    {goods.sku?.isEnabled === 0 || goods.disabledReason === "sku_disabled" ? t("请重新选择规格") : isH5 ? t("此商品已不能购买") : t("暂不支持购买")}
                                                                                </Text>
                                                                                <View
                                                                                    className="cart-inline-delete"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleDel(goods.cartId);
                                                                                    }}
                                                                                >
                                                                                    {t("删除")}
                                                                                </View>
                                                                            </View>
                                                                        )}
                                                                        {!isCartLineInvalid(goods) && !!goods.price && goods.originPrice !== goods.price && (
                                                                            <View className="origin-price">
                                                                                {t("每件预计到手")}
                                                                                <FormatPrice showText={false} isBottom={false} displayPrice priceData={goods.price} />
                                                                            </View>
                                                                        )}
                                                                        {goods.extraSkuData?.length > 0 && (
                                                                            <View
                                                                                className={`extraskudata ${isProductUnavailable(goods) ? "extra-sku-disabled" : ""}`}
                                                                                onClick={() => {
                                                                                    if (!isProductUnavailable(goods)) handleAttr(goods);
                                                                                }}
                                                                            >
                                                                                {goods.extraSkuData.length === 1 ? (
                                                                                    goods.extraSkuData.map((attr: any, attrIndex: number) => (
                                                                                        <View className="extraskudata-item" key={attrIndex}>
                                                                                            <View className="cart-title line1">{attr.attrName}</View>
                                                                                            <View className="line-box">
                                                                                                <View className="cart-line" />
                                                                                            </View>
                                                                                            <View className="cart-content">
                                                                                                <Text className="line1 content-text">{attr.attrValue}</Text>
                                                                                                <View className="price price-box">
                                                                                                    <FormatPrice showText={false} displayPrice priceData={attr.totalAttrPrice} />
                                                                                                </View>
                                                                                                <Text className="iconfont-h5 icon-xiajiantou1-copy" />
                                                                                            </View>
                                                                                        </View>
                                                                                    ))
                                                                                ) : (
                                                                                    <View className="extraskudata-item">
                                                                                        <View className="cart-title">{t("附加")}</View>
                                                                                        <View className="line-box">
                                                                                            <View className="cart-line" />
                                                                                        </View>
                                                                                        <View className="cart-content">
                                                                                            <Text className="line1 content-text">{`已选${goods.extraSkuData.length}项`}</Text>
                                                                                            <View className="price price-box">
                                                                                                <FormatPrice showText={false} displayPrice priceData={goods.serviceFee} />
                                                                                            </View>

                                                                                            <Text className="iconfont-h5 icon-xiajiantou1-copy" />
                                                                                        </View>
                                                                                    </View>
                                                                                )}
                                                                            </View>
                                                                        )}
                                                                    </View>
                                                                </View>
                                                            </CartSwipe>
                                                        </View>
                                                    ))}
                                                </View>

                                                {item.gift.length > 0 && (
                                                    <View className="cart-gift-box">
                                                        <View className="gift-title">{t("赠品")}</View>
                                                        <View className="gift-content">
                                                            {item.gift.map((subItem: any) => (
                                                                <View className="gift-content-item" key={subItem.giftId}>
                                                                    <View className="gift-item-left">
                                                                        <Image src={productImage(subItem)} />
                                                                    </View>
                                                                    <View className="gift-item-right">
                                                                        <View className="gift-item-name line1">{subItem.productName}</View>
                                                                        {!!getSkuValueList(subItem.skuData).length && (
                                                                            <View className="cart-gift-sku">
                                                                                {getSkuValueList(subItem.skuData).map((skuValue: string, skuIndex: number) => (
                                                                                    <View className="cart-gift-sku-item" key={skuIndex}>
                                                                                        {skuValue}
                                                                                    </View>
                                                                                ))}
                                                                            </View>
                                                                        )}
                                                                        <View className="gift-item-num">x{subItem.num}</View>
                                                                    </View>
                                                                </View>
                                                            ))}
                                                        </View>
                                                    </View>
                                                )}
                                            </View>
                                        ))}
                                    </View>

                                    <View className="checkOutBar" style={checkOutBarStyle}>
                                        {/* 编辑态：全选 + 删除 */}
                                        {cartManage ? (
                                            <View className="cart-edit-footer">
                                                <View className="cart-edit-footer-left">
                                                    {/* 旧 v-model:checked="allChecked" + @change：先翻转全选态再联动 */}
                                                    <Checkbox
                                                        checked={allChecked}
                                                        shape="circle"
                                                        size={19}
                                                        iconSize={18}
                                                        onChange={() => {
                                                            allCheckedRef.current = !allCheckedRef.current;
                                                            rerender();
                                                            onCheckAll();
                                                        }}
                                                    />
                                                    <Text className="cart-edit-footer-check-text" onClick={onCheckAllText}>
                                                        {t("全选")}
                                                    </Text>
                                                </View>
                                                {/*
                                                <View className="l_a_tool lt_delete" onClick={checkClearCart}>{t("清空购物车")}</View>
                                                */}
                                                <View
                                                    className={`cart-cart-edit-footer-btn ${getCartIds().length === 0 ? "is-disabled" : ""}`}
                                                    onClick={() => delCartItem()}
                                                >
                                                    {t("删除")}
                                                </View>
                                            </View>
                                        ) : (
                                            /* 结算态：单行布局 */
                                            <View className="cart-footer-content cart-footer-content--style2">
                                                <View className="cart-footer-left">
                                                    {!showDiscountInfo && (
                                                        <>
                                                            {/* 旧 v-model:checked="allChecked" + @change：先翻转全选态再联动 */}
                                                            <Checkbox
                                                                checked={allChecked}
                                                                shape="circle"
                                                                size={19}
                                                                iconSize={18}
                                                                onChange={() => {
                                                                    allCheckedRef.current = !allCheckedRef.current;
                                                                    rerender();
                                                                    onCheckAll();
                                                                }}
                                                            />
                                                            <Text className="cart-footer-text" onClick={onCheckAllText}>
                                                                {t("全选")}
                                                            </Text>
                                                        </>
                                                    )}
                                                </View>
                                                <View className="cart-footer-right">
                                                    <View className="cart-footer-price">
                                                        <View className="cart-footer-total" onClick={handleShowDiscountInfo}>
                                                            <Text className="cart-footer-label">
                                                                {t("合计")}{isH5 && <Text className="cart-footer-shipping">{t("(不含运费)")}</Text>}
                                                            </Text>
                                                            <FormatPrice
                                                                showText={false}
                                                                isBottom={false}
                                                                hideZeroDecimals={isH5}
                                                                displayPrice priceData={total.discountAfter}
                                                                fontStyle={{ fontWeight: "bold" }}
                                                                currencyStyle={{ fontSize: rpxToStyleLength(22), fontWeight: "bold" }}
                                                                decimalsStyle={{ fontSize: rpxToStyleLength(22), fontWeight: "bold" }}
                                                            />
                                                        </View>
                                                        {(!isH5 || total.checkedCount > 0) && (
                                                            <View className="cart-footer-discount-row">
                                                                {total.discounts > 0 && (
                                                                    <View className="cart-footer-discount">
                                                                        {t("优惠")}：
                                                                        <FormatPrice showText={false} isBottom={false} displayPrice priceData={total.discounts} />
                                                                    </View>
                                                                )}
                                                                <View
                                                                    className={`cart-footer-detail ${total.checkedCount == 0 ? "is-disabled" : ""}`}
                                                                    onClick={handleShowDiscountInfo}
                                                                >
                                                                    {t("明细")}
                                                                    <Text className={`${isH5 ? "cart-detail-chevron" : "iconfont-h5 icon-xiajiantou1-copy"} ${showDiscountInfo ? "icon-active" : ""}`} />
                                                                </View>
                                                            </View>
                                                        )}
                                                    </View>
                                                    {/* 旧 tig-button2 theme :disabled（已收敛到 TigButton2） */}
                                                    <TigButton2
                                                        theme
                                                        disabled={total.checkedCount == 0}
                                                        className="cart-footer-btn"
                                                        onClick={handleCheckout}
                                                    >
                                                        <Text className="cart-footer-btn-text">
                                                            {isH5 ? t("结算") : t("去结算")}{isH5 && total.checkedCount > 0 ? `(${total.checkedCount})` : ""}
                                                        </Text>
                                                    </TigButton2>
                                                </View>
                                            </View>
                                        )}
                                    </View>
                                </>
                            )}

                            {cartList.length === 0 && !isLoad && cartLoadFailed ? (
                                <View className="cart-empty">
                                    <EmptyBox
                                        height="auto"
                                        text={t("购物车加载失败，请检查网络后重试")}
                                        actionText={t("重新加载")}
                                        onAction={() => void getCartList()}
                                    />
                                </View>
                            ) : cartList.length === 0 && !isLoad ? (
                                <View className="cart-empty">
                                    <EmptyBox variant="cart" />
                                </View>
                            ) : null}
                            {/* 旧 <recommend @callback="getCartList" />（已收敛到共享组件，含 Masonry 高度均衡瀑布流） */}
                            <Recommend defaultTitle={isH5 ? "精选好物" : undefined} onCallback={getCartList} />
                        </View>
                    )}
                </>
            )}
            {showLogin && <ToLogin />}

            <DiscountInfo show={showDiscountInfo} onShowChange={setShowDiscountInfo} total={total} />

            <Detail show={showDetail} onShowChange={setShowDetail} detail={currentDetailRef.current} />

            <DeliveryProductPop
                show={showDeliveryProductPop}
                onShowChange={setShowDeliveryProductPop}
                deliveryProducts={deliveryProducts}
                pickupProductData={pickupProductData}
                localDeliveryProducts={localDeliveryProducts}
                onOrderCheckType={handleOrderCheckType}
            />
        </TigLayout>
    );
}
