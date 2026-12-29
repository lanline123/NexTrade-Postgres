import {useId, useLayoutEffect, useRef, useState, type ReactNode} from "react";
import {useI18n} from "../../../i18n";
import {settingsTabIcon as tabIcon} from "../../../components/decorate/DecSettingsPanel";

interface SettingsTabsProps {
    tabs: string[];
    children: ReactNode[];
    /** 分组内的二级页签复用公共外观和键盘交互，不接管整个属性栏的滚动位置。 */
    inline?: boolean;
    label?: string;
}

export function SettingsTabs({tabs, children, inline = false, label = "模块设置"}: SettingsTabsProps) {
    const {t} = useI18n();
    const [active, setActive] = useState(0);
    const id = useId();

    const tabsRef = useRef<HTMLDivElement>(null);
    const positions = useRef<number[]>([]);
    useLayoutEffect(() => {
        if (inline) return;
        const panel = tabsRef.current?.closest(".dec-shell__props");
        if (panel) panel.scrollTop = positions.current[active] ?? 0;
    }, [active, inline]);

    function select(index: number, button: HTMLButtonElement) {
        const panel = inline ? null : button.closest(".dec-shell__props");
        if (panel) positions.current[active] = panel.scrollTop;
        if (index === active && panel) panel.scrollTop = 0;
        setActive(index);
        button.focus({ preventScroll: true });
    }
    return (
        <>
            <div ref={tabsRef} className={inline ? "ad-tabs ad-tabs--inline" : "ad-tabs"} role="tablist" aria-label={t(label)}>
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
            <div className={inline ? undefined : "ad-content"} role="tabpanel" id={id} aria-labelledby={id + active}>
                {children[active]}
            </div>
        </>
    );
}
