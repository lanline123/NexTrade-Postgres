import { useRef } from "react";
import { useI18n } from "../../../../../i18n";
import "./Settings.css";
import { TextArea } from "@douyinfe/semi-ui";
import AlphaColorInput from "../../../../../components/AlphaColorInput";
import {
    SettingGroup,
    SettingRow,
    RadioRowField,
    BuyBtnStyleRowField,
    RangeField,
    ColorField,
    TextField,
    PicSelectField,
    PicLinkField,
    SwitchField
} from "../../../shared/settingWidgets";
import { SettingsTabs, ModuleStyleSettingsField } from "../../../shared/styleEdits";
import CollectionEditor from "../../../shared/CollectionEditor";
import ProductsSourceField from "../../../shared/ProductsSourceField";
import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { cloneDeep, defaultBuyButtonStyle } from "../../../contract/sharedDefaults";
import { resolveObjBuyButton } from "../../../../../components/buyStyleObj";
import { usePcGlobalBuyStyle } from "../../../../decoratePc/previews/shared/PcBuyButton";
import BuyBtnFollowRow from "../../../shared/BuyBtnFollowRow";

type NestedProps = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };
function nested(data: Record<string, any>, onChange: (patch: Record<string, any>) => void, key: string): NestedProps {
    const sub = (data?.[key] ?? {}) as Record<string, any>;
    return { data: sub, onChange: (patch: Record<string, any>) => onChange({ [key]: { ...sub, ...patch } }) };
}

/** 新组模板：titleLink 与模块 defaults 同为扁平 { link, title } 契约（PicLinkField 空契约同形） */
const EMPTY_GROUP = {
    title: "",
    subTitle: "",
    label: "",
    backgroundColor: "",
    productList: [],
    productSelectType: 1,
    titleLink: { link: "", title: "" }
};

function BuyBtnSettingsField({ data, onChange }: NestedProps) {
    const bb = nested(data, onChange, "buyBtnStyle");
    const sub = bb.data;
    // 跟随全局：开启时下方字段显示全局当前值（effSub）并置灰只读；写回仍走
    // bb.onChange 合并进模块原对象，全局值绝不写进模块数据。
    const global = usePcGlobalBuyStyle();
    const following = Number(sub.followGlobal) === 1;
    const effSub = following ? resolveObjBuyButton(sub, global) : sub;
    const bbEff = { data: effSub, onChange: bb.onChange };
    return (
        <SettingGroup title="购买按钮">
            <SwitchField {...bb} field="showBtn" label="显示按钮" />
            {Number(sub.showBtn) === 1 ? (
                <>
                    <BuyBtnFollowRow data={sub} onChange={bb.onChange} />
                    <RadioRowField
                        {...bb}
                        field="wrap"
                        label="按钮换行"
                        options={[
                            { value: 0, label: "不换行" },
                            { value: 1, label: "换行" }
                        ]}
                    />
                    {Number(sub.wrap) === 1 ? (
                        <RadioRowField
                            {...bb}
                            field="wrapAlign"
                            label="换行对齐"
                            options={[
                                { value: 1, label: "居左" },
                                { value: 2, label: "居中" },
                                { value: 3, label: "居右" }
                            ]}
                        />
                    ) : null}
                    <div ref={node => { if (node) node.inert = following; }} className="gs-appearance">
                        <BuyBtnStyleRowField {...bbEff} field="btnType" label="图标样式" visualSet="h5BtnType" customIcon={effSub.iconImage} />
                        {Number(effSub.btnType) === 5 ? <PicSelectField {...bbEff} field="iconImage" label="自定义图标" /> : null}
                        <RangeField {...bbEff} field="iconSize" label="图标尺寸" min={12} max={40} suffix="px" />
                        <TextField {...bbEff} field="text" label="文字内容" placeholder="请输入按钮文字内容" />
                        <RangeField {...bbEff} field="textSize" label="文字字号" min={10} max={24} suffix="px" />
                        <ColorField {...bbEff} field="textColor" label="文字颜色" resetValue={defaultBuyButtonStyle.textColor} />
                        <ColorField {...bbEff} field="iconColor" label="图标颜色" resetValue={defaultBuyButtonStyle.iconColor} />
                        <RadioRowField
                            {...bbEff}
                            field="gradientType"
                            label="渐变方向"
                            options={[
                                { value: "upDown", label: "上下" },
                                { value: "leftRight", label: "左右" },
                                { value: "diagonal", label: "斜向" },
                                { value: "purity", label: "纯色" }
                            ]}
                        />
                        <SettingRow label="背景颜色">
                            <div className="dec-color-group">
                                <div className="dec-color-button">
                                    <button type="button"
                                        className="dec-color-reset"
                                        onClick={() => bb.onChange({ gradientColorA: defaultBuyButtonStyle.gradientColorA, gradientColorB: defaultBuyButtonStyle.gradientColorB })}
                                    >
                                        重置
                                    </button>
                                    <span className="dec-color-trigger">
                                        <AlphaColorInput value={String(effSub.gradientColorA ?? "")} onChange={(v) => bb.onChange({ gradientColorA: v })} />
                                    </span>
                                    <span style={{ margin: "0 6px", color: "#969799" }}>-</span>
                                    <span className="dec-color-trigger">
                                        <AlphaColorInput value={String(effSub.gradientColorB ?? "")} onChange={(v) => bb.onChange({ gradientColorB: v })} />
                                    </span>
                                </div>
                            </div>
                        </SettingRow>
                        <RangeField {...bbEff} field="radius" label="按钮圆角" max={20} suffix="px" />
                        <RangeField {...bbEff} field="paddingTopBottom" label="按钮高度" max={10} suffix="px" />
                        {effSub.text !== "" && effSub.text !== undefined ? <RangeField {...bbEff} field="paddingLeftRight" label="按钮宽度" max={10} suffix="px" /> : null}
                    </div>
                </>
            ) : null}
        </SettingGroup>
    );
}

