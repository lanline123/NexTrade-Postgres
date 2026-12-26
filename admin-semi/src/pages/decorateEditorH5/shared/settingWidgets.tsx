import { Section } from "../../../components/decorate/Section";
import { ChevronDown } from "lucide-react";
// H5 设置面板共用字段。所有控件只上报字段级补丁。
import { ChoiceGroup, type Choice as RadioOption } from "./ChoiceGroup";
import { useState} from "react";
import { Input, Select, Switch, Toast} from "@douyinfe/semi-ui";
import { IconPlus} from "@douyinfe/semi-icons";
import AlphaColorInput from "../../../components/AlphaColorInput";
import ImageUploader from "../../../components/ImageUploader";
import GalleryPickerModal from "../../../components/GalleryPickerModal";
import { AdPictureList } from "./AdPictureList";
import { Pixels } from "./InspectorFields";
import BuyBtnStylePicker, { H5_BUY_BTN_STYLE_OPTIONS, H5_BUY_BTN_TYPE_OPTIONS, type BuyBtnStyleOption } from "../../../components/BuyBtnStylePicker";
import { type PickedImage} from "../../../components/ProductImagePicker";
import FloorIcon from "../../../components/FloorIcon";
import { LinkField, type LinkValue} from "../../../components/LinkPicker";
import { imageFormat, pickPic} from "./format";
import AddItemButton from "./AddItemButton";
import { defaultTitle, defaultFrame} from "../contract/sharedDefaults";

import { useI18n} from '../../../i18n';
type Patch = Record<string, any>;
interface FieldProps {
data: Record<string, any>;
onChange: (patch: Patch) => void;
}

// ---------------- 布局 ----------------

// 兼容旧调用方的 variant 属性，所有 H5 分区使用同一套卡片。
export type SettingGroupVariant = "box" | "spread" | "section";

export function SettingGroup({ title, children }: {
    title?: string; children: React.ReactNode; variant?: SettingGroupVariant;
}) {
    const { t } = useI18n();
    const [open, setOpen] = useState(true);
    if (!title) return <section className="ad-section">{children}</section>;
    return (
        <Section title={title} action={
            <button type="button" className="h5-section-toggle" aria-expanded={open}
                aria-label={t(open ? "收起" : "展开") + t(title)} onClick={() => setOpen(!open)}>
                <ChevronDown size={16} />
            </button>
        }>
            {children}
        </Section>
    );
}

/** 平面分组标题（原版.dec-spread-title） */
export function DecSpreadTitle({ title}: { title: string}) {
const { t} = useI18n();
return (
<div className="dec-spread-title">
<div className="title">{t(title)}</div>
</div>
);
}

/** 分隔线（原版.dec-divider-line） */
export function DecDivider() {
return <div className="dec-divider-line" />;
}

/** 字段行（原版.dec-edit-group）：左标签 + 右控件区 */
export function SettingRow({ label, children, block = false}: { label: string; children: React.ReactNode; block?: boolean}) {
const { t} = useI18n();
return (
<div className={`dec-edit-group${block? " dec-edit-group-block": ""}`}>
<div className="dec-edit-group-title">
<div className="label">{label? t(label): ""}</div>
</div>
<div className="dec-edit-group-con">{children}</div>
</div>
);
}


export function SegmentedRadio(props: {
    label?: string; value: unknown; options: RadioOption[]; onChange: (value: number | string) => void;
}) {
    return <ChoiceGroup {...props} />;
}

/** 单选（无标签行，整行单选组） */
export function RadioField({ data, onChange, field, options}: FieldProps & { field: string; options: RadioOption[]}) {
return (
<div className="dec-edit-group">
<div className="dec-edit-group-con">
<SegmentedRadio value={data?.[field]} options={options} onChange={(v) => onChange({ [field]: v})} />
</div>
</div>
);
}

