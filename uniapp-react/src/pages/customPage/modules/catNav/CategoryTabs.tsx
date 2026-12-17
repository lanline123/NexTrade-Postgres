import { ScrollView, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { designPxToDevicePx } from "@/components/modules";
import { usecatnavStore } from "@/store/catnav";
import { t } from "@/utils/i18n";

interface Props {
    module: any;
    onChangeCatNav?: (data: any) => void;
    onIsCut?: (val: boolean) => void;
}

export default function CategoryTabs({ module, onChangeCatNav, onIsCut }: Props) {
    const navLeft = usecatnavStore(s => s.navLeft);
    const currentId = usecatnavStore(s => s.currentCatnavId);
    const categories = Array.isArray(module.navList)
        ? module.navList.filter((item: any) => Number.isSafeInteger(Number(item?.mobileCatNavId)) && Number(item.mobileCatNavId) > 0)
        : [];
    const tabs = [{ mobileCatNavId: 0, categoryName: t("推荐") }, ...categories];

    function select(nav: any, index: number, left: number) {
        onIsCut?.(false);
        const id = Number(nav.mobileCatNavId);
        const margin = designPxToDevicePx(10, Taro.getWindowInfo().windowWidth);
        const offset = index === 0 ? 0 : Math.max(0, left - (left - margin) / index);
        const catColor = nav.catColor ?? "";
        const showCatNav = id > 0 ? 1 : 0;
        usecatnavStore.setState({ navLeft: offset, currentCatnavId: id, catColor, showCatNav });
        onChangeCatNav?.({
            id, categoryId: Number(nav.categoryId) || 0, catColor, showCatNav,
            imgUrl: nav.imgUrl ?? [], childCatInfo: nav.childCatInfo ?? [], brandInfo: nav.brandInfo ?? []
        });
    }

    return (
        <ScrollView className="item-cat_nav-con" scrollLeft={navLeft} scrollWithAnimation scrollX>
            <View className="cat-nav-list">
                {tabs.map((nav, index) => (
                    <View
                        key={nav.mobileCatNavId}
                        className={`nav-item ${currentId === Number(nav.mobileCatNavId) ? "current" : ""}`}
                        style={{ width: `${module.itemWidth ?? 50}%` }}
                        onClick={(event: any) => select(nav, index, event.currentTarget.offsetLeft ?? 0)}
                    >
                        <View className="tit" style={`color: ${module.textColor};`}>{nav.categoryName}</View>
                    </View>
                ))}
            </View>
        </ScrollView>
    );
}
