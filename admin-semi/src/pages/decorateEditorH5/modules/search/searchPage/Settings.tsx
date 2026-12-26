/**
 * 搜索页 设置【我方新增】
 *
 * 内容设置：占位热词 / AI 搜索默认开关 / 底部 AI 钮显隐；搜索历史（固定
 * 最多两行实测、超出真删，无条数设置）、猜你想搜（手配词优先 + 个人历史
 * 相关/全站热词/新品词三来源开关，手配词列表 GroupListEditor 增删排序）、
 * 横幅（PicListField）、榜单
 * （页签标题 + 来源下拉，manual 时 ProductInfoSelect 手选快照）及每榜条数。
 * 扩展设置：强调色（空串 = 跟随主题 --general）/ 背景颜色。
 *
 * 数据口径：字段形状以 shared/search-page/model 的 SearchPageConfig 为准。
 * 编辑中不做 normalize（清空输入框会被 normalize 回退默认值、打字被顶回），
 * 只以 defaults 补缺字段；归一化在前台/预览侧统一做。两处控件形状适配：
 * - PicListField 的 picLink 是链接对象，契约里是字符串，进出各转一次；
 * - ProductInfoSelect 回写整行商品记录，落盘只留契约快照字段。
 */
import { Input, Switch } from "@douyinfe/semi-ui";
import {
    ColorField,
    NumberField,
    PicListField,
    SelectField,
    SettingGroup,
    SettingRow,
    TextField
} from "../../../shared/settingWidgets";
import GroupListEditor from "../../../shared/GroupListEditor";
import ProductInfoSelect from "../../../shared/ProductInfoSelect";
import { SettingsTabs } from "../../../shared/SettingsTabs";
import { useI18n } from "../../../../../i18n";
import {
    SEARCH_PAGE_LIMITS,
    normalizeSearchPageConfig,
    type SearchBanner,
    type SearchPageConfig,
    type SearchRankProduct
} from "../../../../../../../shared/search-page/model";

type Patch = Record<string, any>;
interface Props {
    data: Record<string, any>;
    onChange: (patch: Patch) => void;
}

const asBool = (v: unknown, fallback: boolean): boolean =>
    typeof v === "boolean" ? v : v === 1 ? true : v === 0 ? false : fallback;

/** boolean 开关行（settingWidgets 的 SwitchField 写 1/0 数字，与契约 boolean 不符，故本地承接） */
function BoolField({
    config,
    onChange,
    field,
    label,
    fallback = false
}: {
    config: SearchPageConfig;
    onChange: (patch: Patch) => void;
    field: keyof SearchPageConfig;
    label: string;
    /** 存量数据缺字段时的显示值（猜词三来源默认开，须传 true） */
    fallback?: boolean;
}) {
    return (
        <SettingRow label={label}>
            <Switch
                checked={asBool(config[field], fallback)}
                onChange={(v: boolean) => onChange({ [field]: !!v })}
            />
        </SettingRow>
    );
}

const RANK_SOURCE_OPTIONS = [
    { value: "sale", label: "按销量" },
    { value: "hot", label: "按热度" },
    { value: "new", label: "按上新" },
    { value: "best", label: "精品推荐" },
    { value: "manual", label: "手动选品" }
];

// 标准链接抽屉会返回 path、data、appLink 等参数，旧的普通 URL 同样可编辑。
function linkValue(link?: string) {
    if (link?.trim().startsWith("{")) {
        try { return JSON.parse(link); } catch { /* 保留旧值 */ }
    }
    return { link: link || "", title: "" };
}
function toContractBanner(item: Record<string, any>): SearchBanner {
    const target = item.picLink;
    const picLink = typeof target === "string" ? target : target?.path ? JSON.stringify(target) : target?.link || target?.appLink || "";
    return { picUrl: item.picUrl || "", picThumb: item.picThumb, picTitle: item.picTitle, picLink };
}

/** ProductInfoSelect 整行记录 → 契约快照（保留既有角标） */
function toRankProducts(rows: Array<Record<string, any>>, existing: SearchRankProduct[]): SearchRankProduct[] {
    const badgeById = new Map(existing.map((p) => [Number(p.productId), p.badge]));
    return rows
        .filter((row) => Number(row?.productId) > 0)
        .map((row) => {
            const product: SearchRankProduct = {
                productId: Number(row.productId),
                productName: String(row.productName || "")
            };
            const picUrl = row.picUrl || row.picThumb;
            const picThumb = row.picThumb || row.picUrl;
            if (picUrl) product.picUrl = String(picUrl);
            if (picThumb) product.picThumb = String(picThumb);
            const badge = badgeById.get(Number(row.productId)) || row.badge;
            if (badge) product.badge = String(badge);
            return product;
        });
}