/** 带标题的单选 */
export function RadioRowField({ data, onChange, field, label, options}: FieldProps & { field: string; label: string; options: RadioOption[]}) {
return (
<SettingRow label={label} block={options.length >= 4 || (options.length === 3 && options.some(o => o.label.length > 4))}>
<SegmentedRadio label={label} value={data?.[field]} options={options} onChange={(v) => onChange({ [field]: v})} />
</SettingRow>
);
}

// ---------------- 购买按钮样式（可视化点选，2026-11-21 用户口径） ----------------

/**
 * 购买按钮样式字段族：与 RadioField/RadioRowField 同接口（data/onChange/field），
 * 控件本体为共享 BuyBtnStylePicker（直接显示按钮图标点选，形态对齐全局
 * 「购买按钮样式设置」页）。只换形态：回写仍是 { [field]: 选项原始数值 }，
 * 字段值/默认值/数据形状逐字不变。
 * - 缺省 options = 数字型 buyBtnStyle 0–8（H5_BUY_BTN_STYLE_OPTIONS，unified 视觉集）；
 * - 对象型 buyBtnStyle 的 btnType 子字段传 visualSet="h5BtnType"（选项自动换
 *   H5_BUY_BTN_TYPE_OPTIONS 1–5），并把该对象的 iconImage 传 customIcon 供
 *   「自定义图片」项预览。
 */
interface BuyBtnStyleFieldProps {
    visualSet?: "unified" | "h5BtnType";
    options?: BuyBtnStyleOption[];
    customIcon?: unknown;
}

function buyBtnOptionsFor(props: BuyBtnStyleFieldProps): BuyBtnStyleOption[] {
    if (props.options) return props.options;
    return props.visualSet === "h5BtnType" ? H5_BUY_BTN_TYPE_OPTIONS : H5_BUY_BTN_STYLE_OPTIONS;
}

/** 购买按钮样式（裸控件，供 SettingRow block 等容器内嵌，与 SegmentedRadio 同位） */
export function BuyBtnStyleRadio({ value, onChange, visualSet, options, customIcon }: { value: any; onChange: (v: number) => void } & BuyBtnStyleFieldProps) {
    return (
        <div className="ad-buy-options">
        <BuyBtnStylePicker
            value={value}
            options={buyBtnOptionsFor({ visualSet, options })}
            visualSet={visualSet}
            customIcon={customIcon}
            onChange={onChange}
        />
        </div>
    );
}

/** 购买按钮样式（无标签行，整行控件，与 RadioField 同位） */
export function BuyBtnStyleField({ data, onChange, field, visualSet, options, customIcon }: FieldProps & { field: string } & BuyBtnStyleFieldProps) {
    return (
        <div className="dec-edit-group">
            <div className="dec-edit-group-con">
                <BuyBtnStyleRadio value={data?.[field]} visualSet={visualSet} options={options} customIcon={customIcon} onChange={(v) => onChange({ [field]: v })} />
            </div>
        </div>
    );
}

/** 购买按钮样式（带标题，整宽块形态——可视化网格占整行，与原版整宽块口径一致） */
export function BuyBtnStyleRowField({ data, onChange, field, label, visualSet, options, customIcon }: FieldProps & { field: string; label: string } & BuyBtnStyleFieldProps) {
    return (
        <SettingRow label={label} block>
            <BuyBtnStyleRadio value={data?.[field]} visualSet={visualSet} options={options} customIcon={customIcon} onChange={(v) => onChange({ [field]: v })} />
        </SettingRow>
    );
}

export const SegmentedButtonRadio = SegmentedRadio;
export const SegmentedButtonRadioRowField = RadioRowField;

export function IconStyleRadioField({
    data,
    onChange,
    field,
    label,
    options
}: FieldProps & { field: string; label: string; options: (RadioOption & { iconpark?: string })[] }) {
    return (
        <SettingRow label={label}>
            <ChoiceGroup value={data[field]} options={options} label={label} compact
                render={option => option.iconpark ? <FloorIcon value={`iconpark:${option.iconpark}`} size={22} /> : option.label}
                onChange={value => onChange({ [field]: value })} />
        </SettingRow>
    );
}

// ---------------- 滑杆（原版 .dec-range-group：el-slider show-input 无步进钮） ----------------

