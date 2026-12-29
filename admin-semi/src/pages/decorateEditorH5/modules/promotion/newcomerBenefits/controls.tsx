import type { ReactNode } from "react";

export type Fields = { data: Record<string, any>; onChange: (patch: Record<string, any>) => void };

export function Panel({ title, icon, action, children }: { title: string; icon: ReactNode; action?: ReactNode; children: ReactNode }) {
    return <section className="ad-section nbi-card">
        <header><h4>{icon}{title}</h4>{action}</header>
        {children}
    </section>;
}

export function Field({ data, onChange, name, label, placeholder }: Fields & { name: string; label: string; placeholder?: string }) {
    return <label className="nbi-field">
        <span>{label}</span>
        <input value={data[name] ?? ""} placeholder={placeholder} onChange={e => onChange({ [name]: e.target.value })} />
    </label>;
}

export function reorder<T>(list: T[], from: number, to: number) {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
}
