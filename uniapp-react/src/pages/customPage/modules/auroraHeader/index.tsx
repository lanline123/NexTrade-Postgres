import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Swiper, SwiperItem, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { useSafeAreaInsets } from "@/hooks";
import { redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import type { DecorateModuleProps } from "../registry";
import { appearance, middle, normalize, queryUrl, selectedIndex, unit, type Target } from "../../../../../../shared/aurora-header/model";
import "./index.scss";

function destination(target?: Target) {
    return target?.path ? urlFormat({ ...target, path: target.path }) : urlFormat(target?.link || target?.appLink || "");
}

async function scan() {
    try {
        if (process.env.TARO_ENV === "h5") {
            const Detector = (window as any).BarcodeDetector;
            if (!Detector) {
                Taro.showToast({ title: "当前浏览器不支持扫码，请使用文字搜索", icon: "none" });
                return;
            }
            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/*";
            input.capture = "environment";
            input.onchange = async () => {
                const file = input.files?.[0];
                if (!file) return;
                try {
                    const bitmap = await createImageBitmap(file);
                    try {
                        const [code] = await new Detector().detect(bitmap);
                        if (!code?.rawValue) throw new Error();
                        redirect({ url: queryUrl(code.rawValue) });
                    } finally {
                        bitmap.close();
                    }
                } catch {
                    Taro.showToast({ title: "未识别到条码，请重新拍摄", icon: "none" });
                }
            };
            input.click();
        } else {
            const code = await Taro.scanCode({});
            if (code.result) redirect({ url: queryUrl(code.result) });
        }
    } catch {
        Taro.showToast({ title: "未完成扫码", icon: "none" });
    }
}

export default function AuroraHeader({ module, needStatusBar, channelStickyTop = 0, editorPreview, isFirstVisible = true }: DecorateModuleProps) {
    const config = useMemo(() => normalize(module), [module]);
    const slides = config.slides.filter(s => s.image);
    const words = config.words.filter(w => w.text.trim());
    const [slide, setSlide] = useState(0);
    const [word, setWord] = useState(0);
    const [selection, setSelection] = useState(config.selected);
    const [fixed, setFixed] = useState<{ left: number; width: number } | null>(null);
    const root = useRef<HTMLDivElement>(null);
    const { saveTop } = useSafeAreaInsets();
    const safe = needStatusBar && !channelStickyTop ? saveTop || 0 : 0;
    const index = slide < slides.length ? slide : 0;
    const active = selectedIndex(config, selection);
    const light = fixed ? config.stickyLight : slides[index]?.lightText ?? false;
    const currentWord = words.length ? words[word % words.length] : undefined;
    const pinned = config.sticky && isFirstVisible;
    useEffect(() => { setSelection(config.selected); }, [config.selected]);
    useEffect(() => {
        if (words.length < 2) return;
        const timer = setInterval(() => setWord(i => (i + 1) % words.length), config.wordSeconds * 1000);
        return () => clearInterval(timer);
    }, [words.length, config.wordSeconds]);

    useEffect(() => {
        if (!pinned || typeof window === "undefined") { setFixed(null); return; }
        let frame = 0;
        const measure = () => {
            frame = 0;
            const box = root.current?.getBoundingClientRect?.();
            if (!box || !box.width || box.top >= channelStickyTop - 1) {
                setFixed(null);
                return;
            }
            setFixed(prev => prev?.left === box.left && prev.width === box.width ? prev : { left: box.left, width: box.width });
        };
        const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
        measure();
        window.addEventListener("scroll", schedule, true);
        window.addEventListener("resize", schedule);
        return () => {
            window.removeEventListener("scroll", schedule, true);
            window.removeEventListener("resize", schedule);
            if (frame) window.cancelAnimationFrame(frame);
        };
    }, [pinned, channelStickyTop]);

    const open = (url: string) => { if (!editorPreview && url) redirect({ url }); };
    const entry = (i: number) => {
        const item = config.entries[i];
        if (!item.enabled) return null;
        const look = appearance(item, active === i, light);
        return <View key={i} className="aurora-item" aria-label={item.text} style={{ color: look.color }}
            onClick={() => { if (middle.includes(i)) setSelection(i); open(destination(item.target)); }}>
            {look.type === "image" && look.image
                ? <Image className="aurora-icon" src={imageFormat(look.image)} mode="aspectFit"
                    style={{ width: unit(item.width), height: unit(item.height) }} />
                : look.type === "message" ? <View className="aurora-message" />
                : <View className="aurora-label" style={{ fontSize: unit(look.size), fontWeight: look.weight }}>{look.text}</View>}
            {look.line && <View className="aurora-line" style={{ width: unit(item.lineWidth), height: unit(item.lineHeight),
                borderRadius: unit(item.lineRadius), backgroundColor: look.line }} />}
        </View>;
    };
    const hasNav = config.entries.some(item => item.enabled);
    const height = slides.length || editorPreview ? config.height : (hasNav ? 47 : 0) + (config.showSearch ? 46 : 0);
    return <View ref={root} className="aurora-root" style={{ zIndex: fixed ? 97 : undefined }}>
        <View className="aurora-stage" style={{ height: `calc(${unit(height)} + ${safe}px)` }}>
            {slides.length ? <Swiper key={slides.length} style={{ height: "100%" }} circular={slides.length > 1}
                autoplay={config.autoplay && slides.length > 1} interval={config.seconds * 1000}
                onChange={e => setSlide(e.detail.current)}>
                {slides.map((s, i) => <SwiperItem key={i}>
                    <Image className="aurora-cover" mode="aspectFill" src={imageFormat(s.image)} onClick={() => open(destination(s.target))} />
                </SwiperItem>)}
            </Swiper> : editorPreview && <View className="aurora-hint">请在「轮播管理」中添加首屏图片</View>}
            {config.dots && slides.length > 1 && <View className="aurora-track"><View className="aurora-cursor"
                style={{ width: 100 / slides.length + "%", transform: `translateX(${index * 100}%)` }} /></View>}
        </View>
        <View className={"aurora-tools" + (fixed ? " aurora-solid" : "")} style={{
            paddingTop: safe + "px", ...(fixed ? { position: "fixed" as const, top: channelStickyTop + "px",
                left: fixed.left + "px", width: fixed.width + "px", backgroundColor: config.stickyColor } : {})
        }}>
            {hasNav && <View className="aurora-row">
                <View className="aurora-group aurora-start">{entry(0)}</View>
                <View className="aurora-group aurora-mid">{middle.map(entry)}</View>
                <View className="aurora-group aurora-end">{entry(4)}{entry(5)}</View>
            </View>}
            {config.showSearch && <View className="aurora-search" style={{ borderColor: config.borderColor,
                backgroundColor: config.searchColor, borderRadius: unit(config.searchRadius) }}>
                {config.showScan && <View aria-label="扫码" onClick={() => {
                    const url = destination(config.scanLink);
                    if (url) open(url);
                    else if (!editorPreview) void scan();
                }}>{config.scanImage ? <Image className="aurora-scan" mode="aspectFit" src={imageFormat(config.scanImage)} />
                    : <View className="aurora-scan aurora-brackets" />}</View>}
                <View key={word} className="aurora-word" onClick={() => open("/pages/search/index")}>
                    <View className="aurora-label">{currentWord?.text || "搜索商品"}</View>
                    {!!currentWord?.badge && <View className="aurora-badge" style={{ color: config.buttonColor }}>{currentWord.badge}</View>}
                </View>
                <View className="aurora-submit" style={{ backgroundColor: config.buttonColor }}
                    onClick={() => open(destination(currentWord?.target) || queryUrl(currentWord?.text || ""))}>
                    <View className="aurora-label">{config.button || "搜索"}</View>
                </View>
            </View>}
        </View>
    </View>;
}