export function RangeField(props: React.ComponentProps<typeof Pixels>) {
    return <Pixels {...props} suffix={props.suffix ?? ""} />;
}

export function NumberField(props: React.ComponentProps<typeof Pixels>) {
    return <Pixels {...props} suffix={props.suffix ?? ""} max={props.max ?? 999} />;
}

export { ColorField } from "./InspectorFields";

/** 色板单选组（原版 .dec-radio-color-group：24px 圆形色板，选中边框 #155bd4） */
export function ColorSwatchRadioField({
    data,
    onChange,
    field,
    label,
    colors
}: FieldProps & { field: string; label: string; colors: string[] }) {
    const value = String(data?.[field] ?? "");
    return (
        <SettingRow label={label}>
            <div className="dec-radio-color-group" style={{ display: "flex", alignItems: "center" }}>
                {colors.map((color) => (
                    <span
                        key={color}
                        className={`dec-radio-button${value.toLowerCase() === color.toLowerCase() ? " selected" : ""}`}
                        onClick={() => onChange({ [field]: color })}
                    >
                        <span className="dec-radio-color-button-con">
                            <i style={{ backgroundColor: color }} />
                        </span>
                    </span>
                ))}
            </div>
        </SettingRow>
    );
}

// ---------------- 文本 / 开关 / 下拉 ----------------

export function TextField({ data, onChange, field, label, placeholder }: FieldProps & { field: string; label: string; placeholder?: string }) {
    const { t } = useI18n();
    return (
        <SettingRow label={label}>
            <Input
                value={data?.[field] ?? ""}
                placeholder={placeholder ? t(placeholder) : undefined}
                style={{ width: 240, maxWidth: "100%" }}
                onChange={(v: string) => onChange({ [field]: v })}
            />
        </SettingRow>
    );
}

export function SwitchField({ data, onChange, field, label }: FieldProps & { field: string; label: string }) {
    return (
        <SettingRow label={label}>
            <Switch checked={Number(data?.[field]) === 1} onChange={(v: boolean) => onChange({ [field]: v ? 1 : 0 })} />
        </SettingRow>
    );
}

export function SelectField({ data, onChange, field, label, options }: FieldProps & { field: string; label: string; options: RadioOption[] }) {
    const { t } = useI18n();
    return (
        <SettingRow label={label}>
            <Select
                value={data?.[field]}
                style={{ width: 240, maxWidth: "100%" }}
                optionList={options.map((o) => ({ ...o, label: t(o.label) })) as any}
                onChange={(v: any) => onChange({ [field]: v })}
            />
        </SettingRow>
    );
}

// ---------------- 图片（原版 PicSelect / PicList） ----------------

/**
 * 单图选择（2026-11-15 换口径）：改用 PC 同款 ImageUploader（single）——其内部即
 * GalleryPickerModal，点击打开素材库弹窗（弹窗内可上传新图），与 PC 编辑器一致。
 * 此前实现是 Semi Upload 直传：点击路径只依赖隐藏的原生 file input 唤起系统文件框，
 * 页面内零反馈、选过的图不能复用，且线上实测出现点击无任何反应；
 * 换成素材库弹窗后点击必有页面内响应。value/onChange 契约不变（{ picUrl, picThumb }）。
 */
export function PicSelectBox({
    pic,
    onSelect,
    onReset
}: {
    pic?: { picUrl?: string; picThumb?: string } | null;
    onSelect: (pic: { picUrl: string; picThumb: string }) => void;
    onReset?: () => void;
}) {
    const { t } = useI18n();
    const url = pic ? pickPic(pic) : "";
    return (
        <div className="dec-pic-select">
            <ImageUploader
                single
                value={url ? [imageFormat(url)] : []}
                onChange={(urls) => {
                    const u = urls[0] || "";
                    onSelect({ picUrl: u, picThumb: u });
                }}
            />
            {onReset ? (
                <a className="dec-pic-reset" onClick={onReset}>
                    {t('重置')}
                </a>
            ) : null}
        </div>
    );
}

