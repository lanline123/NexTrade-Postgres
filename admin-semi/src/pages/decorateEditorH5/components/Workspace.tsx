import { createPortal } from "react-dom";
import { IconChevronDown, IconSmartphoneStroked } from "@douyinfe/semi-icons";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "../../../i18n";
import { editorStore, useEditorSelector } from "../store/editorStore";
import { canUseChannel, normalizeChannelConfig } from "../contract/channel";
import Canvas from "./Canvas";

const devices = [[320, 568], [375, 667], [390, 844], [430, 932]];

export default function Workspace({ preview, viewSlot }: { preview: boolean; viewSlot: HTMLDivElement | null }) {
    const { t } = useI18n();
    const s = {
        activeChannel: useEditorSelector(state => state.activeChannel),
        decorateType: useEditorSelector(state => state.decorateType),
        pageType: useEditorSelector(state => state.pageType),
        editMode: useEditorSelector(state => state.editMode),
        pageModule: useEditorSelector(state => state.pageModule)
    };
    const [device, setDevice] = useState(2);
    const [width, height] = devices[device];
    const [zoom, setZoom] = useState(0);
    const [available, setAvailable] = useState(0);
    const deviceRef = useRef<HTMLDivElement>(null);
    const [contentHeight, setContentHeight] = useState(0);
    const positions = useRef({ mall: 0, delivery: 0 });
    const channel = normalizeChannelConfig(s.pageModule.channel);
    useLayoutEffect(() => {
        const viewport = deviceRef.current!.closest<HTMLElement>(".dec-shell__canvas")!;
        const phone = deviceRef.current!;
        const resize = () => {
            setAvailable(viewport.clientWidth);
            setContentHeight(phone.offsetHeight);
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(viewport);
        observer.observe(phone);
        return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => {
        const viewport = deviceRef.current!.closest<HTMLElement>(".dec-shell__canvas")!;
        viewport.scrollTop = positions.current[s.activeChannel];
        const remember = () => { positions.current[s.activeChannel] = viewport.scrollTop; };
        viewport.addEventListener("scroll", remember);
        return () => viewport.removeEventListener("scroll", remember);
    }, [s.activeChannel]);

    // Keep the iframe at device width. Reserve room for the label and operations outside it.
    const gutter = preview ? 12 : 104;
    const fit = Math.min(1, Math.max(0.5, available / (width + 2 * gutter)));
    const scale = zoom || fit;
    return <>
        {viewSlot && createPortal(<>
            <label className="h5-size-control">
                <IconSmartphoneStroked />
                <select aria-label={t("设备尺寸")} value={device} onChange={e => setDevice(Number(e.target.value))}>
                    {devices.map(([w, h], i) => <option key={w} value={i}>{w} × {h}</option>)}
                </select>
                <IconChevronDown />
            </label>
            <label className="h5-size-control">
                <select aria-label={t("画布缩放")} value={zoom} onChange={e => setZoom(Number(e.target.value))}>
                    <option value={0}>{t("适应宽度")} · {Math.round(fit * 100)}%</option>
                    {[50, 75, 90, 100, 125, 150].map(z => <option key={z} value={z / 100}>{z}%</option>)}
                </select>
                <IconChevronDown />
            </label>
        </>, viewSlot)}
        <div className="h5-view-tools">
            {!preview && canUseChannel(s.decorateType, s.pageType) && !!channel.enabled &&
                channel.list.map(item => <button key={item.key} type="button" aria-pressed={s.activeChannel === item.key}
                    onClick={() => editorStore.setActiveChannel(item.key)}>{item.name || t("未命名")}</button>)}
            {!preview && s.pageType !== 10 && s.pageType !== 6 && s.pageType !== 8 &&
                <button type="button" aria-pressed={s.editMode === "page"} onClick={() => editorStore.selectPage()}>{t("页面设置")}</button>}
        </div>
        <div className="h5-stage" style={{ width: (width + 2 * gutter) * scale, height: contentHeight * scale }}>
            <div ref={deviceRef} className="h5-device" style={{
                "--device-width": width + "px",
                transform: "scale(" + scale + ")",
                paddingInline: gutter,
                paddingBottom: preview ? 12 : 210
            } as CSSProperties}>
                <Canvas preview={preview} minHeight={height} />
            </div>
        </div>
    </>;
}
