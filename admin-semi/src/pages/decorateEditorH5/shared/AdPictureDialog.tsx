import { TitleColorField } from "../../../components/PicItemEditModal";
import AlphaColorInput from "../../../components/AlphaColorInput";
import { useState } from "react";
import { Button, Input, Modal, Toast } from "@douyinfe/semi-ui";
import {
    IconChainStroked, IconChevronRight, IconClose, IconGallery,
    IconImageStroked, IconShoppingBagStroked
} from "@douyinfe/semi-icons";
import DeleteIcon from "../../../components/DeleteIcon";
import { useI18n } from "../../../i18n";
import GalleryPickerModal from "../../../components/GalleryPickerModal";
import LinkPicker, { linkDisplayText, type LinkValue } from "../../../components/LinkPicker";
import ProductImagePickerModal, { type PickedImage } from "../../../components/ProductImagePicker";
import { imageFormat } from "./format";
import { productPicPatch, type PicItem } from "./settingWidgets";

// 兼容存量对象的嵌套 link。仅规范化显示值，不覆盖用户没有编辑的链接字段。
export function pictureLinkValue(raw?: LinkValue): LinkValue | undefined {
    if (!raw) return;
    const nested: unknown = raw.link;
    if (nested && typeof nested === "object") return { ...raw, link: "", ...nested };
    return raw;
}

export function pictureLinkText(link?: LinkValue) {
    const value = pictureLinkValue(link);
    return linkDisplayText(value).replace("|", " · ") || value?.title || value?.appLink || "";
}

function EmptyArtwork() {
    return (
        <svg className="ad-pic-art" width="112" height="78" viewBox="0 0 112 78" aria-hidden="true">
            <g transform="rotate(-12 47 37)">
                <rect x="14" y="11" width="61" height="48" rx="8" fill="#c2d6ff" />
                <rect x="18" y="15" width="53" height="40" rx="5" fill="#e4edff" />
            </g>
            <g transform="rotate(8 62 40)">
                <rect x="28" y="15" width="68" height="53" rx="9" fill="white" />
                <rect x="33" y="20" width="58" height="43" rx="5" fill="#dbeafe" />
                <circle cx="74" cy="32" r="5" fill="#ffbc55" />
                <path d="M33 52 48 35Q51 32 54 35L79 63H38Q33 63 33 58Z" fill="#7aa9ff" />
                <path d="M49 63 70 42Q73 39 76 42L91 55V58Q91 63 86 63Z" fill="#3777f6" />
            </g>
            <path d="M90 2Q90 10 98 10Q90 10 90 18Q90 10 82 10Q90 10 90 2" fill="#709cff" />
            <circle cx="9" cy="49" r="3" fill="#94b6ff" />
        </svg>
    );
}

export interface PictureOptions {
    showImage?: boolean;
    showText?: boolean;
    showDesc?: boolean;
    showLink?: boolean;
    showColor?: boolean;
    showTitleColor?: boolean;
    colorPalette?: [string, string][];
    /**
     * 覆写 --ad-accent（缺省取商城 --primary，H5 现行口径不变）。
     * PC 编辑器传编辑器固定蓝 #2467ef，不跟商城主题色。
     */
    accent?: string;
    /**
     * 商品批量选图的条目构造覆写（缺省 H5 productPicPatch 的 path/data
     * 链接形状）。PC 编辑器传旧 PicListEditor 口径（picLink.link =
     * /product/{id}），保证迁 AdPictureList 后回写键不变。
     */
    makeProductItem?: (picked: PickedImage) => Partial<PicItem>;
}