/**
 * 链接字段适配（对齐原版 SelectLink 的 LinkType 口径）：
 * 存量链接对象是完整 LinkType（path/label/name/link/appLink/data/id/sn 等，前台
 * urlFormat 按 path+data 消费），回写时必须保留原对象全部字段，只更新本控件
 * 负责的 link/title 两键——旧实现把对象压成 { link, title }，重选一次即丢
 * path/data 等键，系统链接（商品/分类等）随之失效。
 * 对外 props 不变（value/onChange 形状同前），仅内部行为修复：
 * - 喂入 LinkField 时透传原对象全部键（存量嵌套 { link: { link, title } } 占位
 *   形状先拍平一层供显示/回显），name 缺失时以 title 兜底显示；
 * - 选择器返回后以「原对象 ← 选择结果」合并回写，link/title 按选择结果更新；
 * - 清空时回写 { link: "", title: "" } 空契约（同 PicList 新项默认形状）。
 */
export function PicLinkField({
    value,
    onChange
}: {
    value?: { link?: string; title?: string } | null;
    onChange: (v: { link: string; title: string }) => void;
}) {
    const raw: Record<string, any> = value && typeof value === "object" ? (value as Record<string, any>) : {};
    // 存量占位形状 { link: { link, title }, linkTitle }：内层对象拍平一层供选择器回显
    const inner: Record<string, any> | null = raw.link && typeof raw.link === "object" ? raw.link : null;
    const url = typeof raw.link === "string" ? raw.link : inner?.link || raw.path || raw.appLink || "";
    const hasValue = !!(url || raw.path || raw.label || raw.name || raw.title || inner?.title);
    const linkValue: LinkValue | undefined = hasValue
        ? { ...raw, ...(inner ?? {}), link: url, name: raw.name || raw.title || inner?.title || "" }
        : undefined;
    return (
        <LinkField
            value={linkValue}
            onChange={(picked) => {
                if (!picked || Object.keys(picked).length === 0) {
                    onChange({ link: "", title: "" });
                    return;
                }
                const out: Record<string, any> = { ...raw, ...picked };
                out.link = picked.link || picked.path || (typeof raw.link === "string" ? raw.link : "") || "";
                out.title = picked.name || picked.label || raw.title || "";
                onChange(out as { link: string; title: string });
            }}
        />
    );
}

/**
 * 单图字段行（标签 + PicSelect 图盒）。
 * resetPic：原版 PicSelect 的 :default-value——点「重置」回该默认图对象（原版
 * removePic 写回 { ...defaultValue }）；不传时维持旧行为（重置为清空）。
 */
export function PicSelectField({
    data,
    onChange,
    field,
    label,
    resetPic
}: FieldProps & { field: string; label: string; resetPic?: { picUrl?: string; picThumb?: string } }) {
    const pic = data?.[field];
    const picObj = pic && typeof pic === "object" ? pic : typeof pic === "string" && pic ? { picUrl: pic, picThumb: pic } : null;
    return (
        <SettingRow label={label}>
            <PicSelectBox
                pic={picObj}
                onSelect={(p) => onChange({ [field]: p })}
                onReset={() => onChange({ [field]: resetPic ? { ...resetPic } : { picUrl: "", picThumb: "" } })}
            />
        </SettingRow>
    );
}

