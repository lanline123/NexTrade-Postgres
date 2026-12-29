import CouponListEditor from "../../../shared/CouponListEditor";
import { FrameSettingsField } from "../../../shared/InspectorFields";
/**
 * 新人二重礼 设置（对齐 view/admin mobilePro/newcomerCombo/Settings.vue）
 *
 * 页签：基础设置（头部装饰 / 1 重礼·商品设置 / 2 重礼·优惠券设置）/ 扩展设置
 * （商品配色 / 优惠券配色 / 整体修饰 / 容器设置；原版无 ModuleStyle/ContentStyle 页签）。
 * 查看更多链接 SelectLink 以文本输入承接，写回 section*MoreLink 同一结构（{link,title}）。
 * 优惠券对齐原版数据模型：条目只存 { couponId, btnText }，券面 info 不落库，
 * 由 useCouponInfoMap 按 couponId 从接口拉取（Settings 列表名、Preview 券面同源）；
 * 「添加优惠券」打开多选弹窗（语义同原版 MultiCouponSelectList：返回最终选中的完整列表，
 * 取消勾选即移除，已存在券保留原 btnText、新券默认「立即领取」）；列表可拖拽排序、确认删除，
 * 条目无字段编辑入口（同原版）。存量旧数据（couponId=0 + 内嵌 info）列表名以其内嵌 info 兜底展示，
 * 经弹窗重新确认后即按原版模型改写为 { couponId, btnText }。
 * 商品卖点与商品的对应对齐原版 Edit.vue 两个 watch：productIds 增删/重排时按商品 ID
 * 重映射 productBriefList（只按下标记忆位置会在改选/重排后张冠李戴并随保存落库）；
 * productSelectType / productNumber 变化时把 briefList 长度对齐 productCount。
 */
import { useEffect, useRef } from "react";
import { Input } from "@douyinfe/semi-ui";
import {
    SettingGroup,
    SettingRow,
    RadioRowField,
    RadioField,
    BuyBtnStyleField,
    RangeField,
    ColorField,
    PicSelectField,
    PicLinkField,
    DecDivider
} from "../../../shared/settingWidgets";
import { SettingsTabs } from "../../../shared/styleEdits";

import { newcomerComboDefaults as defaults } from "./index";
import ProductsSourceField from "../../../shared/ProductsSourceField";
import BuyBtnFlatFollowRow from "../../../shared/BuyBtnFlatFollowRow";
import { sanitizeObjStyle } from "../../../../../components/buyStyleObj";
import { usePcGlobalBuyStyle } from "../../../../decoratePc/previews/shared/PcBuyButton";
import { ColorPairField } from "../../../../../components/ColorField";
import { useI18n } from "../../../../../i18n";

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


function GradientPairField({ data, onChange, startField, endField, label }: Props & { startField: string; endField: string; label: string }) {
    return (
        <SettingRow label={label}>
            <ColorPairField
                value={String(data?.[startField] ?? "")}
                secondValue={String(data?.[endField] ?? "")}
                onChange={(v) => onChange({ [startField]: v })}
                onSecondChange={(v) => onChange({ [endField]: v })}
                onReset={() => onChange({ [startField]: (defaults as any)[startField] ?? "", [endField]: (defaults as any)[endField] ?? "" })}
            />
        </SettingRow>
    );
}

function BlockTextField({ data, onChange, field, label, placeholder, maxLength }: Props & { field: string; label: string; placeholder?: string; maxLength?: number }) {
    const { t } = useI18n();
    return (
        <SettingRow label={label} block>
            <Input
                value={data?.[field] ?? ""}
                placeholder={placeholder ? t(placeholder) : undefined}
                maxLength={maxLength}
                showClear
                style={{ width: "100%" }}
                onChange={(v: string) => onChange({ [field]: v })}
            />
        </SettingRow>
    );
}

function LinkTextField({ data, onChange, field, label }: Props & { field: string; label: string }) {
    // 字段为 { link, title } 对象（个别存量 link 再嵌一层，读取时拍平）：走共享 PicLinkField 选择，
    // 写回时保留对象其余键、link/title 更新为选择结果（嵌套存量在首次编辑时拍平为标准形状，渲染端两种形状都读）
    const linkObj = data?.[field] ?? {};
    const url = typeof linkObj.link === "string" ? linkObj.link : linkObj.link?.link ?? "";
    return (
        <SettingRow label={label} block>
            <PicLinkField
                value={{ link: url, title: typeof linkObj.title === "string" ? linkObj.title : "" }}
                onChange={(v) =>
                    onChange({
                        [field]:
                            linkObj && typeof linkObj === "object"
                                ? { ...linkObj, link: v.link, title: v.title || linkObj.title || "" }
                                : { link: v.link, title: v.title || "" }
                    })
                }
            />
        </SettingRow>
    );
}

