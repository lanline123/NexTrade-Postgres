import { useEffect, useRef, useState } from "react";
import { Button, Toast } from "@douyinfe/semi-ui";
import { getToken } from "../../../api";
import { useI18n } from "../../../i18n";
import { editorStore } from "../store/editorStore";
import type { DecorateData } from "../contract/types";

const prefix = "h5-editor:backup:v1:";
const lifetime = 24 * 60 * 60 * 1000;
interface Backup {
    time: number;
    title: string;
    data: DecorateData;
}

// Never put a credential in the storage key. A different login cannot select an old backup.
async function sessionScope() {
    const identity = [getToken(), localStorage.getItem("adminType"), localStorage.getItem("shopId")];
    if (!identity[0]) throw new Error("missing session");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(identity)));
    return prefix + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

function findCandidate(scope: string) {
    let found: { key: string; backup: Backup } | null = null;
    for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        let backup: Backup;
        try {
            backup = JSON.parse(localStorage.getItem(key) || "null");
        } catch {
            localStorage.removeItem(key);
            continue;
        }
        if (!backup?.time || Date.now() - backup.time > lifetime || !Array.isArray(backup.data?.moduleList)) {
            localStorage.removeItem(key);
            continue;
        }
        if (key.startsWith(scope) && (!found || found.backup.time < backup.time)) found = { key, backup };
    }
    return found;
}

export default function LocalRecovery({ parentId, localeId, onTitle }: {
    parentId: number; localeId: number; onTitle: (title: string) => void;
}) {
    const { t } = useI18n();
    const [candidate, setCandidate] = useState<ReturnType<typeof findCandidate>>(null);
    const [unavailable, setUnavailable] = useState(false);
    const flushNow = useRef<() => boolean>(() => false);
    useEffect(() => {
        let disposed = false;
        let teardown = () => {};
        void sessionScope().then(identity => {
            if (disposed) return;
            const scope = () => {
                const s = editorStore.getState();
                return [identity, s.decorateType, s.pageType, parentId || s.decorateId, localeId, ""].join(":");
            };
            const id = crypto.randomUUID();
            setCandidate(findCandidate(scope()));
            let ownedKey = "";
            let timer = 0;
            let pending = false;
            let deadline = 0;
            let previous = editorStore.getState();
            function flush() {
                window.clearTimeout(timer);
                deadline = 0;
                if (!pending) return;
                const state = editorStore.getState();
                const key = scope() + id;
                try {
                    if (state.isDirty) {
                        localStorage.setItem(key, JSON.stringify({
                            time: Date.now(), title: state.decorateTitle,
                            data: {
                                pageModule: state.pageModule,
                                moduleList: state.activeChannel === "mall" ? state.moduleList : state.otherChannelList,
                                deliveryModuleList: state.activeChannel === "mall" ? state.otherChannelList : state.moduleList
                            }
                        }));
                    }
                    if (ownedKey && (!state.isDirty || key !== ownedKey)) localStorage.removeItem(ownedKey);
                    ownedKey = state.isDirty ? key : "";
                    pending = false;
                    setUnavailable(false);
                } catch {
                    setUnavailable(true);
                }
            }
            flushNow.current = () => { flush(); return !pending; };
            const schedule = () => {
                const next = editorStore.getState();
                const old = previous;
                previous = next;
                if (!next.isDirty && !old.isDirty) return;
                if (next.isDirty === old.isDirty && next.moduleList === old.moduleList &&
                    next.otherChannelList === old.otherChannelList && next.pageModule === old.pageModule &&
                    next.decorateId === old.decorateId && next.decorateTitle === old.decorateTitle) return;
                pending = true;
                window.clearTimeout(timer);
                if (!next.isDirty || next.decorateId !== old.decorateId) flush();
                else {
                    // Bound the unsaved window even while typing continuously.
                    if (!deadline) deadline = Date.now() + 4000;
                    timer = window.setTimeout(flush, Math.min(700, deadline - Date.now()));
                }
            };
            const unsubscribe = editorStore.subscribe(schedule);
            if (previous.isDirty) { pending = true; flush(); }
            const onVisibility = () => { if (document.hidden) flush(); };
            window.addEventListener("pagehide", flush);
            document.addEventListener("visibilitychange", onVisibility);
            teardown = () => {
                unsubscribe();
                window.removeEventListener("pagehide", flush);
                document.removeEventListener("visibilitychange", onVisibility);
                flush();
            };
        }).catch(() => { if (!disposed) setUnavailable(true); });
        return () => { disposed = true; teardown(); };
    }, [parentId, localeId]);

    function resolve(restore: boolean) {
        if (!candidate) return;
        const { backup, key } = candidate;
        if (restore) {
            editorStore.restoreAsEdit(backup.data);
            if (!editorStore.getState().decorateId && !parentId && backup.title) {
                editorStore.setTitle(backup.title);
                onTitle(backup.title);
            }
            if (!flushNow.current()) return;
        }
        try {
            // A concurrent editor may have newer changes under this key.
            if (JSON.parse(localStorage.getItem(key) || "null")?.time === backup.time) localStorage.removeItem(key);
        } catch {
            Toast.warning(t("无法清理本地备份"));
        }
        setCandidate(null);
    }

    return <>
        {unavailable && <div role="status" className="decorate-page-alert">{t("本地备份不可用，请及时保存草稿")}</div>}
        {candidate && <div role="status" className="decorate-page-alert">
            <span className="decorate-page-alert-txt">{t("发现未保存的本地编辑")} · {new Date(candidate.backup.time).toLocaleString()}</span>
            <Button size="small" onClick={() => resolve(true)}>{t("恢复到画布")}</Button>
            <Button size="small" onClick={() => resolve(false)}>{t("丢弃备份")}</Button>
        </div>}
    </>;
}
