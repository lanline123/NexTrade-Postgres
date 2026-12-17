import type { ReactNode } from "react";
import { useI18n } from "../../../i18n";

export type Choice = { value: string | number; label: string };

function choiceIcon(name: string) {
    if (name === "直角" || name === "圆角") {
        return <span aria-hidden="true" className={name === "圆角" ? "ad-corner is-round" : "ad-corner"} />;
    }
    if (/^(左对齐|居左|居中对齐|居中|右对齐|居右)$/.test(name)) {
        const x = name.includes("中") ? 4 : name.includes("右") ? 7 : 1;
        return <svg aria-hidden="true" width="15" height="14" viewBox="0 0 15 14" stroke="currentColor" strokeWidth="1.5">
            <path d={`M1 2h13 M${x} 5.5h7 M1 9h13 M${x} 12.5h7`} />
        </svg>;
    }
    if (/^(常规体|加粗体)$/.test(name)) {
        return <span aria-hidden="true" style={{ fontWeight: name.startsWith("加粗") ? 900 : 400 }}>A</span>;
    }
    if (/^[12一两]行$/.test(name)) {
        return <svg aria-hidden="true" width="14" height="14" stroke="currentColor" strokeWidth="1.6">
            <path d={name === "1行" || name === "一行" ? "M1 7h12" : "M1 4h12 M1 10h9"} />
        </svg>;
    }
    return null;
}

// 兼容历史数字字符串，写回时保留每个选项声明的值和类型。
export function ChoiceGroup<T extends Choice>({ label, value, options, onChange, render, tiles, compact }: {
    label?: string;
    value: unknown;
    options: T[];
    onChange: (value: T["value"]) => void;
    render?: (option: T) => ReactNode;
    tiles?: boolean;
    compact?: boolean;
}) {
    const { t } = useI18n();
    const selected = options.findIndex(o => String(o.value) === String(value));
    const names = options.map(o => t(o.label));
    const long = !compact && names.some(name => name.length > 5);
    const columns = long ? 2 : options.length === 6 ? 3 : 4;
    return (
        <div className={tiles ? "ad-layouts" : "ad-choices"} role="group" aria-label={label ? t(label) : undefined}
            data-count={options.length}
            style={tiles ? undefined : { gridTemplateColumns: `repeat(${Math.max(1, Math.min(columns, options.length))}, minmax(0,1fr))` }}>
            {options.map((option, index) => (
                <button type="button" key={String(option.value)} title={names[index]} aria-label={names[index]}
                    aria-pressed={selected === index} tabIndex={(selected < 0 ? 0 : selected) === index ? 0 : -1}
                    onClick={() => onChange(option.value)}
                    onKeyDown={event => {
                        const keys: Record<string, number> = {
                            ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - 1, ArrowDown: index + 1,
                            Home: 0, End: options.length - 1
                        };
                        const next = keys[event.key];
                        if (!Number.isInteger(next)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        const target = (next + options.length) % options.length;
                        (event.currentTarget.parentElement!.children[target] as HTMLButtonElement).focus();
                        onChange(options[target].value);
                    }}>
                    {render ? render(option) : options.length <= 2 && choiceIcon(option.label)}
                    {!compact && names[index]}
                </button>
            ))}
        </div>
    );
}