function sourceType(item: Record<string, any>) {
    return [2, 3, 4, 5].includes(Number(item.productSelectType)) ? Number(item.productSelectType) : 1;
}

function WidthPresets({ data, onChange }: NestedProps) {
    return (
        <ChoiceGroup label="分组宽度" tiles value={data.groupWidth}
            options={[70, 85, 100].map(value => ({ value, label: value + "%" }))}
            onChange={groupWidth => onChange({ groupWidth })}
            render={({ value }) => {
                const width = value * 0.6;
                return (
                    <svg className="gs-width" aria-hidden="true" viewBox="0 0 60 32" fill="currentColor">
                        <rect width={width} height="32" rx="4" opacity=".18" />
                        <rect x="4" y="4" width={width / 2} height="3" rx="1.5" />
                        {[10, 21].map(y => <g key={y}>
                            <rect x="4" y={y} width="8" height="8" rx="2" opacity=".8" />
                            <rect x="15" y={y + 1} width={width - 20} height="2" rx="1" opacity=".65" />
                            <rect x="15" y={y + 5} width="10" height="2" rx="1" opacity=".45" />
                        </g>)}
                        <rect x={width + 3} width={width} height="32" rx="4" opacity=".28" />
                    </svg>
                );
            }}
        />
    );
}