export default function NewcomerComboSettings({ data, onChange, moduleIndex }: Props) {
    const products = data?.products ?? {};
    const productCount =
        Number(products.productSelectType) === 1 ? (Array.isArray(products.productIds) ? products.productIds.length : 0) : Number(products.productNumber) || 0;
    const isDynamic = Number(products.productSelectType) === 2 || Number(products.productSelectType) === 3;
    const briefList: string[] = Array.isArray(data?.productBriefList) ? data.productBriefList : [];
    const setBrief = (index: number, v: string) => {
        const next = [...briefList];
        while (next.length <= index) next.push("");
        next[index] = v;
        onChange({ productBriefList: next });
    };

    // ===== 卖点随商品重映射（对齐原版 Edit.vue 两个 watch）=====
    // watch 1（immediate）：类型=1 时 productIds 增删/重排 → 按「旧 ID → 卖点」重排
    // productBriefList（仍在选的保留、新选补 ""、移除的丢弃）；首次打开该模块仅登记
    // 快照不重映射（存量 briefList 与 productIds 假定已按位对齐）；切走类型 1 清空快照。
    // watch 2：productSelectType / productNumber 变化 → briefList 长度对齐 productCount。
    // 写回均带 diff 守卫；按 moduleIndex 区分模块实例（同 wave2-data 写回口径）。
    const dataRef = useRef(data);
    dataRef.current = data;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const briefSyncRef = useRef<{ key: string; prevIds: number[]; prevTypeNum: string } | null>(null);
    useEffect(() => {
        const key = moduleIndex !== undefined && moduleIndex !== null ? `idx:${moduleIndex}` : "single";
        const d = dataRef.current ?? {};
        const p = d.products ?? {};
        const selectType = Number(p.productSelectType);
        const ids: number[] = Array.isArray(p.productIds) ? p.productIds.map((x: any) => Number(x)) : [];
        const typeNum = `${selectType}|${Number(p.productNumber) || 0}`;
        const st = briefSyncRef.current;
        if (!st || st.key !== key) {
            briefSyncRef.current = { key, prevIds: selectType === 1 ? [...ids] : [], prevTypeNum: typeNum };
            return;
        }
        let briefs: string[] = Array.isArray(d.productBriefList) ? d.productBriefList : [];
        if (selectType !== 1) {
            st.prevIds = [];
        } else if (st.prevIds.length === 0 && ids.length > 0) {
            st.prevIds = [...ids];
        } else if (JSON.stringify(st.prevIds) !== JSON.stringify(ids)) {
            const prevIdx = new Map<number, number>();
            st.prevIds.forEach((id, i) => prevIdx.set(id, i));
            const next = ids.map((id) => {
                const oi = prevIdx.get(id);
                return oi !== undefined ? briefs[oi] || "" : "";
            });
            st.prevIds = [...ids];
            if (JSON.stringify(next) !== JSON.stringify(briefs)) {
                onChangeRef.current({ productBriefList: next });
                briefs = next;
            }
        }
        if (st.prevTypeNum !== typeNum) {
            st.prevTypeNum = typeNum;
            const count = selectType === 1 ? ids.length : Number(p.productNumber) || 0;
            if (briefs.length !== count) {
                const next = [...briefs];
                while (next.length < count) next.push("");
                next.length = count;
                onChangeRef.current({ productBriefList: next });
            }
        }
    });

    const frame = data?.frame ?? {};
    const frameProps: Props = { data: frame, onChange: (patch: Patch) => onChange({ frame: { ...frame, ...patch } }) };

    const productColorRows: Array<{ field: string; label: string }> = [
        { field: "productTitleColor", label: "商品标题色" },
        { field: "productBriefColor", label: "描述文字色" },
        { field: "productPriceColor", label: "商品价格色" },
        { field: "productMarketPriceColor", label: "商品原价色" },
        { field: "productBriefTextColor", label: "卖点文字色" },
        { field: "buyBtnTextColor", label: "按钮文字色" }
    ];
    // 扁平色族跟随（三期）：开启跟随后按钮渐变/文字色显示全局当前
    // 值并置灰只读（显示值取全局 objStyle 的 A/B 与 textColor；
    // 写回仍走原 onChange 锚定模块对象、从不落全局值）。
    const globalBuyStyle = usePcGlobalBuyStyle();
    const btnFollowing = Number(data?.buyBtnFollowGlobal) === 1;
    const globalObjStyle = sanitizeObjStyle(globalBuyStyle?.objStyle);
    const btnColorData = btnFollowing
        ? {
              ...data,
              buyBtnGradientStart: globalObjStyle.gradientColorA,
              buyBtnGradientEnd: globalObjStyle.gradientColorB,
              buyBtnTextColor: globalObjStyle.textColor
          }
        : data;
    const btnGreyed = btnFollowing ? { opacity: 0.55, pointerEvents: "none" as const } : undefined;
    const couponColorRows: Array<{ field: string; label: string }> = [
        { field: "couponAmountColor", label: "金额文字色" },
        { field: "couponConditionColor", label: "条件文字色" },
        { field: "couponBtnTextColor", label: "按钮文字色" }
    ];
    const decorationColorRows: Array<{ field: string; label: string }> = [
        { field: "contentBgColor", label: "商品信息背景色" },
        { field: "decorationBgColor", label: "修饰背景色" }
    ];

    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["商品", "优惠券", "样式", "边距"]}>
                <>
                    <SettingGroup title="头部装饰">
                        <RadioRowField data={data} onChange={onChange} field="showHeader" label="显示头部" options={SHOW_OPTIONS} />
                        {Number(data?.showHeader) === 1 ? (
                            <>
                                <BlockTextField data={data} onChange={onChange} field="headerTitle" label="主标题" placeholder="如：新人专享二重礼" maxLength={20} />
                                <BlockTextField data={data} onChange={onChange} field="headerSubTitle" label="副标题" placeholder="如：限量供应 先到先得" maxLength={20} />
                            </>
                        ) : null}
                    </SettingGroup>
                    <DecDivider />
                    <SettingGroup title="1 重礼·商品设置">
                        <RadioRowField data={data} onChange={onChange} field="showSection1" label="显示本区块" options={SHOW_OPTIONS} />
                        {Number(data?.showSection1) === 1 ? (
                            <>
                                <BlockTextField data={data} onChange={onChange} field="section1Badge" label="徽章文字" placeholder="如：1重礼" maxLength={6} />
                                <BlockTextField data={data} onChange={onChange} field="section1Title" label="副标题" placeholder="如：新人尝鲜价" maxLength={12} />
                                <LinkTextField data={data} onChange={onChange} field="section1MoreLink" label="查看更多链接" />
                                <ProductsSourceField data={data} onChange={onChange} />
                                <SettingRow label="商品图片比例" block>
                                    <RadioField
                                        data={data}
                                        onChange={onChange}
                                        field="productPicRatio"
                                        options={[
                                            { value: "default", label: "默认" },
                                            { value: "1:1", label: "1:1" },
                                            { value: "3:4", label: "3:4" },
                                            { value: "3:2", label: "3:2" }
                                        ]}
                                    />
                                </SettingRow>
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="productPicFillType"
                                    label="图片模式"
                                    options={[
                                        { value: "cover", label: "填充" },
                                        { value: "contain", label: "周边留白" }
                                    ]}
                                />
                                <RangeField data={data} onChange={onChange} field="productImgRadius" label="商品图片圆角" max={30} />
                                <RangeField data={data} onChange={onChange} field="productPercent" label="商品百分比" min={20} max={50} />
                                <RadioRowField data={data} onChange={onChange} field="showProductName" label="显示商品名称" options={SHOW_OPTIONS} />
                                <RangeField data={data} onChange={onChange} field="productItemGap" label="商品外边距" max={20} />
                                <RangeField data={data} onChange={onChange} field="productItemPadding" label="商品内边距" max={20} />
                                <RadioRowField data={data} onChange={onChange} field="showMarketPrice" label="显示划线价" options={SHOW_OPTIONS} />
                                <SettingRow label="购买按钮样式" block>
                                    <BuyBtnStyleField data={data} onChange={onChange} field="buyBtnStyle" />
                                </SettingRow>
                            </>
                        ) : null}
                    </SettingGroup>
                    {Number(data?.showSection1) === 1 ? (
                        <SettingGroup title="商品卖点">
                            {productCount === 0 ? (
                                <div style={{ color: "#999", fontSize: 12, padding: "0 16px 10px", lineHeight: 1.6 }}>
                                    请先在上方「选择商品」中添加商品后再来配置卖点文字
                                </div>
                            ) : (
                                <div style={{ padding: "0 10px 10px" }}>
                                    {Array.from({ length: productCount }).map((_, index) => (
                                        <div key={index} style={{ backgroundColor: "#fff", borderRadius: 4, boxShadow: "0 0 4px 0 rgba(10, 42, 97, 0.15)", padding: "8px 10px 10px", marginTop: 10 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                                                第 {index + 1} 个商品
                                                {isDynamic ? (
                                                    <span style={{ fontSize: 11, fontWeight: 400, color: "#999", padding: "1px 6px", backgroundColor: "#f5f7fa", borderRadius: 2 }}>动态拉取</span>
                                                ) : null}
                                            </div>
                                            <Input value={briefList[index] ?? ""} placeholder="如：新品 / 折扣" maxLength={6} showClear onChange={(v: string) => setBrief(index, v)} />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </SettingGroup>
                    ) : null}
                    </>
                    <>
                    <SettingGroup title="2 重礼·优惠券设置">
                        <RadioRowField data={data} onChange={onChange} field="showSection2" label="显示本区块" options={SHOW_OPTIONS} />
                        {Number(data?.showSection2) === 1 ? (
                            <>
                                <BlockTextField data={data} onChange={onChange} field="section2Badge" label="徽章文字" placeholder="如：2重礼" maxLength={6} />
                                <BlockTextField data={data} onChange={onChange} field="section2Title" label="副标题" placeholder="如：新人专享礼包" maxLength={12} />
                                <LinkTextField data={data} onChange={onChange} field="section2MoreLink" label="查看更多链接" />
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="couponPerRow"
                                    label="优惠券布局"
                                    options={[
                                        { value: 1, label: "一行一个" },
                                        { value: 2, label: "一行两个" },
                                        { value: 3, label: "一行三个" },
                                        { value: 4, label: "一行四个" }
                                    ]}
                                />
                            </>
                        ) : null}
                    </SettingGroup>
                    {Number(data?.showSection2) === 1 ? (
                        <CouponListEditor data={data} onChange={onChange} />
                    ) : null}
                </>
                <>
                    <SettingGroup title="商品配色">
                        {productColorRows.map((row) =>
                            row.field === "buyBtnTextColor" ? (
                                <div key={row.field} style={btnGreyed}>
                                    <ColorField data={btnColorData} onChange={onChange} field={row.field} label={row.label} resetValue={(defaults as any)[row.field] ?? ""} />
                                </div>
                            ) : (
                                <ColorField key={row.field} data={data} onChange={onChange} field={row.field} label={row.label} resetValue={(defaults as any)[row.field] ?? ""} />
                            )
                        )}
                        <GradientPairField data={data} onChange={onChange} startField="productBriefGradientStart" endField="productBriefGradientEnd" label="卖点背景渐变" />
                        <BuyBtnFlatFollowRow data={data} onChange={onChange} />
                        <div style={btnGreyed}>
                            <GradientPairField data={btnColorData} onChange={onChange} startField="buyBtnGradientStart" endField="buyBtnGradientEnd" label="按钮背景渐变" />
                        </div>
                    </SettingGroup>
                    <DecDivider />
                    <SettingGroup title="优惠券配色">
                        <GradientPairField data={data} onChange={onChange} startField="couponBgGradientStart" endField="couponBgGradientEnd" label="优惠券背景渐变" />
                        {couponColorRows.map((row) => (
                            <ColorField key={row.field} data={data} onChange={onChange} field={row.field} label={row.label} resetValue={(defaults as any)[row.field] ?? ""} />
                        ))}
                    </SettingGroup>
                    <DecDivider />
                    <SettingGroup title="整体修饰">
                        {decorationColorRows.map((row) => (
                            <ColorField key={row.field} data={data} onChange={onChange} field={row.field} label={row.label} resetValue={(defaults as any)[row.field] ?? ""} />
                        ))}
                    </SettingGroup>
                    </>
                    <>
                    <SettingGroup title="容器设置">
                        <GradientPairField data={data} onChange={onChange} startField="boxGradientStart" endField="boxGradientEnd" label="外层背景渐变" />
                        <PicSelectField data={data} onChange={onChange} field="containerBgImage" label="容器背景图" />
                    </SettingGroup>
                    <FrameSettingsField {...frameProps} field="" hidePadding hideBg />
                </>
            </SettingsTabs>
        </div>
    );
}