/** 单图编辑器（块级：标签行 + 图盒，原 PicSelect 形态）；resetPic 语义同 PicSelectField */
export function SinglePicField({
    data,
    onChange,
    field,
    label,
    resetPic
}: FieldProps & { field: string; label: string; resetPic?: { picUrl?: string; picThumb?: string } }) {
    const pic = data?.[field];
    const picObj = pic && typeof pic === "object" ? pic : typeof pic === "string" && pic ? { picUrl: pic, picThumb: pic } : null;
    return (
        <div className="dec-edit-group dec-edit-group-block">
            <div className="dec-edit-group-title">
                <div className="label">{label}</div>
            </div>
            <div className="dec-edit-group-con">
                <div className="dec-pic-group dec-picSingle-group">
                    <div className="dec-pic-group-item">
                        <div className="dec-pic-group-item-con">
                            <PicSelectBox
                                pic={picObj}
                                onSelect={(p) => onChange({ [field]: p })}
                                onReset={() => onChange({ [field]: resetPic ? { ...resetPic } : { picUrl: "", picThumb: "" } })}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ---------------- 图片列表（原版 PicList） ----------------

export interface PicItem {
    picUrl?: string;
    picThumb?: string;
    picTitle?: string;
    picDesc?: string;
    picLink?: { link?: string; title?: string };
    [key: string]: any;
}

/**
 * 单图条目编辑器（2026-11-20 自 PicListField 条目抽出）：图盒（60×60 contain +
 * 底部「更换图片」条）+ 信息行（标题/描述/链接）+ 可选排序行（上移/下移）+ 可选
 * 删除徽标，DOM/类名与 PicListField 条目逐一致。
 * - onPickImage 存在时点击图盒走外部托管的图库弹窗（PicListField 的追加/替换
 *   共用弹窗即此口径）；缺省时组件自带 GalleryPickerModal 单选弹窗，回写
 *   { picUrl, picThumb }（保留条目其余字段）——单图槽位模块（图片魔方）用此形态。
 * - onRemove 存在才渲染 del-item；单图槽位场景由调用方传「清空槽位」语义的回调
 *   （原版 PicList 单图模式 removePhoto 清空图对象、槽位保留）。
 * - showAddBox=true 时空态图盒内渲染加号框（原版 PicList pic-add-box 口径）。
 */
export function PicItemEditor({
    item,
    onPatch,
    showText = true,
    showDesc = false,
    showLink = true,
    showImage = true,
    showAddBox = false,
    onPickImage,
    onRemove,
    onMove,
    isFirst = false,
    isLast = false
}: {
    item: PicItem;
    onPatch: (patch: Partial<PicItem>) => void;
    showText?: boolean;
    showDesc?: boolean;
    showLink?: boolean;
    showImage?: boolean;
    showAddBox?: boolean;
    onPickImage?: () => void;
    onRemove?: () => void;
    onMove?: (delta: number) => void;
    isFirst?: boolean;
    isLast?: boolean;
}) {
    const { t } = useI18n();
    const [pickerOpen, setPickerOpen] = useState(false);
    const handlePick = () => {
        if (onPickImage) onPickImage();
        else setPickerOpen(true);
    };
    return (
        <>
            {showImage ? (
                <div className="item-image">
                    <div className="item-image-con" onClick={handlePick}>
                        {pickPic(item) ? (
                            <img src={imageFormat(pickPic(item))} alt="" />
                        ) : showAddBox ? (
                            <span
                                className="pic-add-box"
                                style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#999" }}
                            >
                                <IconPlus style={{ fontSize: 20 }} />
                            </span>
                        ) : null}
                        <span className="change-image">{t('更换图片')}</span>
                    </div>
                </div>
            ) : null}
            <div className="item-info">
                {showText ? (
                    <div className="item-info-item">
                        <span className="lable">{t('标题')}</span>
                        <Input
                            size="small"
                            placeholder={t('建议10个字以内，可不填')}
                            value={item.picTitle ?? ""}
                            onChange={(v: string) => onPatch({ picTitle: v })}
                        />
                    </div>
                ) : null}
                {showDesc ? (
                    <div className="item-info-item">
                        <span className="lable">{t('描述')}</span>
                        <Input
                            size="small"
                            placeholder={t('可不填')}
                            value={item.picDesc ?? ""}
                            onChange={(v: string) => onPatch({ picDesc: v })}
                        />
                    </div>
                ) : null}
                {showLink ? (
                    <div className="item-info-item">
                        <span className="lable">{t('链接')}</span>
                        <PicLinkField
                            value={item.picLink}
                            onChange={(v) => onPatch({ picLink: { ...(item.picLink || {}), ...v } })}
                        />
                    </div>
                ) : null}
                {onMove ? (
                    <div className="item-info-item dec-pic-sort-row">
                        <a className={isFirst ? "is-disabled" : ""} onClick={() => onMove(-1)}>
                            {t('上移')}
                        </a>
                        <a className={isLast ? "is-disabled" : ""} onClick={() => onMove(1)}>
                            {t('下移')}
                        </a>
                    </div>
                ) : null}
            </div>
            {onRemove ? (
                <span className="del-item" title={t('删除')} onClick={onRemove}>
                    ×
                </span>
            ) : null}
            {!onPickImage ? (
                <GalleryPickerModal
                    visible={pickerOpen}
                    multiple={false}
                    limit={1}
                    onCancel={() => setPickerOpen(false)}
                    onConfirm={(urls: string[]) => {
                        const u = urls[0];
                        if (u) onPatch({ picUrl: u, picThumb: u });
                        setPickerOpen(false);
                    }}
                />
            ) : null}
        </>
    );
}

/**
 * 商品直选落图卡的字段构造（PC 编辑器 PicListEditor 的 makeItem 口径在 H5 的等价形）：
 * 图 + 商品名作 picName/picTitle + 商品详情链接。
 * 链接不用 PC 的 { link: "/product/{id}" } 字符串——H5 前台 urlFormat 按 LinkType 的
 * path+data 消费，故按共享 LinkPicker 选商品的形状构造（path/label/name/id/sn/data），
 * 并与 PicLinkField 的回写合并逐键一致（在原 picLink 上合并、link 取 path、title 取 name），
 * 保证经此组件选商品与经链接选择器选商品存下的数据完全同形。
 */
export function productPicPatch(current: PicItem, picked: PickedImage, productLabel: string): Partial<PicItem> {
    const linkValue: Record<string, any> = {
        path: "product",
        label: productLabel,
        name: picked.productName,
        id: picked.productId,
        sn: picked.productSn,
        data: { id: picked.productId, sn: picked.productSn }
    };
    return {
        picUrl: picked.url,
        picThumb: picked.url,
        picName: picked.productName,
        picTitle: picked.productName,
        picLink: { ...(current?.picLink || {}), ...linkValue, link: linkValue.path, title: linkValue.name }
    };
}

/**
 * 图片列表编辑器（原版 PicList 形态）：
 * 每项 = 60×60 contain 图盒（底部 20px「更换图片」条）+ 信息行（标题/描述/链接）+ hover 删除徽标 + 上移/下移；
 * 底部整宽共享 AddItemButton 添加按钮（2026-11-21 样式统一，取代旧 `.dec-pic-add-btn` 蓝框样式）。showText/showDesc/showLink/showAddButton 默认同原版（true/false/true/true）。
 * showImage 同原版 PicList（默认 true）：false 时不渲染图盒、添加按钮直接追加空文字项不开图库
 * （原版 onAdd 的 showImage=false 分支；BannerNav 导航文字即此口径——只有文字+链接、无图片字段）。
 * 条目编辑走共享 PicItemEditor（2026-11-20 抽出），图库弹窗仍由本组件统一托管
 * （追加多选/替换单选），既有使用方行为不变。
 */
export function PicListField({
    data,
    onChange,
    field,
    label,
    max = 20,
    showText = true,
    showDesc = false,
    showLink = true,
    showImage = true,
    showAddButton = true,
    addText = "添加图片"
}: FieldProps & {
    field: string;
    label: string;
    max?: number;
    showText?: boolean;
    showDesc?: boolean;
    showLink?: boolean;
    /** 原版 PicList 的 showImage：false 时每项无图盒且添加直接追加空文字项（导航文字等纯文字列表） */
    showImage?: boolean;
    /** 原版 PicList 的 showAddButton：false 时不渲染添加按钮（固定入口列表，如账号/订单入口） */
    showAddButton?: boolean;
    addText?: string;
}) {
    const { t } = useI18n();
    // 素材库弹窗状态：index=null 表示追加模式（可多选），否则为替换第 index 项（单选）
    const [pickerIndex, setPickerIndex] = useState<number | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    const list: PicItem[] = Array.isArray(data?.[field]) ? data[field] : [];

    const setList = (next: PicItem[]) => onChange({ [field]: next });
    const patchItem = (index: number, patch: Partial<PicItem>) => {
        const next = [...list];
        next[index] = { ...next[index], ...patch };
        setList(next);
    };
    const moveItem = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= list.length) return;
        const next = [...list];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        setList(next);
    };

    return (
        <div className="dec-edit-group dec-edit-group-block">
            <div className="dec-edit-group-title">
                <div className="label">{t(label)}</div>
            </div>
            <div className="dec-edit-group-con">
                <div className="dec-pic-group">
                    {list.map((item, index) => (
                        <div key={index} className="dec-pic-group-item">
                            <div className="dec-pic-group-item-con">
                                <PicItemEditor
                                    item={item}
                                    onPatch={(patch) => patchItem(index, patch)}
                                    showText={showText}
                                    showDesc={showDesc}
                                    showLink={showLink}
                                    showImage={showImage}
                                    onPickImage={() => {
                                        setPickerIndex(index);
                                        setPickerOpen(true);
                                    }}
                                    onRemove={() => setList(list.filter((_, i) => i !== index))}
                                    onMove={(delta) => moveItem(index, delta)}
                                    isFirst={index === 0}
                                    isLast={index === list.length - 1}
                                />
                            </div>
                        </div>
                    ))}
                    {showAddButton && list.length < max && (
                        <AddItemButton
                            onClick={() => {
                                if (!showImage) {
                                    // 原版 PicList onAdd 的 showImage=false 分支：直接追加空文字项，不开图库
                                    setList([...list, { picTitle: "", picDesc: "", picLink: { link: "", title: "" } }]);
                                    return;
                                }
                                setPickerIndex(null);
                                setPickerOpen(true);
                            }}
                        >
                            {t(addText)}
                        </AddItemButton>
                    )}
                </div>
            </div>
            <GalleryPickerModal
                visible={pickerOpen}
                multiple={pickerIndex === null}
                limit={pickerIndex === null ? Math.max(max - list.length, 0) : 1}
                onCancel={() => setPickerOpen(false)}
                onConfirm={(urls) => {
                    if (pickerIndex !== null) {
                        const u = urls[0];
                        if (u) patchItem(pickerIndex, { picUrl: u, picThumb: u });
                    } else if (urls.length) {
                        setList([
                            ...list,
                            ...urls.map((u) => ({ picUrl: u, picThumb: u, picTitle: "", picDesc: "", picLink: { link: "", title: "" } }))
                        ]);
                    }
                    setPickerOpen(false);
                }}
            />
        </div>
    );
}

