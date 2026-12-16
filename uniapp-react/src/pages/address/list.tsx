import { useEffect, useMemo, useRef, useState } from "react";
import Taro, { usePullDownRefresh, useRouter } from "@tarojs/taro";
import { Text, View } from "@tarojs/components";

import EmptyBox from "@/components/empty-box/EmptyBox";
import LoadingBox from "@/components/loading-box";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import TigLoadingPage from "@/components/tig/tig-loadingpage/index";
import { addAddressData, delAddress, getAddressList, selectedAddress } from "@/api/user/address";
import type { AddressFilterResult } from "@/types/user/address";
import useList from "@/hooks/useList";
import { useRegionStore } from "@/store/region";
import { copy, isOverseas, mobileConceal, prevRoute } from "@/utils";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";
// 【批次D · 小程序一键获取收货地址】微信地址导入（仅 weapp 可用）
import { importWechatAddress, openWechatAddressSetting } from "@/utils/wechatAddress";

import "./list.scss";

/**
 * 收货地址列表页（自旧 pages/address/list.vue 移植）
 * - 展示用户所有收货地址，默认地址（isDefault）恒置顶并带「默认」徽标
 * - 默认地址仅展示标识，只能在新增/编辑地址页设置（原版口径）
 * - 订单结算选址（selecting 模式）只改本地态（region store + 事件回传），
 *   不再持久化 is_selected（批次B：选址仅对当前订单生效）
 * - 同城配送选址（路由带 deliveryType=3 + shopIds/shopId，v6 口径）：
 *   超出配送范围（isAvailable=false）的地址分组置底并不可选
 */
