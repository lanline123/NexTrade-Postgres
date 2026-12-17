import {useId, useState, type ReactNode} from "react";
import { IconImageStroked, IconTextStroked, IconMarginStroked, IconSettingStroked, IconGridStroked } from "@douyinfe/semi-icons";
import {useI18n} from "../../../i18n";

function tabIcon(label: string) {
    if (label.includes("标题")) return IconTextStroked;
    if (label.includes("图片")) return IconImageStroked;
    if (/边距|边框|间距|扩展/.test(label)) return IconMarginStroked;
    return /样式|设置|外观/.test(label) ? IconSettingStroked : IconGridStroked;
}

export function SettingsTabs({tabs, children}: {tabs: string[]; children: ReactNode[]}) {
    const {t} = useI18n();
    const [active, setActive] = useState(0);
    const id = useId();

    function select(index: number, button: HTMLButtonElement) {
        setActive(index);
        button.closest(".dec-shell__props")?.scrollTo({ top: 0 });
        button.focus({ preventScroll: true });
    }
    return (
        <>
            <div className="ad-tabs" role="tablist" aria-label={t("模块设置")}>
                {tabs.map((label, i) => {
                    const Icon = tabIcon(label);
                    const text = label.replace(/设置$/, "") || label;
                    return (
                    <button type="button" role="tab" aria-label={t(text)} key={label} id={id + i} aria-controls={id}
                        aria-selected={active === i} tabIndex={active === i ? 0 : -1}
                        onClick={e => select(i, e.currentTarget)}
                        onKeyDown={e => {
                            const keys: Record<string, number> = {
                                ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
                                Home: 0, End: tabs.length - 1
                            };
                            if (!Number.isInteger(keys[e.key])) return;
                            e.preventDefault();
                            const next = keys[e.key];
                            select(next, e.currentTarget.parentElement!.children[next] as HTMLButtonElement);
                        }}>
                        {tabs.length <= 3 && <Icon />}{t(text)}
                    </button>
                ); })}
            </div>
            <div className="ad-content" role="tabpanel" id={id} aria-labelledby={id + active}>
                {children[active]}
            </div>
        </>
    );
}