/**
 * 图片列表编辑（统一形态，2026-11-21 用户拍板整批迁移）：
 * 与 PicListField 同 props 的适配件——外层组标题外壳（dec-edit-group + label）
 * 与 PicListField 逐一致，内层改调共享图片列表编辑器（PicListEditor，
 * components/PicListEditor，与 PC 编辑器同一共享件）：卡片网格（拖拽排序，
 * 取代上移/下移）+ 点卡开「编辑图片」弹窗（选图框在左、标题/描述/链接纵列
 * 在右），素材中心选图与「从商品选择图片」两入口并列。
 * 数据契约与 PicListField 一致：只经 onChange({ [field]: next }) 回写整表；
 * 条目自有字段原样保留（PicListEditor 的 patch 为展开合并，不删字段）。
 * 商品批量落位（onPickManyProducts）：PicListEditor 不回传当前编辑位，落位
 * 口径定为「先按序填空图槽位、余者按 max 容量追加」；showText && showLink
 * 的列表走 productPicPatch 全量口径（图 + 商品名作标题 + 商品链接，H5
 * LinkType 形状），其余列表（无标题/无链接字段，如固定入口）只落图
 * （picUrl/picThumb），不写标题/链接。
 * showAddButton=false（固定入口列表）以 max=当前条数冻结添加（删除后条数
 * 同步收缩、添加口不出现），与 PicListField 不渲染添加按钮等价。
 * showImage=false（纯文字列表，如 banner 导航文字）走 PicListEditor 的无图
 * 条目模式（2026-11-21 补形态后经本件迁移）：卡片无缩略图、弹窗只有标题/
 * 描述/链接字段、空条目形状与 PicListField 的 showImage=false 添加形状逐字
 * 一致；无图模式下商品选图不启用（onPickManyProducts 不下传）。
 */