export default function GroupSlidingSettings({ data, onChange }: NestedProps) {
    const { t } = useI18n();
    const selection = useRef(0);
    const groups: Record<string, any>[] = Array.isArray(data.groupList) ? data.groupList : [];
    const update = (groupList: typeof groups) => onChange({ groupList });
    const mc = nested(data, onChange, "moduleColor");
    return (
        <div className="h5-editor-settings-body gs-settings">
            <SettingsTabs tabs={["分组", "展示", "样式"]}>
                <CollectionEditor
                    groups={groups}
                    selection={selection}
                    onChange={update}
                    onAdd={() => update([...groups, cloneDeep(EMPTY_GROUP)])}
                    summary={item => {
                        const type = sourceType(item);
                        return <>
                            <i aria-hidden="true" style={{ backgroundColor: item.backgroundColor || "transparent" }} />
                            {type === 1 ? t("{count} 件", { count: item.productList?.length ?? 0 }) : t(({ 2: "按分类", 3: "按标签", 4: "全部商品", 5: "按分组" } as Record<number, string>)[type])}
                        </>;
                    }}
                >
                    {(item, index) => {
                        const itemProps = {
                            data: item,
                            onChange: (patch: Record<string, any>) =>
                                update(groups.map((g, i) => i === index ? { ...g, ...patch } : g))
                        };
                        const selectType = sourceType(item);
                        const source = {
                            ...item,
                            productSelectType: selectType,
                            productNumber: Number(item.productNumber) > 0 ? Number(item.productNumber) : item.productList?.length || 5
                        };
                        const updateSource = (patch: Record<string, any>) => {
                            const next = { ...patch };
                            if (patch.productSelectType > 1) next.productNumber = source.productNumber;
                            if (patch.productSelectType === 3 && !item.productTag) next.productTag = "best";
                            if (Array.isArray(patch.productCategoryId)) {
                                next.productCategoryId = patch.productCategoryId.slice(-1)[0] || 0;
                                next.productCategoryName = undefined;
                            }
                            itemProps.onChange(next);
                        };
                        return (
                            <>
                                <TextField {...itemProps} field="title" label="主标题" placeholder="请输入标题内容" />
                                <TextField {...itemProps} field="subTitle" label="副标题" placeholder="请输入标题内容" />
                                <SettingRow label="标题链接">
                                    <PicLinkField value={item.titleLink ?? null} onChange={(v) => itemProps.onChange({ titleLink: v })} />
                                </SettingRow>
                                <ColorField {...itemProps} field="backgroundColor" label="背景颜色" resetValue="" />
                                <div className="gs-source">
                                    <h4>{t("商品来源")}</h4>
                                    <ProductsSourceField snapshotGroup data={source} onChange={updateSource} />
                                </div>
                                <SettingRow label="商品标签" block>
                                    <TextArea
                                        value={item.label ?? ""}
                                        rows={3}
                                        aria-label={t("商品标签")}
                                        placeholder={t("输入商品标签，每行一个")}
                                        style={{ width: "100%" }}
                                        onChange={(v: string) => itemProps.onChange({ label: v })}
                                    />
                                    <div className="gs-note">{t("每行对应一件商品，留空行可跳过。")}</div>
                                </SettingRow>
                            </>
                        );
                    }}
                </CollectionEditor>
                <>
                    <SettingGroup title="滑动布局">
                        <WidthPresets data={data} onChange={onChange} />
                        <RangeField data={data} onChange={onChange} field="groupWidth" suffix="%" label="分组宽度" min={60} max={100} />
                        <RangeField data={data} onChange={onChange} field="groupRadius" label="分组圆角" max={40} suffix="px" />
                        <RangeField data={data} onChange={onChange} field="productPicRatio" suffix="%" label="图片占比" min={20} max={50} />
                        <RangeField data={data} onChange={onChange} field="productPicRadius" label="图片圆角" max={20} suffix="px" />
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="productPicRightRadius"
                            label="图片右侧"
                            options={[
                                { value: 1, label: "圆角" },
                                { value: 0, label: "直角" }
                            ]}
                        />
                    </SettingGroup>
                    <SettingGroup title="商品信息">
                        <SwitchField data={data} onChange={onChange} field="showRanking" label="排名标签" />
                        <SwitchField data={data} onChange={onChange} field="showProductLabel" label="商品标签" />
                        <SwitchField data={data} onChange={onChange} field="showProductName" label="商品标题" />
                        {Number(data?.showProductName) === 1 ? (
                            <>
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="productNameRow"
                                    label="标题行数"
                                    options={[
                                        { value: 1, label: "一行" },
                                        { value: 2, label: "两行" }
                                    ]}
                                />
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="productNameWeight"
                                    label="标题粗细"
                                    options={[
                                        { value: 400, label: "常规体" },
                                        { value: 700, label: "加粗体" }
                                    ]}
                                />
                                <RangeField data={data} onChange={onChange} field="productNameSize" label="标题大小" min={12} max={16} suffix="px" />
                            </>
                        ) : null}
                    </SettingGroup>
                    <SettingGroup title="价格显示">
                        <SwitchField data={data} onChange={onChange} field="showProductPrice" label="商品价格" />
                        {Number(data?.showProductPrice) === 1 ? (
                            <>
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="productPrice_weight"
                                    label="价格粗细"
                                    options={[
                                        { value: 400, label: "常规体" },
                                        { value: 700, label: "加粗体" }
                                    ]}
                                />
                                <RadioRowField
                                    data={data}
                                    onChange={onChange}
                                    field="productPrice_size"
                                    label="价格字号"
                                    options={[
                                        { value: 12, label: "12 px" },
                                        { value: 14, label: "14 px" },
                                        { value: 16, label: "16 px" },
                                        { value: 18, label: "18 px" }
                                    ]}
                                />
                                <RangeField data={data} onChange={onChange} field="productPriceMarginTop" label="价格上距" min={5} max={30} suffix="px" />
                            </>
                        ) : null}
                        <SwitchField data={data} onChange={onChange} field="crossedOutPrice" label="商品划线价" />
                    </SettingGroup>
                    <BuyBtnSettingsField data={data} onChange={onChange} />
                </>
                <>
                    <SettingGroup title="分组标题">
                        <RangeField {...mc} field="titleSize" label="主标题大小" min={12} max={24} suffix="px" />
                        <RangeField {...mc} field="subTitleSize" label="副标题大小" min={12} max={16} suffix="px" />
                        <ColorField {...mc} field="titleColor" label="主标题颜色" resetValue="" />
                        <ColorField {...mc} field="subTitleColor" label="副标题颜色" resetValue="" />
                        <PicSelectField {...mc} field="titlePic" label="标题图标（高 40px）" />
                    </SettingGroup>
                    <SettingGroup title="商品配色">
                        <ColorField {...mc} field="productBackgroundColor" label="商品背景" resetValue="" />
                        <ColorField {...mc} field="productNameColor" label="商品标题" resetValue="" />
                        <ColorField {...mc} field="labelBackgroundColor" label="标签背景" resetValue="" />
                        <ColorField {...mc} field="labelTextColor" label="标签文字" resetValue="" />
                        <ColorField {...mc} field="productPriceColor" label="商品价格" resetValue="" />
                        <ColorField {...mc} field="crossedOutPriceColor" label="划线价" resetValue="" />
                    </SettingGroup>
                    <ModuleStyleSettingsField data={data} onChange={onChange} type="categoryRec" />
                </>
            </SettingsTabs>
        </div>
    );
}