export default function AddressList() {
    usePageGuards();

    const isOverseasMode = isOverseas();

    /** 带国际区号的完整手机号，优先使用服务端拼好的值 */
    const getCrossBorderMobile = (item: AddressFilterResult) => item.internationalMobile || `+${item.mobileAreaCode || ""}${item.mobile || ""}`;

    const displayMobile = (item: AddressFilterResult) => {
        if (isOverseasMode) return getCrossBorderMobile(item);
        return mobileConceal(item.mobile);
    };

    const copyMobile = (item: AddressFilterResult) => {
        if (isOverseasMode) return getCrossBorderMobile(item);
        return item.mobile;
    };

    const displayAddress = (item: AddressFilterResult) => {
        if (isOverseasMode) return item.formattedAddress || item.fullAddress || [item.regionName, item.address].filter(Boolean).join(" ");
        return [item.regionName, item.address].filter(Boolean).join(" ");
    };

    // 同城配送上下文（结算页同城选址时经路由传入，v6 同口径）
    const routerParams = useRouter().params as Record<string, string | undefined>;
    const isLocalDelivery = Number(routerParams.deliveryType) === 3;
    // 旧 reactive filterParams：useList 会原地改写分页字段
    // 同城选址一次拉取较大数量，便于按可用状态统一归类（v6 同口径）
    const filterParams = useRef<Record<string, any>>({
        page: 1,
        size: 500,
        ...(isLocalDelivery
            ? {
                  deliveryType: 3,
                  shopIds: routerParams.shopIds,
                  shopId: routerParams.shopId ? Number(routerParams.shopId) : undefined
              }
            : {})
    });
    const [isSelectingAddress, setIsSelectingAddress] = useState(false);
    const checkoutAddressId = Number(routerParams.selectedAddressId) || 0;

    const {
        getList,
        data: addressList,
        isLoadMore,
        isLoading
    } = useList<AddressFilterResult>(getAddressList as any, {
        params: filterParams.current,
        path: {
            dataKey: "records"
        },
        immediate: true,
        needReachBottom: false,
        manageData: (data: any) => {
            if (isOverseasMode) data.sort((left: any, right: any) => Number(right.isSelected === 1) - Number(left.isSelected === 1));
        }
    });

    // 同城配送：isAvailable=false（或 0）为超出配送范围，分组置底不可选；
    // null/未返回（无上下文）按可用处理（v6 同口径）
    const isAddressUnavailable = (item: AddressFilterResult) => {
        if (!isLocalDelivery) return false;
        const available = item.isAvailable;
        return available === false || available === 0;
    };
    const unavailableAddressList = useMemo(
        () => (isLocalDelivery ? addressList.filter(isAddressUnavailable) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [addressList, isLocalDelivery]
    );
    const displayAddressList = useMemo(
        // 批次B：两种模式都按默认地址置顶（此前 selecting 模式不置顶）。
        // 同城选址时可用组在前、超出范围组单独置底展示。
        () =>
            [...addressList]
                .filter((item) => !isAddressUnavailable(item))
                .sort((left, right) => Number(right.isDefault === 1) - Number(left.isDefault === 1)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [addressList, isLocalDelivery]
    );

    // 旧 onLoad：结算页进入时打标，并注册地址刷新全局事件
    useEffect(() => {
        const page = prevRoute();
        const selecting = routerParams.from === "checkout" || page === "pages/order/check";
        setIsSelectingAddress(selecting);
        if (selecting) {
            Taro.setStorageSync("link", true);
        } else {
            Taro.removeStorageSync("link");
        }
        const refreshData = () => {
            filterParams.current.page = 1;
            void getList();
        };
        // 旧 uni.$on("refreshData") → Taro.eventCenter.on
        Taro.eventCenter.on("refreshData", refreshData);

        // 旧 onUnload
        return () => {
            Taro.eventCenter.off("refreshData", refreshData);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 下拉刷新：整表重拉第一页
    usePullDownRefresh(() => {
        filterParams.current.page = 1;
        void getList().finally(() => Taro.stopPullDownRefresh());
    });

    const handleDel = (id: number) => {
        console.log("handleDel", id);
        Taro.showModal({
            title: t("提示"),
            content: t("确定删除吗？"),
            confirmText: t("确定"),
            cancelText: t("取消"),
            success: async (res) => {
                if (res.confirm) {
                    void __delAddress(id);
                }
            }
        });
    };

    const __delAddress = async (id: number) => {
        try {
            await delAddress({ id });

            Taro.showToast({
                title: t("删除成功"),
                icon: "success"
            });

            filterParams.current.page = 1;
            void getList();
        } catch (error: any) {
            console.error(error);
            // 此前删除失败完全静默：条目还在，用户以为删错了或已删
            Taro.showToast({
                title: error?.message || t("删除失败，请重试"),
                icon: "none"
            });
        }
    };

    const handleEdit = (id: number) => {
        void Taro.navigateTo({
            url: "/pages/address/editRegion?id=" + id
        });
    };

    const handleAdd = () => {
        const isFirstAddress = addressList.length === 0;
        void Taro.navigateTo({
            url: isFirstAddress ? "/pages/address/editRegion?isSelected=1" : "/pages/address/editRegion"
        });
    };

    // ===== 【批次D】微信收货地址快捷导入（仅 weapp 显示入口） =====
    // 与编辑页入口的区别：此处导入后直接调新增地址接口保存并刷新列表；
    // 结算选址进入时（isSelectingAddress）保存后顺带设为当前选中地址并返回。
    // 地区未匹配时不落库（保存接口要求 regionIds），提示改走编辑页导入后手选地区。
    const handleImportWechatAddress = async () => {
        const result = await importWechatAddress();
        if (result.status === "cancelled") return;
        if (result.status === "denied") {
            Taro.showModal({
                title: t("提示"),
                content: t("需要授权获取微信收货地址，可在设置中开启"),
                confirmText: t("去设置"),
                cancelText: t("取消"),
                success: (res) => {
                    if (res.confirm) openWechatAddressSetting();
                }
            });
            return;
        }
        if (result.status !== "ok") {
            Taro.showToast({ title: t("当前环境不支持微信地址导入"), icon: "none" });
            return;
        }

        const imported = result.address;
        if (!imported.regionMatched) {
            Taro.showToast({ title: t("地区自动匹配未完成，请通过编辑页导入后手动选择地区"), icon: "none", duration: 2500 });
            return;
        }

        Taro.showLoading({ title: t("保存中") });
        try {
            const created: any = await addAddressData({
                consignee: imported.consignee,
                mobile: imported.mobile,
                mobileAreaCode: "86",
                countryCode: imported.countryCode,
                regionIds: imported.regionIds,
                regionNames: imported.regionNames.join(" "),
                address: imported.detailInfo,
                postcode: imported.postalCode,
                isDefault: 0
            });
            Taro.showToast({ title: t("已导入微信收货地址"), icon: "none" });

            const newId = Number(created?.addressId ?? created?.id ?? 0);
            if (isSelectingAddress && newId > 0) {
                // 合并拼接（批次B×D）：结算选址只改本地态、不落库 is_selected，
                // 与卡片点选同一口径——写 region store + 事件带 id 回传结算页。
                useRegionStore.getState().setCurrentSelectedAddressId(newId);
                Taro.eventCenter.trigger("refreshAddress", newId);
                Taro.navigateBack();
                return;
            }
            filterParams.current.page = 1;
            void getList();
        } catch (error: any) {
            console.error(error);
            Taro.showToast({ title: error?.message || t("保存失败，请重试"), icon: "none" });
        } finally {
            Taro.hideLoading();
        }
    };

    const isAddressSelected = (item: AddressFilterResult) =>
        isSelectingAddress ? Number(item.addressId) === checkoutAddressId : item.isSelected === 1;

    const handleSelectAddress = (item: AddressFilterResult) => {
        // 超出同城配送范围的地址不可选（v6 同口径）
        if (isAddressUnavailable(item)) return;
        void __selectedAddress(item.addressId);
    };

    const copyTips = () => {
        Taro.showToast({
            title: t("复制成功"),
            icon: "none"
        });
    };

    const __selectedAddress = async (id: number) => {
        // 结算选址只改本地态，不持久化（原版 from=checkout 同口径）。
        if (isSelectingAddress || prevRoute() === "pages/order/check") {
            useRegionStore.getState().setCurrentSelectedAddressId(id);
            Taro.eventCenter.trigger("refreshAddress", id);
            Taro.navigateBack();
            return;
        }
        Taro.showLoading({
            title: t("切换中")
        });
        try {
            await selectedAddress({ id });
            filterParams.current.page = 1;
            void getList();
        } catch (error: any) {
            console.error(error);
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
        } finally {
            Taro.hideLoading();
        }
    };

    return (
        <TigLayout title={t("收货地址")}>
            <View className="address-list" data-list-rev="YnUyMjgybmQ">
                {/* 原版：默认地址仅展示标识，只能在新增/编辑页设置；点卡片设当前选中 */}
                {displayAddressList.map((item) => (
                    <View
                        key={item.addressId}
                        className={`address-item${isAddressSelected(item) ? " is-selected" : ""}`}
                    >
                        <View className="address-item-content" onClick={() => handleSelectAddress(item)}>
                            <View className="address-item-middle">
                                <View className="user-info">
                                    <View className="address-list-name">{item.consignee}</View>
                                    <View className="phone">{displayMobile(item)}</View>
                                    {item.addressTag && <View className="address-tag">{item.addressTag}</View>}
                                    {item.isDefault === 1 && <View className="default-tag">{t("默认")}</View>}
                                    {item.isSelected === 1 && <View className="recent-tag">{t("最近使用")}</View>}
                                    {item.isInvalid && <View className="invalid-tag">{t("无效地址")}</View>}
                                </View>
                                <View className="address-desc">
                                    <View className="txt">{displayAddress(item)}</View>
                                    <View
                                        className="copy"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            copy(item.consignee + copyMobile(item) + displayAddress(item), copyTips);
                                        }}
                                    >
                                        {t("复制")}
                                    </View>
                                </View>
                            </View>
                            <View className="operation">
                                <View className="btn-wrap">
                                    <View
                                        className="icon"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleEdit(item.addressId);
                                        }}
                                    >
                                        <Text className="iconfont-h5 icon-edit" />
                                    </View>
                                    <View
                                        className="icon del"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleDel(item.addressId);
                                        }}
                                    >
                                        <Text className="iconfont-h5 icon-delete" />
                                    </View>
                                </View>
                            </View>
                        </View>
                    </View>
                ))}
                {/* 同城配送超出范围分组（v6 口径）：置底、置灰、不可选，编辑/删除仍可用 */}
                {unavailableAddressList.length > 0 && <View className="unavailable-title">{t("以下地址已超出配送范围")}</View>}
                {unavailableAddressList.map((item) => (
                    <View key={item.addressId} className="address-item address-item-disabled">
                        <View className="address-item-content" onClick={() => handleSelectAddress(item)}>
                            <View className="address-item-middle">
                                <View className="user-info">
                                    <View className="address-list-name">{item.consignee}</View>
                                    <View className="phone">{displayMobile(item)}</View>
                                    {item.addressTag && <View className="address-tag">{item.addressTag}</View>}
                                    {item.isDefault === 1 && <View className="default-tag">{t("默认")}</View>}
                                    {item.isSelected === 1 && <View className="recent-tag">{t("最近使用")}</View>}
                                </View>
                                <View className="address-desc">
                                    <View className="txt">{displayAddress(item)}</View>
                                </View>
                            </View>
                            <View className="operation">
                                <View className="btn-wrap">
                                    <View
                                        className="icon"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleEdit(item.addressId);
                                        }}
                                    >
                                        <Text className="iconfont-h5 icon-edit" />
                                    </View>
                                    <View
                                        className="icon del"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleDel(item.addressId);
                                        }}
                                    >
                                        <Text className="iconfont-h5 icon-delete" />
                                    </View>
                                </View>
                            </View>
                        </View>
                    </View>
                ))}
            </View>

            {!isLoadMore && !isLoading && addressList.length === 0 && (
                <View className="address-empty">
                    <EmptyBox centerContent height="100%" background="transparent" mode="list" text={t("暂无地址！")} />
                </View>
            )}

            <LoadingBox modelValue={isLoadMore} page={filterParams.current.page} length={addressList.length} />

            {/* 原版 tig-fixed-placeholder + tig-button2 height:73rpx → 固定底栏 + 等高占位 */}
            {/* TODO(MIGRATION)：tig-button2 尚无 React 版，按主题色实底按钮等价重写 */}
            <View className="address-list-btn-fixed-placeholder">
                <View className="address-list-btn-box">
                    {/* 【批次D】微信收货地址快捷导入：仅小程序端渲染，H5 不出现 */}
                    {process.env.TARO_ENV === "weapp" && (
                        <View className="btn btn--wechat" style="height: 73rpx" onClick={() => void handleImportWechatAddress()}>
                            {t("导入微信收货地址")}
                        </View>
                    )}
                    <View className="btn" style="height: 73rpx" onClick={handleAdd}>
                        <Text className="iconfont-h5 icon-jia" style="margin-right: 10rpx" />
                        {t("添加新地址")}
                    </View>
                </View>
            </View>
            <View className="address-list-btn-placeholder" />

            <TigLoadingPage modelValue={isLoading} />
        </TigLayout>
    );
}