export function PicListEditorField({
    data,
    onChange,
    field,
    label,
    max = 20,
    showText = true,
    showDesc = false,
    showLink = true,
    showImage = true,
    showColor = false,
    colorPalette,
    showTitleColor = false,
    showAddButton = true,
    addText = "添加图片"
}: FieldProps & {
    field: string;
    label: string;
    max?: number;
    showText?: boolean;
    showDesc?: boolean;
    showLink?: boolean;
    /** 原版 PicList 的 showImage：false 时走 PicListEditor 无图条目模式（纯文字+链接列表） */
    showImage?: boolean;
    /** 原版 PicList 的 showColor：true 时逐项渐变色可编辑且新条目播种（透传 PicListEditor） */
    showColor?: boolean;
    /** showColor 时新条目的渐变色播种调色板（[A, B] 对，按条目下标循环取） */
    colorPalette?: Array<[string, string]>;
    /** 条目级标题颜色（我方新增，透传 PicListEditor 同名开关）；缺省 false，仅商品提示启用 */
    showTitleColor?: boolean;
    /** false 时冻结添加（固定入口列表），与 PicListField 的 showAddButton 同义 */
    showAddButton?: boolean;
    addText?: string;
}) {
    const { t } = useI18n();
    const list: PicItem[] = Array.isArray(data?.[field]) ? data[field] : [];
    const setList = (next: PicItem[]) => onChange({ [field]: next });
    return (
        <div className="h5-picture-field">
            {label && <strong>{t(label)}</strong>}
            <AdPictureList items={list} onChange={setList} max={max} addText={addText} fixed={!showAddButton}
                options={{ showText, showDesc, showLink, showImage, showColor, colorPalette, showTitleColor }} />
        </div>
    );
}