export default function Settings({ data, onChange }: Props) {
    const { t } = useI18n();
    const base = normalizeSearchPageConfig(undefined);
    const config: SearchPageConfig = {
        ...base,
        ...(data ?? {}),
        guessWords: Array.isArray(data?.guessWords) ? data.guessWords : base.guessWords,
        banners: Array.isArray(data?.banners) ? data.banners : base.banners,
        rankTabs: Array.isArray(data?.rankTabs) ? data.rankTabs : base.rankTabs
    };
    const props = { data: config as unknown as Record<string, any>, onChange };

    const content = (
        <div key="content">
            <SettingGroup title="搜索框">
                <TextField {...props} field="placeholder" label="占位热词" placeholder="搜索商品" />
                <TextField {...props} field="submitLabel" label="按钮文字" />
                <BoolField config={config} onChange={onChange} field="showAiToggle" label="显示 AI 开关" />
                <BoolField config={config} onChange={onChange} field="aiDefaultOn" label="AI搜索默认开启" />
                <BoolField config={config} onChange={onChange} field="showAiButton" label="显示底部AI按钮" />
                {config.showAiButton && <TextField {...props} field="aiLabel" label="悬浮按钮文字" />}
            </SettingGroup>
        </div>
    );
    const discovery = (
        <div key="discovery">
            <SettingGroup title="搜索历史与猜你想搜">
                <BoolField config={config} onChange={onChange} field="showHistory" label="显示搜索历史" />
                {asBool(config.showHistory, true) && (
                    <div style={{ fontSize: 12, color: "#758196", padding: "0 12px 8px" }}>
                        {t("历史最多显示两行，按屏幕宽度自动排版，超出两行的最旧记录自动删除")}
                    </div>
                )}
                <BoolField config={config} onChange={onChange} field="showGuess" label="显示猜你想搜" />
                {asBool(config.showGuess, true) && (
                    <>
                        <NumberField {...props} field="guessCount" label="每批显示" min={1} max={12} suffix="条" />
                        <BoolField config={config} onChange={onChange} field="guessUsePersonal" label="个人历史相关" fallback />
                        <BoolField config={config} onChange={onChange} field="guessUseHot" label="全站热词" fallback />
                        <BoolField config={config} onChange={onChange} field="guessUseNew" label="新品词" fallback />
                        <div style={{ fontSize: 12, color: "#758196", padding: "8px 12px" }}>
                            {t("下方手配词优先展示，其后依次为个人历史相关、全站热词、新品词；与搜索历史重复的词不重复显示")}
                        </div>
                        <GroupListEditor
                            data={props.data}
                            onChange={onChange}
                            field="guessWords"
                            addText="添加手配词"
                            emptyItem={{ text: "", badge: "" }}
                            canAdd={config.guessWords.length < SEARCH_PAGE_LIMITS.guessWords}
                            title="手配词" itemTitle={(item) => item.text || t("新手配词")}
                            renderItem={(_item, _index, itemProps) => (
                                <>
                                    <TextField {...itemProps} field="text" label="手配词" placeholder="请输入手配词" />
                                    <TextField {...itemProps} field="badge" label="角标" placeholder="新品/荐/热" />
                                </>
                            )}
                        />
                    </>
                )}
            </SettingGroup>

        </div>
    );
    const carousel = (
        <div key="carousel">
            <SettingGroup title="轮播图片">
                <BoolField config={config} onChange={onChange} field="showBanner" label="显示横幅" />
                {asBool(config.showBanner, true) && (
                    <>
                    <BoolField config={config} onChange={onChange} field="bannerAutoplay" label="自动轮播" />
                    {config.bannerAutoplay && <NumberField {...props} field="bannerInterval" label="轮播间隔" min={2} max={15} suffix="秒" />}
                    <BoolField config={config} onChange={onChange} field="bannerDots" label="指示点" />
                    <NumberField {...props} field="bannerHeight" label="图片高度" min={80} max={500} suffix="rpx" />
                    <NumberField {...props} field="bannerRadius" label="图片圆角" min={0} max={60} suffix="rpx" />
                    <div style={{ fontSize: 12, color: "#758196", padding: "8px 12px" }}>建议尺寸 710 × {config.bannerHeight}，支持替换、排序及独立跳转。</div>
                    <PicListField
                        data={{
                            banners: config.banners.map((b) => ({
                                ...b,
                                picLink: linkValue(b.picLink)
                            }))
                        }}
                        onChange={(patch) =>
                            onChange({
                                banners: (Array.isArray(patch.banners) ? patch.banners : []).map(toContractBanner)
                            })
                        }
                        field="banners"
                        label="横幅图片"
                        max={SEARCH_PAGE_LIMITS.banners}
                        addText="添加轮播图"
                    />
                    </>
                )}
            </SettingGroup>

        </div>
    );
    const ranking = (
        <div key="ranking">
            <SettingGroup title="榜单">
                <BoolField config={config} onChange={onChange} field="showRank" label="显示榜单" />
                {asBool(config.showRank, true) && (
                    <>
                        <NumberField
                            {...props}
                            field="rankCount"
                            label="每榜条数"
                            min={SEARCH_PAGE_LIMITS.rankCountMin}
                            max={SEARCH_PAGE_LIMITS.rankCountMax}
                            suffix="条"
                        />
                        <GroupListEditor
                            data={props.data}
                            onChange={onChange}
                            field="rankTabs"
                            addText="添加榜单页签"
                            emptyItem={{ title: "新榜单", source: "sale" }}
                            canAdd={config.rankTabs.length < SEARCH_PAGE_LIMITS.rankTabs}
                            canRemove={(list) => list.length > 1}
                            title="榜单页签" itemTitle={(item) => item.title || t("榜单页签")}
                            renderItem={(item, _index, itemProps) => (
                                <>
                                    <TextField {...itemProps} field="title" label="页签标题" placeholder="请输入标题" />
                                    <SelectField
                                        data={item}
                                        onChange={(patch) =>
                                            itemProps.onChange(
                                                patch.source === "manual"
                                                    ? { ...patch, products: item.products ?? [] }
                                                    : patch
                                            )
                                        }
                                        field="source"
                                        label="榜单来源"
                                        options={RANK_SOURCE_OPTIONS}
                                    />
                                    {item.source === "manual" && (
                                        <div style={{ padding: "4px 0 8px" }}>
                                            <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>
                                                {t("手动选品")}
                                            </div>
                                            <ProductInfoSelect
                                                value={(Array.isArray(item.products) ? item.products : []).map(
                                                    (p: SearchRankProduct) => ({
                                                        ...p,
                                                        picThumb: p.picThumb || p.picUrl || ""
                                                    })
                                                )}
                                                maxSelection={SEARCH_PAGE_LIMITS.rankProducts}
                                                onChange={(rows) =>
                                                    itemProps.onChange({
                                                        products: toRankProducts(
                                                            rows,
                                                            Array.isArray(item.products) ? item.products : []
                                                        )
                                                    })
                                                }
                                            />
                                            {(item.products ?? []).map((product: SearchRankProduct, i: number) => (
                                                <div key={product.productId} style={{ marginTop: 10 }}>
                                                    <div style={{ fontSize: 12, marginBottom: 4 }}>{i + 1}. {product.productName}</div>
                                                    <Input value={product.badge || ""} maxLength={6} showClear placeholder="商品角标（新品、热、荐）"
                                                        onChange={badge => itemProps.onChange({
                                                            products: item.products.map((p: SearchRankProduct, j: number) => j === i ? { ...p, badge } : p)
                                                        })} />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </>
                            )}
                        />
                    </>
                )}
            </SettingGroup>
        </div>
    );

    const extend = (
        <div key="extend">
            <SettingGroup title="颜色">
                <ColorField {...props} field="accentColor" label="强调色" resetValue="#ff6900" />
                <div style={{ fontSize: 12, color: "#999", padding: "0 0 8px" }}>
                    {t("强调色留空时跟随主题色")}
                </div>
                <ColorField {...props} field="backgroundColor" label="背景颜色" resetValue="#ffffff" allowEmpty={false} />
            </SettingGroup>
        </div>
    );

    return <SettingsTabs tabs={["搜索框", "推荐词", "轮播图", "榜单", "样式"]}>
        {[content, discovery, carousel, ranking, extend]}
    </SettingsTabs>;
}