export function AdPictureDialog({ options = {}, onPickManyProducts, item, hint, remaining, onSave, onCancel, onDelete }: {
    options?: PictureOptions;
    onPickManyProducts?: (products: PickedImage[]) => void;
    item?: PicItem;
    hint?: string;
    remaining: number;
    onSave: (items: PicItem[]) => void;
    onCancel: () => void;
    onDelete?: () => void;
}) {
    const { t } = useI18n();
    const {showImage = true, showText = true, showLink = true, showColor, showDesc, showTitleColor} = options;
    const [drafts, setDrafts] = useState<PicItem[]>(() => [item ?? { picTitle: "", ...(showDesc && {picDesc: ""}), picLink: { link: "", title: "" } }]);
    const [index, setIndex] = useState(0);
    const [picker, setPicker] = useState<"gallery" | "product" | "link" | null>(null);
    const current = drafts[index];
    const url = imageFormat(current.picUrl || current.picThumb);
    const link = pictureLinkText(current.picLink);
    const remainingSlots = remaining + (item ? 1 : 0) - drafts.length;
    const valid = !showImage || drafts.every(draft => draft.picUrl || draft.picThumb);
    const patch = (fields: Partial<PicItem>) => {
        setDrafts(prev => prev.map((entry, i) => i === index ? { ...entry, ...fields } : entry));
    };
    const closePicker = () => setPicker(null);
    function removeDraft() {
        setDrafts(drafts.filter((_, i) => i !== index));
        setIndex(Math.min(index, drafts.length - 2));
    }

    // 单张选图替换当前预览。批量选商品时保留已有图片，空白草稿由第一件商品填充。
    function pickImage(src: string) {
        patch({ picUrl: src, picThumb: src });
        closePicker();
    }
    function pickProducts(products: PickedImage[]) {
        if (onPickManyProducts) {
            onPickManyProducts(products);
            onCancel();
            return;
        }
        const available = remainingSlots + (url ? 0 : 1);
        const picked = products.slice(0, available).map(product => options.makeProductItem ? options.makeProductItem(product) : showText && showLink ? productPicPatch({}, product, t("商品详情页")) : {picUrl: product.url, picThumb: product.url});
        if (picked.length < products.length) Toast.warning(t("图片数量已达上限，部分商品未加入"));
        if (picked.length) {
            const next = [...drafts];
            if (!url) next[index] = { ...current, ...picked.shift() };
            else setIndex(next.length);
            setDrafts([...next, ...picked]);
        }
        closePicker();
    }

    return (
        <>
            <Modal className="ad-pic-dialog" centered width="min(536px, 94vw)" visible
                style={options.accent ? {"--ad-accent": options.accent} as React.CSSProperties : undefined}
                title={<span className="ad-pic-heading"><IconImageStroked />{showImage ? (item ? t("编辑图片") : t("添加图片")) : t("文字与链接")}</span>}
                onCancel={onCancel} closeOnEsc={!picker} maskClosable={!picker}
                footer={
                    <div className="ad-pic-footer">
                        {drafts.length > 1 ? (
                            (!item || index > 0) && <Button type="danger" theme="borderless" icon={<DeleteIcon />}
                                onClick={removeDraft}>{t("移除本张")}</Button>
                        ) : onDelete && (
                            <Button type="danger" theme="borderless" icon={<DeleteIcon />} onClick={onDelete}>{t("删除")}</Button>
                        )}
                        <Button theme="outline" type="tertiary" onClick={onCancel}>{t("取消")}</Button>
                        <Button theme="solid" disabled={!valid} onClick={() => onSave(drafts)}>
                            {drafts.length > 1 ? t("保存 {count} 张图片", { count: drafts.length }) : item ? t("保存修改") : t("确认添加")}
                        </Button>
                    </div>
                }>
                <div className="ad-pic-form">
                    {showImage && <div className={url ? "ad-pic-stage has-image" : "ad-pic-stage"}>
                        {url ? (
                            <div className="ad-pic-preview">
                                <button type="button" onClick={() => setPicker("gallery")} title={t("更换图片")}>
                                    <img src={url} alt={current.picTitle || t("广告图片")} />
                                </button>
                                <button type="button" className="ad-pic-clear" aria-label={t("清除图片")}
                                    title={t("清除图片")} onClick={() => patch({ picUrl: "", picThumb: "" })}>
                                    <IconClose size="small" />
                                </button>
                            </div>
                        ) : <>
                            <EmptyArtwork />
                            <span>{hint ? t(hint) : t("请选择广告图片")}</span>
                        </>}
                        <div className="ad-pic-sources">
                            {!url && (
                            <Button icon={<IconGallery />} onClick={() => setPicker("gallery")}>
                                {t("从素材中心选择")}
                            </Button>
                            )}
                            <Button icon={<IconShoppingBagStroked />} onClick={() => setPicker("product")}>
                                {t("从商品选图")}
                            </Button>
                        </div>
                    </div>}
                    {drafts.length > 1 && (
                        <div className="ad-pic-strip">
                            {drafts.map((entry, i) => (
                                <button key={i} type="button" aria-pressed={index === i}
                                    aria-label={t("编辑第 {index} 张图片", { index: i + 1 })} onClick={() => setIndex(i)}>
                                    {entry.picUrl || entry.picThumb
                                        ? <img src={imageFormat(entry.picThumb || entry.picUrl)} alt="" /> : <IconImageStroked />}
                                </button>
                            ))}
                        </div>
                    )}
                    {showText && <label className="ad-pic-field">
                        <span>{t(showImage ? "图片标题" : "文字")}<small>{t("选填")}</small></span>
                        <Input value={current.picTitle || ""} placeholder={t("输入标题，建议 10 个字以内")}
                            onChange={picTitle => patch({ picTitle })} showClear />
                    </label>}
                    {showTitleColor && <TitleColorField value={current.titleColor || ""} onChange={titleColor => patch({titleColor})} />}
                    {showDesc && <label className="ad-pic-field">
                        <span>{t("描述")}</span>
                        <Input value={current.picDesc || ""} onChange={picDesc => patch({picDesc})} />
                    </label>}
                    {showColor && <div className="ad-pic-field"><span>{t("背景渐变")}</span>
                        <div>{["gradientColorA","gradientColorB"].map((key,i) =>
                            <AlphaColorInput key={key} value={current[key] || options.colorPalette?.[index % (options.colorPalette?.length || 1)]?.[i] || ""}
                                onChange={color => patch({[key]:color})} />)}</div>
                    </div>}
                    {showLink && <div className="ad-pic-field">
                        <span>{t("跳转链接")}<small>{t("选填")}</small></span>
                        <div className="ad-pic-link">
                            <button type="button" onClick={() => setPicker("link")} aria-label={t("选择跳转链接")}>
                                <IconChainStroked />
                                <span className={link ? "" : "is-empty"}>{link || t("选择页面、商品或自定义链接")}</span>
                                {!link && <IconChevronRight />}
                            </button>
                            {link && <button type="button" aria-label={t("清除链接")} onClick={() => patch({ picLink: {} })}>
                                <IconClose size="small" />
                            </button>}
                        </div>
                    </div>}
                </div>
            </Modal>
            <GalleryPickerModal visible={picker === "gallery"} multiple={false} limit={1}
                onCancel={closePicker} onConfirm={urls => { if (urls[0]) pickImage(urls[0]); }} />
            <ProductImagePickerModal visible={picker === "product"} onCancel={closePicker}
                onPick={pickImage} onPickMany={pickProducts} />
            <LinkPicker visible={picker === "link"} value={pictureLinkValue(current.picLink)}
                onCancel={closePicker} onOk={picLink => { patch({ picLink }); closePicker(); }} />
        </>
    );
}