export { TitleSettingsField, FrameSettingsField } from "./InspectorFields";

// ---------------- 颜色对列表（colorA~colorB，tagNav 标签配色等） ----------------

export function ColorPairListField({
    data,
    onChange,
    field,
    label,
    defaults,
}: FieldProps & { field: string; label: string; defaults: Array<{ colorA: string; colorB: string }> }) {
    const list: Array<{ colorA?: string; colorB?: string }> = data?.[field] || [];
    const setItem = (index: number, key: "colorA" | "colorB", value: string) => {
        const next = list.map((item, i) => (i === index ? { ...item, [key]: value } : item));
        onChange({ [field]: next });
    };
    const addOne = () => onChange({ [field]: [...list, { ...defaults[list.length % defaults.length] }] });
    const removeOne = (index: number) => onChange({ [field]: list.filter((_, i) => i !== index) });
    return (
        <SettingGroup title={label}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {list.map((item, index) => (
                    <div key={index} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span className="dec-color-trigger">
                            <AlphaColorInput value={item.colorA || "#cccccc"} onChange={(v) => setItem(index, "colorA", v)} />
                        </span>
                        <span style={{ color: "#98a2b3", fontSize: 12 }}>→</span>
                        <span className="dec-color-trigger">
                            <AlphaColorInput value={item.colorB || item.colorA || "#cccccc"} onChange={(v) => setItem(index, "colorB", v)} />
                        </span>
                        <button type="button" onClick={() => removeOne(index)} style={{ marginLeft: "auto", fontSize: 12, color: "var(--semi-color-danger)", background: "transparent", border: 0, cursor: "pointer" }}>
                            删除
                        </button>
                    </div>
                ))}
                <AddItemButton onClick={addOne} style={{ marginTop: 0 }}>
                    添加配色
                </AddItemButton>
            </div>
        </SettingGroup>
    );
}
