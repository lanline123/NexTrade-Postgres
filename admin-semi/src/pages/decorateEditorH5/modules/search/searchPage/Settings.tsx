/**
 * 搜索页 设置【我方新增】
 *
 * 内容设置：占位热词 / AI 搜索默认开关 / 底部 AI 钮显隐；搜索历史、猜你想搜
 * （词 + 角标列表，GroupListEditor 增删排序）、横幅（PicListField）、榜单
 * （页签标题 + 来源下拉，manual 时 ProductInfoSelect 手选快照）及每榜条数。
 * 扩展设置：强调色（空串 = 跟随主题 --general）/ 背景颜色。
 *
 * 数据口径：字段形状以 shared/search-page/model 的 SearchPageConfig 为准。
 * 编辑中不做 normalize（清空输入框会被 normalize 回退默认值、打字被顶回），
 * 只以 defaults 补缺字段；归一化在前台/预览侧统一做。两处控件形状适配：
 * - PicListField 的 picLink 是链接对象，契约里是字符串，进出各转一次；
 * - ProductInfoSelect 回写整行商品记录，落盘只留契约快照字段。
 */
import { Switch } from "@douyinfe/semi-ui";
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
    label
}: {
    config: SearchPageConfig;
    onChange: (patch: Patch) => void;
    field: keyof SearchPageConfig;
    label: string;
}) {
    return (
        <SettingRow label={label}>
            <Switch
                checked={asBool(config[field], false)}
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

/** PicListField 条目（picLink 对象）→ 契约横幅（picLink 字符串） */
function toContractBanner(item: Record<string, any>): SearchBanner {
    const rawLink = item?.picLink;
    const link =
        typeof rawLink === "string"
            ? rawLink
            : rawLink && typeof rawLink === "object"
              ? String(rawLink.link || rawLink.path || rawLink.appLink || "")
              : "";
    const banner: SearchBanner = { picUrl: String(item?.picUrl || "") };
    if (item?.picThumb) banner.picThumb = String(item.picThumb);
    if (link) banner.picLink = link;
    if (item?.picTitle) banner.picTitle = String(item.picTitle);
    return banner;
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
                <BoolField config={config} onChange={onChange} field="aiDefaultOn" label="AI搜索默认开启" />
                <BoolField config={config} onChange={onChange} field="showAiButton" label="显示底部AI按钮" />
            </SettingGroup>

            <SettingGroup title="搜索历史与猜你想搜">
                <BoolField config={config} onChange={onChange} field="showHistory" label="显示搜索历史" />
                <BoolField config={config} onChange={onChange} field="showGuess" label="显示猜你想搜" />
                {asBool(config.showGuess, true) && (
                    <GroupListEditor
                        data={props.data}
                        onChange={onChange}
                        field="guessWords"
                        addText="添加热词"
                        emptyItem={{ text: "", badge: "" }}
                        canAdd={config.guessWords.length < SEARCH_PAGE_LIMITS.guessWords}
                        itemTitle={(item) => item.text || t("新热词")}
                        renderItem={(_item, _index, itemProps) => (
                            <>
                                <TextField {...itemProps} field="text" label="热词" placeholder="请输入热词" />
                                <TextField {...itemProps} field="badge" label="角标" placeholder="新品/荐/热" />
                            </>
                        )}
                    />
                )}
            </SettingGroup>

            <SettingGroup title="横幅">
                <BoolField config={config} onChange={onChange} field="showBanner" label="显示横幅" />
                {asBool(config.showBanner, true) && (
                    <PicListField
                        data={{
                            banners: config.banners.map((b) => ({
                                ...b,
                                picLink: { link: b.picLink || "", title: "" }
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
                        addText="添加横幅"
                    />
                )}
            </SettingGroup>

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
                            itemTitle={(item) => item.title || t("榜单页签")}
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

    return <SettingsTabs tabs={["内容设置", "扩展设置"]}>{[content, extend]}</SettingsTabs>;
}
