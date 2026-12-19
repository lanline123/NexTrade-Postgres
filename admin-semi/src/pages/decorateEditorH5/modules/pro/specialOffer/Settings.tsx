/**
 * 天天特价 设置（对齐 view/admin mobilePro/specialOffer/Settings.vue）
 *
 * 页签：商品设置 / 扩展设置（颜色设置 + ExtensionStyleSettings type="specialOffer"）。
 * - 商品来源：手动商品走共享 ProductInfoSelect（快照式选品），可增删/更换/拖拽
 *   排序 productList；商品分组走共享 ProductGroupSelect（默认口径：单组，
 *   列表为空时可添加，卡内可换组/删除/编辑 menuTitle 与商品个数）；
 * - 模块颜色风格切换的联动与原版 resetColor 一致：写回 moduleColor.countdownTitleColor 与
 *   contentStyle.gradientColorA/B 为 ModuleTheme 预设；
 * - 打开设置时的主题色同步对齐原版 immediate watch：contentStyle.gradientColorA/B 均为空
 *   （旧数据）时，按当前 moduleColorStyle 预设写回 countdownTitleColor 与 gradientColorA/B
 *   （一次性守卫 + diff 守卫，同 wave2-data 写回口径）；
 * - prodcutTitles 逐项编辑：按原版 pushProductTitle 语义补齐（手动=productList 长度，
 *   分组=6），新项默认「自定义大标题/自定义卖点」，键名 title{n}/sellingPoints{n} 逐字保留；
 * - 按钮链接 SelectLink 以文本输入承接，写回 buttonLink.link.link 同一嵌套结构；
 * - 每日时间以原生 time 输入承接（原版 el-time-picker is-range），写回时间戳数组。
 */
import { useEffect, useRef } from "react";
import { DatePicker, Input, InputNumber, TimePicker } from "@douyinfe/semi-ui";
import AlphaColorInput from "../../../../../components/AlphaColorInput";
import {
    SettingGroup,
    SettingRow,
    RadioRowField,
    RadioField,
    RangeField,
    ColorField,
    TextField,
    DecDivider
} from "../../../shared/settingWidgets";
import { SettingsTabs, ExtensionStyleSettings, PicFillTypeField } from "../../../shared/styleEdits";
import ProductInfoSelect from "../../../shared/ProductInfoSelect";
import ProductGroupSelect from "../../../shared/ProductGroupSelect";
import { SPECIAL_OFFER_THEMES } from "./Preview";
import { useI18n } from "../../../../../i18n";
import { ProductCategoryField, ProductTagField } from "../../../../../components/decorate/ProductSourceSelect";

type Patch = Record<string, any>;
interface Props {
    data: Record<string, any>;
    onChange: (patch: Patch) => void;
    moduleIndex?: number;
}

const SHOW_OPTIONS = [
    { value: 1, label: "显示" },
    { value: 0, label: "不显示" }
];
const WEIGHT_OPTIONS = [
    { value: 400, label: "常规体" },
    { value: 700, label: "加粗体" }
];

