import { useEffect, useRef, useState } from "react";
import { View } from "@tarojs/components";
import Taro, { useDidShow, usePullDownRefresh, useReachBottom, useRouter, useShareAppMessage, useShareTimeline } from "@tarojs/taro";

import DecorateModules from "./components/DecorateModules";
import Masonry from "@/components/masonry/Masonry";
import EmptyBox from "@/components/empty-box/EmptyBox";
import TigBackTop from "@/components/tig/tig-back-top";
import TigLoadingPage from "@/components/tig/tig-loadingpage";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { getIndex, getCateProduct } from "@/api/home/home";
import type { GetProductFilterResult } from "@/types/home/home";
import { usecatnavStore } from "@/store/catnav";
import { handleDecorateLoadError } from "@/utils/handleDecorateLoadError";
import { usePageGuards } from "@/utils/pageMixin";
import { useConfigStore } from "@/store/config";
import { useScrollTop } from "@/hooks";

import "./index.scss";

export default function CustomPage() {
    usePageGuards();
    const router = useRouter();
    const { scrollTop } = useScrollTop();
    const resetCatnav = usecatnavStore((s) => s.reset);
    const previewId = useConfigStore((s) => s.previewId);

    const [loading, setLoading] = useState(false);
    /** 非模板类加载失败（区别于 handleDecorateLoadError 已处理的模板不存在）：错误态+重试，不再白页 */
    const [loadError, setLoadError] = useState(false);
    const [modulesData, setModulesData] = useState<any[]>([]);
    const [refreshVersion, setRefreshVersion] = useState(0);
    const [pageModule, setPageModule] = useState<any>({});
    const [currentCategoryId, setCurrentCategoryId] = useState(0);
    const [commodityList, setCommodityList] = useState<GetProductFilterResult[]>([]);

    const pageRef = useRef(1);
    const loadendRef = useRef(false);
    const loadingRef = useRef(false);
    const currentCategoryIdRef = useRef(0);

    const getProductList = async () => {
        try {
            const result = await getCateProduct({ categoryId: currentCategoryIdRef.current, page: pageRef.current });
            if (result.records && result.records.length > 0) {
                setCommodityList((prev) => [...prev, ...result.records]);
                loadendRef.current = false;
            } else {
                loadendRef.current = true;
            }
        } catch (error) {
            console.error(error);
        }
    };

    const loadGoodsList = (categoryId: number) => {
        currentCategoryIdRef.current = categoryId;
        setCurrentCategoryId(categoryId);
        if (categoryId === 0) return;
        pageRef.current = 1;
        loadendRef.current = false;
        setCommodityList([]);
        void getProductList();
    };

    const getIndexData = async (id?: number, refreshing = false) => {
        if (!refreshing) setLoading(true);
        setLoadError(false);
        loadingRef.current = true;
        try {
            const res = await getIndex(id);
            if (refreshing) {
                currentCategoryIdRef.current = 0;
                setCurrentCategoryId(0);
                resetCatnav();
                setRefreshVersion(value => value + 1);
            }
            setModulesData(res.moduleList);
            setPageModule(res.pageModule);
        } catch (error) {
            if (await handleDecorateLoadError(error)) {
                return;
            }
            console.error(error);
            setLoadError(true);
        } finally {
            setLoading(false);
            loadingRef.current = false;
        }
    };

    const pageId = router.params.id ? Number(router.params.id) : previewId || undefined;
    useEffect(() => {
        void getIndexData(pageId);
        resetCatnav();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [router.params.id]);

    usePullDownRefresh(() => {
        void getIndexData(pageId, true).finally(() => Taro.stopPullDownRefresh());
    });

    useReachBottom(() => {
        if (currentCategoryIdRef.current > 0 && !loadingRef.current && !loadendRef.current) {
            pageRef.current += 1;
            void getProductList();
        }
    });

    // 旧 onShow：返回本页时恢复滚动位置（旧延时 50ms，本页比首页多一档）
    useDidShow(() => {
        if (scrollTop > 0) {
            setTimeout(() => {
                void Taro.pageScrollTo({ scrollTop, duration: 0 });
            }, 50);
        }
    });

    useShareAppMessage(() => {
        return {
            title: useConfigStore.getState().baseInfo.shopTitle
        };
    });

    useShareTimeline(() => {
        return {
            title: useConfigStore.getState().baseInfo.shopTitle
        };
    });

    return (
        <TigLayout>
            <View className="custom-decorate-page">
                {loading ? (
                    <TigLoadingPage modelValue />
                ) : loadError && modulesData.length === 0 ? (
                    <EmptyBox
                        height="auto"
                        text="页面加载失败，请检查网络后重试"
                        actionText="重新加载"
                        onAction={() => void getIndexData(pageId)}
                    />
                ) : (
                    <View className="index">
                        <View className="decorate-page-window">
                            <DecorateModules key={refreshVersion} modules={modulesData} pageModles={pageModule} scrollTop={scrollTop} onLoadGoodsList={loadGoodsList} />
                            {currentCategoryId > 0 && commodityList.length > 0 && <Masonry commodityList={commodityList} />}
                        </View>
                    </View>
                )}
                <TigBackTop scrollTop={scrollTop} />
            </View>
        </TigLayout>
    );
}
