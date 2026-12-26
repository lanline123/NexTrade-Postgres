import { useEffect, useRef, useState } from "react";
import { Button, Spin } from "@douyinfe/semi-ui";
import { LayoutGrid, List } from "lucide-react";
import { apiGet } from "../../../../../api";
import { useI18n } from "../../../../../i18n";
import { SettingGroup, TextField, RangeField, FrameSettingsField } from "../../../shared/settingWidgets";
import { SettingsTabs } from "../../../shared/styleEdits";
import { memberServices, type MemberService } from "../../../../../../../shared/memberServices";
import ServiceList from "./ServiceList";

export default function MyServiceSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    const { t } = useI18n();
    const [catalog, setCatalog] = useState<MemberService[]>([]);
    const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
    const latest = useRef({ data, onChange });
    latest.current = { data, onChange };

    useEffect(() => {
        if (status !== "loading") return;
        let alive = true;
        apiGet<any>("/decorate/decorateDiscrete/memberDecorateData").then(res => {
            if (!alive) return;
            const raw = res?.menus ?? res?.data?.menus;
            const menus: MemberService[] = Array.isArray(raw) ? raw : Object.values(raw || {});
            if (!menus.length) throw new Error("Empty service catalog");
            setCatalog(menus);
            const { data: current, onChange: update } = latest.current;
            if (!Array.isArray(current.serviceList) || !current.serviceList.length) {
                update({ serviceList: memberServices([], menus) });
            }
            setStatus("ready");
        }).catch(() => { if (alive) setStatus("error"); });
        return () => { alive = false; };
    }, [status]);

    return <div className="h5-editor-settings-body">
        <SettingsTabs tabs={["内容设置", "样式设置", "边距"]}>
            <div>
                <SettingGroup>
                    <TextField data={data} onChange={onChange} field="moduleTitle" label="模块标题" placeholder="我的服务" />
                </SettingGroup>
                <SettingGroup>
                    {status === "error" && <Button type="tertiary" onClick={() => setStatus("loading")}>{t("服务加载失败，点击重试")}</Button>}
                    {status === "loading" ? <Spin /> : (status === "ready" || data.serviceList?.length > 0) &&
                        <ServiceList items={memberServices(data.serviceList, catalog)} onChange={serviceList => onChange({ serviceList })} />}
                </SettingGroup>
            </div>
            <div>
                <SettingGroup title="布局样式">
                    <div className="ms-layout">
                        {[List, LayoutGrid].map((Icon, index) => <button type="button" key={index}
                            aria-pressed={Number(data.layoutStyle || 1) === index + 1} onClick={() => onChange({ layoutStyle: index + 1 })}>
                            <Icon size={22} />{t(index ? "九宫格" : "列表版")}
                        </button>)}
                    </div>
                    <RangeField data={data} onChange={onChange} field="iconRadius" label="图标圆角" max={50} />
                </SettingGroup>
            </div>
            <div><FrameSettingsField data={data} onChange={onChange} /></div>
        </SettingsTabs>
    </div>;
}