function toTimeInput(ts: number): string {
    if (!ts) return "";
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function timeInputToTs(base: number, value: string): number {
    const [h, m] = value.split(":").map((x) => Number(x) || 0);
    const d = new Date(base || Date.now());
    d.setHours(h, m, 0, 0);
    return d.getTime();
}
function toDatetimeInput(ts: number): string {
    if (!ts) return "";
    const d = new Date(ts);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function SpecialOfferSettings({ data, onChange, moduleIndex }: Props) {
    const { t } = useI18n();
    const mt = data?.moduleTitle ?? {};
    const mtProps: Props = { data: mt, onChange: (patch: Patch) => onChange({ moduleTitle: { ...mt, ...patch } }) };
    const mc = data?.moduleColor ?? {};
    const mcProps: Props = { data: mc, onChange: (patch: Patch) => onChange({ moduleColor: { ...mc, ...patch } }) };

    const productList: Array<Record<string, any>> = Array.isArray(data?.productList) ? data.productList : [];
    const productGroups: Array<Record<string, any>> = Array.isArray(data?.productGroups) ? data.productGroups : [];
    // 逐项标题计数（原版口径不封顶）：分组固定 6；全部/按分类/按标签按配置数量 productNum 计（默认 6）；手动按已选商品数
    const titlesCount =
        data?.productSource === "productGroup"
            ? 6
            : data?.productSource === "all" || data?.productSource === "category" || data?.productSource === "tag"
              ? Math.max(0, Number(data?.productNum ?? 6) || 0)
              : productList.length;
    const prodcutTitles: Array<Record<string, any>> = Array.isArray(data?.prodcutTitles) ? data.prodcutTitles : [];
    const patchTitle = (index: number, key: string, value: string) => {
        const next = [...prodcutTitles];
        while (next.length <= index) {
            const i = next.length;
            next.push({ [`title${i + 1}`]: "自定义大标题", [`sellingPoints${i + 1}`]: "自定义卖点" });
        }
        next[index] = { ...next[index], [key]: value };
        onChange({ prodcutTitles: next });
    };

    const daily: number[] = Array.isArray(mt.dailyTime) ? mt.dailyTime : [];
    const btnLinkUrl = mt.buttonLink?.link?.link ?? (typeof mt.buttonLink?.link === "string" ? mt.buttonLink.link : "");

    const changeColorStyle = (style: string) => {
        const theme = SPECIAL_OFFER_THEMES[style];
        const patch: Patch = { moduleColorStyle: style };
        if (theme) {
            patch.moduleColor = { ...mc, countdownTitleColor: theme.textColor };
            patch.contentStyle = { ...(data?.contentStyle ?? {}), gradientColorA: theme.gradientColorA, gradientColorB: theme.gradientColorB };
        }
        onChange(patch);
    };

    // ===== 打开设置主题色同步（对齐原版 Edit.vue immediate watch）=====
    // gradientColorA/B 均为空（旧数据）时，首次打开按当前 moduleColorStyle 预设写回
    // countdownTitleColor 与 gradientColorA/B；每个模块仅执行一次，diff 为空不写回。
    const dataRef = useRef(data);
    dataRef.current = data;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const themeSyncKeyRef = useRef<string | null>(null);
    useEffect(() => {
        const key = moduleIndex !== undefined && moduleIndex !== null ? `idx:${moduleIndex}` : "single";
        if (themeSyncKeyRef.current === key) return;
        themeSyncKeyRef.current = key;
        const d = dataRef.current ?? {};
        const style = d.moduleColorStyle ? String(d.moduleColorStyle) : "";
        const theme = style ? SPECIAL_OFFER_THEMES[style] : undefined;
        if (!theme) return;
        const cs = d.contentStyle ?? {};
        const isEmpty = (v: any) => v === "" || v === null || v === undefined;
        if (!isEmpty(cs.gradientColorA) || !isEmpty(cs.gradientColorB)) return;
        const patch: Patch = {
            contentStyle: { ...cs, gradientColorA: theme.gradientColorA, gradientColorB: theme.gradientColorB }
        };
        const mcNow = d.moduleColor ?? {};
        if (mcNow.countdownTitleColor !== theme.textColor) {
            patch.moduleColor = { ...mcNow, countdownTitleColor: theme.textColor };
        }
        onChangeRef.current(patch);
    });

    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["商品设置", "扩展设置"]}>
                <>
                    <SettingGroup title="商品设置">
                        <RadioRowField
                            data={data}
                            onChange={(patch: Patch) => {
                                // 切到按标签且未选过标签时播种默认 best（与共享 ProductTagField 显示口径一致，落库显式）
                                if (patch.productSource === "tag" && !data?.productTag) patch = { ...patch, productTag: "best" };
                                onChange(patch);
                            }}
                            field="productSource"
                            label="商品来源"
                            options={[
                                { value: "products", label: "手动选择" },
                                { value: "productGroup", label: "商品分组" },
                                { value: "category", label: "按分类" },
                                { value: "tag", label: "按标签" },
                                { value: "all", label: "全部商品" }
                            ]}
                        />
                        {data?.productSource === "products" ? (
                            <SettingRow label="选择商品" block>
                                <ProductInfoSelect value={productList} onChange={(next) => onChange({ productList: next })} isMultiple />
                                <div style={{ color: "#646a73", fontSize: 12, lineHeight: 1.6, marginTop: 8 }}>{t("提示：您可以通过拖拽进行商品排序")}</div>
                            </SettingRow>
                        ) : data?.productSource === "all" || data?.productSource === "category" || data?.productSource === "tag" ? (
                            <>
                                {data?.productSource === "category" ? (
                                    <ProductCategoryField
                                        // 共享件写标量 productCategoryId；存量路径数组取末级展示，改选后回写标量
                                        value={{ ...data, productCategoryId: Array.isArray(data?.productCategoryId) ? Number(data.productCategoryId[data.productCategoryId.length - 1]) || 0 : data?.productCategoryId }}
                                        onChange={onChange}
                                        showNumber={false}
                                    />
                                ) : data?.productSource === "tag" ? (
                                    <ProductTagField value={data} onChange={onChange} showNumber={false} />
                                ) : null}
                                <SettingRow label="商品数量">
                                    <InputNumber
                                        value={Number(data?.productNum ?? 6)}
                                        min={1}
                                        style={{ width: 120 }}
                                        onChange={(v: any) => onChange({ productNum: Number(v) || 0 })}
                                    />
                                </SettingRow>
                                <div style={{ color: "#646a73", fontSize: 12, lineHeight: 1.6, marginTop: 8 }}>
                                    {data?.productSource === "all"
                                        ? t("自动展示全站上架商品（含门店商品），新上架商品会自动进入。")
                                        : data?.productSource === "category"
                                          ? t("按所选分类自动展示商品，该分类新上架商品会自动进入。未选择分类时不展示商品。")
                                          : t("按所选标签自动展示商品，新打标商品会自动进入。")}
                                </div>
                            </>
                        ) : (
                            <SettingRow label="商品分组" block>
                                <ProductGroupSelect value={productGroups} onChange={(next) => onChange({ productGroups: next })} />
                            </SettingRow>
                        )}
                        <SettingRow label="模块颜色风格" block>
                            <RadioField
                                data={data}
                                onChange={(patch: Patch) => {
                                    if (patch.moduleColorStyle) changeColorStyle(String(patch.moduleColorStyle));
                                    else onChange(patch);
                                }}
                                field="moduleColorStyle"
                                options={[
                                    { value: "orange", label: "番茄橙" },
                                    { value: "red", label: "中国红" },
                                    { value: "blue", label: "天空蓝" },
                                    { value: "green", label: "森林绿" },
                                    { value: "purple", label: "紫罗兰" },
                                    { value: "grey", label: "深灰色" },
                                    { value: "chocolate", label: "巧克力" },
                                    { value: "brown", label: "马鞍棕" }
                                ]}
                            />
                        </SettingRow>
                    </SettingGroup>
                    {Number(data?.showProdcutTitles) === 1 && titlesCount > 0 ? (
                        <SettingGroup title="自定义标题/卖点">
                            {Array.from({ length: titlesCount }, (_, index) => (
                                <div key={index}>
                                    <SettingRow label={`商品${index + 1}标题`}>
                                        <Input
                                            value={prodcutTitles[index]?.[`title${index + 1}`] ?? ""}
                                            placeholder={t("请输入标题内容")}
                                            style={{ width: 240, maxWidth: "100%" }}
                                            onChange={(v: string) => patchTitle(index, `title${index + 1}`, v)}
                                        />
                                    </SettingRow>
                                    <SettingRow label={`商品${index + 1}卖点`}>
                                        <Input
                                            value={prodcutTitles[index]?.[`sellingPoints${index + 1}`] ?? ""}
                                            placeholder={t("请输入卖点内容")}
                                            style={{ width: 240, maxWidth: "100%" }}
                                            onChange={(v: string) => patchTitle(index, `sellingPoints${index + 1}`, v)}
                                        />
                                    </SettingRow>
                                </div>
                            ))}
                        </SettingGroup>
                    ) : null}
                    <SettingGroup title="模块标题设置">
                        <TextField {...mtProps} field="title" label="模块大标题" placeholder="请输入标题内容" />
                        <TextField {...mtProps} field="subTitle" label="模块小标题" placeholder="请输入标题内容" />
                        <RadioRowField
                            {...mtProps}
                            field="topRightType"
                            label="顶部右侧展示"
                            options={[
                                { value: "countdown", label: "倒计时" },
                                { value: "button", label: "按钮" }
                            ]}
                        />
                        {mt.topRightType === "button" ? (
                            <>
                                <TextField {...mtProps} field="buttonText" label="按钮文案" placeholder="请输入按钮文案" />
                                <SettingRow label="按钮跳转链接">
                                    <Input
                                        value={btnLinkUrl}
                                        placeholder={t("跳转链接，如 /pages/product/index?id=1")}
                                        style={{ width: 240, maxWidth: "100%" }}
                                        onChange={(v: string) =>
                                            mtProps.onChange({
                                                buttonLink: { ...(mt.buttonLink || {}), link: { ...(mt.buttonLink?.link && typeof mt.buttonLink.link === "object" ? mt.buttonLink.link : {}), link: v } }
                                            })
                                        }
                                    />
                                </SettingRow>
                            </>
                        ) : (
                            <>
                                <TextField {...mtProps} field="countdownTitle" label="倒计时文案" placeholder="请输入倒计时文案" />
                                <RadioRowField
                                    {...mtProps}
                                    field="countdownType"
                                    label="倒计时类型"
                                    options={[
                                        { value: "dailyCycle", label: "每日循环" },
                                        { value: "specifyTime", label: "指定时间" }
                                    ]}
                                />
                                {mt.countdownType === "specifyTime" ? (
                                    <SettingRow label="活动结束时间">
                                        <DatePicker
                                            type="dateTime"
                                            format="yyyy-MM-dd HH:mm"
                                            value={mt.specifyTime ? new Date(Number(mt.specifyTime)) : undefined}
                                            style={{ width: 240, maxWidth: "100%" }}
                                            onChange={(date) => mtProps.onChange({ specifyTime: date ? new Date(date as Date).getTime() || 0 : 0 })}
                                        />
                                    </SettingRow>
                                ) : (
                                    <>
                                        <SettingRow label="每日开始时间">
                                            <TimePicker format="HH:mm" value={daily[0] ? new Date(Number(daily[0])) : undefined} style={{ width: 240, maxWidth: "100%" }} onChange={(_time, timeString) => { if (timeString) mtProps.onChange({ dailyTime: [timeInputToTs(Number(daily[0]) || 0, String(timeString)), daily[1] ?? 0] }); }} />
                                        </SettingRow>
                                        <SettingRow label="每日结束时间">
                                            <TimePicker format="HH:mm" value={daily[1] ? new Date(Number(daily[1])) : undefined} style={{ width: 240, maxWidth: "100%" }} onChange={(_time, timeString) => { if (timeString) mtProps.onChange({ dailyTime: [daily[0] ?? 0, timeInputToTs(Number(daily[1]) || 0, String(timeString))] }); }} />
                                        </SettingRow>
                                    </>
                                )}
                            </>
                        )}
                    </SettingGroup>
                    <SettingGroup title="参数设置">
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="picScale"
                            label="图片比例"
                            options={[
                                { value: "3:2", label: "3:2" },
                                { value: "1:1", label: "1:1" },
                                { value: "3:4", label: "3:4" },
                                { value: "16:9", label: "16:9" }
                            ]}
                        />
                        <PicFillTypeField data={data} onChange={onChange} field="picFillType" label="图片填充" />
                        <RangeField data={data} onChange={onChange} field="productWidth" label="商品宽度" min={25} max={50} />
                        <RangeField data={data} onChange={onChange} field="productRadius" label="商品圆角" max={40} />
                    </SettingGroup>
                    <DecDivider />
                    <SettingGroup title="自定义商品标题/卖点">
                        <RadioRowField data={data} onChange={onChange} field="showProdcutTitles" label="是否显示" options={SHOW_OPTIONS} />
                        {Number(data?.showProdcutTitles) === 1 ? (
                            <>
                                <RadioRowField data={data} onChange={onChange} field="showProductName" label="商品名称" options={SHOW_OPTIONS} />
                                {Number(data?.showProductName) === 1 ? (
                                    <>
                                        <RangeField data={data} onChange={onChange} field="productNameSize" label="商品名称大小" min={12} max={16} />
                                        <RadioRowField data={data} onChange={onChange} field="productNameWeight" label="商品名称粗细" options={WEIGHT_OPTIONS} />
                                    </>
                                ) : null}
                                <RadioRowField data={data} onChange={onChange} field="showSellingPoints" label="商品卖点" options={SHOW_OPTIONS} />
                            </>
                        ) : null}
                    </SettingGroup>
                    <SettingGroup title="商品价格设置">
                        <RadioRowField data={data} onChange={onChange} field="showProductPrice" label="商品价格" options={SHOW_OPTIONS} />
                        {Number(data?.showProductPrice) === 1 ? (
                            <RadioRowField data={data} onChange={onChange} field="priceWeight" label="商品价格粗细" options={WEIGHT_OPTIONS} />
                        ) : null}
                    </SettingGroup>
                </>
                <>
                    <SettingGroup title="颜色设置">
                        <ColorField {...mcProps} field="titleColor" label="模块大标题颜色" resetValue="" />
                        <ColorField {...mcProps} field="subTitleColor" label="模块小标题颜色" resetValue="" />
                        <ColorField {...mcProps} field="countdownColor" label="倒计时颜色" resetValue="" />
                        <ColorField {...mcProps} field="countdownTitleColor" label="倒计时文案颜色" resetValue="" />
                        {mt.topRightType === "button" ? (
                            <>
                                <SettingRow label="按钮渐变颜色">
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                        <AlphaColorInput value={mc.buttonGradientColorA ?? ""} onChange={(v: string) => mcProps.onChange({ buttonGradientColorA: v })} />
                                        <span style={{ color: "#999" }}>-</span>
                                        <AlphaColorInput value={mc.buttonGradientColorB ?? ""} onChange={(v: string) => mcProps.onChange({ buttonGradientColorB: v })} />
                                    </span>
                                </SettingRow>
                                <div style={{ padding: "0 16px 10px", fontSize: 12, lineHeight: "18px", color: "#999" }}>提示：留空即跟随「模块颜色风格」自动变色</div>
                                <ColorField {...mcProps} field="buttonTextColor" label="按钮文字颜色" resetValue="#ffffff" />
                            </>
                        ) : null}
                    </SettingGroup>
                    <DecDivider />
                    <ColorField {...mcProps} field="productNameColor" label="商品名称颜色" resetValue="" />
                    <ColorField {...mcProps} field="sellingPointsColor" label="商品卖点颜色" resetValue="" />
                    <ExtensionStyleSettings data={data} onChange={onChange} type="specialOffer" />
                </>
            </SettingsTabs>
        </div>
    );
}
