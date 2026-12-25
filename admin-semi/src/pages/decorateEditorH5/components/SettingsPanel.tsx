/**
 * 设置面板（移植自 view/admin editor/components/SettingPanel.vue）
 *
 * 壳层（2026-11-17 标准编辑器 Step 2）：统一走公共 DecSettingsPanel
 * （components/decorate；灰底 + 白底标题区 + 内容白卡，样式唯一标准在
 * editor-shell.css 的 .dec-settings-scope 段），本文件只负责内容分发。
 * 未选中模块时直接显示页面设置（原版无空态）；pageType 6/8 无页面设置（原版 SettingPanel 门控）。
 * 页面设置字段集对齐 src/modules/src/commonPage/Edit.vue（CommonPageEdit）。
 * editMode=module：懒加载当前模块的设置组件（协议：props = { data, onChange, moduleIndex }）。
 */
import { Suspense, useMemo } from "react";
import { Input, Switch } from "@douyinfe/semi-ui";
import { Tooltip } from "@douyinfe/semi-ui";
import { IconHelpCircle } from "@douyinfe/semi-icons";
import "./SettingsPanel.css";
import DecSettingsPanel from "../../../components/decorate/DecSettingsPanel";
import { editorStore, useEditorSelector } from "../store/editorStore";
import { getLazyModuleComponent } from "../contract/lazyModule";
import { getModuleDefinition } from "../contract/moduleRegistry";
import ModuleErrorBoundary from "./ModuleErrorBoundary";
import { ColorField, PicSelectField, SegmentedButtonRadio, SegmentedButtonRadioRowField, DecDivider, SettingRow } from "../shared/settingWidgets";
import AlphaColorInput from "../../../components/AlphaColorInput";
import type { DecorateModuleBase, PageModule } from "../contract/types";
import {
    canUseChannel,
    normalizeChannelConfig,
    CHANNEL_BADGE_MAX,
    CHANNEL_NAME_MAX,
    type ChannelConfig
} from "../contract/channel";
import { createModuleInstance } from "../contract/moduleRegistry";

import { useI18n } from '../../../i18n';
/** 设置组件懒加载（缓存/失败逐出/部署切换自愈在 contract/lazyModule 统一处理） */
function getLazySettings(type: string, url?: string): React.ComponentType<any> | null {
    return getLazyModuleComponent("settings", type, url);
}

/** 页面设置（对齐 CommonPageEdit 字段顺序与门控；字段挂在 pageModule 上，保存路径不变） */
function PageSettings({
    pageModule,
    pageType,
    decorateType,
    activeChannel
}: {
    pageModule: PageModule;
    pageType: number;
    decorateType: number;
    activeChannel: "mall" | "delivery";
}) {
    const { t } = useI18n();
    const data = pageModule as Record<string, any>;
    const onChange = (patch: Record<string, any>) => editorStore.updatePageModule(patch);
    const fp = { data, onChange };
    const repeatLabels: Record<number, string> = { 1: "不平铺", 2: "平铺", 3: "纵向平铺", 4: "横向平铺" };
    const sizeLabels: Record<number, string> = { 1: "横向100%", 2: "纵向100%", 3: "100%填充" };
    // 会员中心顶部背景自定义（我方新增，仅 pageType=2）：pageModule.topBackground 嵌套对象，
    // 读写都经 tbOnChange 整体回写（updatePageModule 按顶层键合并，嵌套须整对象提交）。
    const tbRaw: Record<string, any> = data.topBackground && typeof data.topBackground === "object" ? data.topBackground : {};
    const tbOnChange = (patch: Record<string, any>) => onChange({ topBackground: { ...tbRaw, ...patch } });
    const topBgType = Number(tbRaw.type ?? 0);
    const topBgTypeLabels: Record<number, string> = { 0: "跟随默认", 1: "纯色", 2: "渐变", 3: "背景图" };
    const tbGradient: Record<string, any> = tbRaw.gradient && typeof tbRaw.gradient === "object" ? tbRaw.gradient : {};
    const tbGradientDefaults = { colorA: "#fcf6fc", colorB: "#f3f3fe", gradientType: "leftRight" };
    const tbGradientDirLabels: Record<string, string> = { upDown: "上下", leftRight: "左右", diagonal: "斜向" };
    const tbGradientOnChange = (patch: Record<string, any>) => tbOnChange({ gradient: { ...tbGradient, ...patch } });
    // 首页分频道【原版有·v6.0.1】：仅门店版移动首页；配置整对象回写 pageModule.channel
    const channel = normalizeChannelConfig(data.channel);
    const channelOnChange = (patch: Partial<ChannelConfig>) =>
        onChange({ channel: { ...channel, ...patch } });
    const channelItemOnChange = (index: number, patch: Record<string, any>) =>
        channelOnChange({ list: channel.list.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
    const enableChannel = () => {
        const now = Date.now();
        const preset = [createModuleInstance("bannerA2"), createModuleInstance("storeNav")]
            .filter((m): m is NonNullable<typeof m> => !!m)
            .map((m, i) => ({ ...m, moduleIndex: now + i, isShow: true }) as DecorateModuleBase);
        editorStore.enableChannel(preset);
    };

    return (
        <div className="h5-editor-settings-body">
            {/* 页面标题（原版 dec-edit-group-block + .title 标签形态） */}
            <div className="dec-edit-group dec-edit-group-block">
                <div className="dec-edit-group-title">
                    <div className="title">{t('页面标题')}</div>
                </div>
                <div className="dec-edit-group-con">
                    <Input
                        value={data.title ?? ""}
                        placeholder={t('请输入页面标题，可不填，默认为页面名称')}
                        onChange={(v: string) => onChange({ title: v })}
                    />
                </div>
            </div>
            {pageType === 2 ? (
                <div className="dec-edit-group">
                    <div className="dec-edit-group-title">
                        <div className="label">{t('沉浸式标题')}</div>
                    </div>
                    <div className="dec-edit-group-con">
                        <Switch checked={data.immersive === true || Number(data.immersive) === 1} onChange={(v: boolean) => onChange({ immersive: v })} />
                    </div>
                </div>
            ) : null}
            {pageType === 2 ? (
                <>
                    <DecDivider />
                    {/* 会员中心顶部背景自定义（我方新增）：作用于标题栏与用户信息区，
                        底部渐隐至页面背景；「跟随默认」= 不启用，与未配置等价零变化 */}
                    <div className="dec-edit-group dec-edit-group-block">
                        <div className="dec-edit-group-title">
                            <div className="label">{t('顶部背景')}</div>
                            <div className="value">{t(topBgTypeLabels[topBgType] || "跟随默认")}</div>
                        </div>
                        <div className="dec-edit-group-con">
                            <SegmentedButtonRadio
                                value={topBgType}
                                options={[
                                    { value: 0, label: "跟随默认" },
                                    { value: 1, label: "纯色" },
                                    { value: 2, label: "渐变" },
                                    { value: 3, label: "背景图" }
                                ]}
                                onChange={(v) => tbOnChange({ type: Number(v) })}
                            />
                        </div>
                    </div>
                    {topBgType === 1 ? <ColorField data={tbRaw} onChange={tbOnChange} field="color" label="背景颜色" resetValue="" /> : null}
                    {topBgType === 2 ? (
                        <>
                            <SettingRow label="渐变颜色">
                                <div className="dec-color-group">
                                    <div className="dec-color-button">
                                        <a className="dec-color-reset" onClick={() => tbOnChange({ gradient: { ...tbGradientDefaults } })}>
                                            {t("重置")}
                                        </a>
                                        <span className="dec-color-trigger">
                                            <AlphaColorInput
                                                value={String(tbGradient.colorA ?? tbGradientDefaults.colorA)}
                                                onChange={(v) => tbGradientOnChange({ colorA: v })}
                                            />
                                        </span>
                                        <span style={{ margin: "0 10px" }}>-</span>
                                        <span className="dec-color-trigger">
                                            <AlphaColorInput
                                                value={String(tbGradient.colorB ?? tbGradientDefaults.colorB)}
                                                onChange={(v) => tbGradientOnChange({ colorB: v })}
                                            />
                                        </span>
                                    </div>
                                </div>
                            </SettingRow>
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('渐变方向')}</div>
                                    <div className="value">
                                        {t(tbGradientDirLabels[String(tbGradient.gradientType || "leftRight")] || "左右")}
                                    </div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={String(tbGradient.gradientType || "leftRight")}
                                        options={[
                                            { value: "upDown", label: "上下" },
                                            { value: "leftRight", label: "左右" },
                                            { value: "diagonal", label: "斜向" }
                                        ]}
                                        onChange={(v) => tbGradientOnChange({ gradientType: String(v) })}
                                    />
                                </div>
                            </div>
                        </>
                    ) : null}
                    {topBgType === 3 ? <PicSelectField data={tbRaw} onChange={tbOnChange} field="image" label="背景图" /> : null}
                    <div className="dec-edit-group">
                        <div className="dec-edit-group-desc" style={{ marginTop: 0 }}>
                            {t('提示：顶部背景仅适用于会员中心，底部自动渐隐至页面背景色；选「跟随默认」即恢复原样式。')}
                        </div>
                    </div>
                </>
            ) : null}
            {canUseChannel(decorateType, pageType) ? (
                <>
                    <DecDivider />
                    {/* 首页分频道（商城/配送）：整页一次保存发布，关闭保留两频道模块 */}
                    <div className="dec-edit-group">
                        <div className="dec-edit-group-title">
                            <div className="label">{t('首页分频道')}</div>
                        </div>
                        <div className="dec-edit-group-con">
                            <Switch
                                checked={channel.enabled === 1}
                                onChange={(v: boolean) => (v ? enableChannel() : editorStore.disableChannel())}
                            />
                        </div>
                    </div>
                    {channel.enabled === 1 ? (
                        <>
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('正在装修频道')}</div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={activeChannel}
                                        options={channel.list.map((c) => ({ value: c.key, label: c.name || c.key }))}
                                        onChange={(v) => editorStore.setActiveChannel(v as "mall" | "delivery")}
                                    />
                                </div>
                            </div>
                            {channel.list.map((item, i) => (
                                <div key={item.key} className="dec-edit-group dec-edit-group-block">
                                    <div className="dec-edit-group-title">
                                        <div className="label">{t(i === 0 ? '频道一名称' : '频道二名称')}</div>
                                    </div>
                                    <div className="dec-edit-group-con" style={{ display: "flex", gap: 8 }}>
                                        <Input
                                            value={item.name}
                                            maxLength={CHANNEL_NAME_MAX}
                                            placeholder={t('请输入频道名称')}
                                            onChange={(v: string) => channelItemOnChange(i, { name: v })}
                                        />
                                        <Input
                                            value={item.badge}
                                            maxLength={CHANNEL_BADGE_MAX}
                                            placeholder={t('角标')}
                                            onChange={(v: string) => channelItemOnChange(i, { badge: v })}
                                        />
                                    </div>
                                </div>
                            ))}
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('频道栏样式')}</div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={channel.style}
                                        options={[
                                            { value: 1, label: "文字" },
                                            { value: 2, label: "胶囊" }
                                        ]}
                                        onChange={(v) => channelOnChange({ style: Number(v) as 1 | 2 })}
                                    />
                                </div>
                            </div>
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('默认打开频道')}</div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={channel.first}
                                        options={[
                                            { value: 0, label: "上次看的" },
                                            { value: 1, label: channel.list[0].name || "频道一" },
                                            { value: 2, label: channel.list[1].name || "频道二" }
                                        ]}
                                        onChange={(v) => channelOnChange({ first: Number(v) as 0 | 1 | 2 })}
                                    />
                                </div>
                            </div>
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('频道栏颜色')}</div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={channel.colorType}
                                        options={[
                                            { value: 1, label: "跟随主题风格" },
                                            { value: 2, label: "自定义" }
                                        ]}
                                        onChange={(v) => channelOnChange({ colorType: Number(v) as 1 | 2 })}
                                    />
                                </div>
                            </div>
                            {channel.colorType === 2
                                ? channel.list.map((item, i) => (
                                      <ColorField
                                          key={item.key}
                                          data={item as unknown as Record<string, any>}
                                          onChange={(patch: Record<string, any>) => channelItemOnChange(i, patch)}
                                          field="color"
                                          label={t(i === 0 ? '频道一颜色' : '频道二颜色')}
                                          resetValue=""
                                      />
                                  ))
                                : null}
                            <div className="dec-edit-group dec-edit-group-block">
                                <div className="dec-edit-group-title">
                                    <div className="label">{t('渐变方向')}</div>
                                </div>
                                <div className="dec-edit-group-con">
                                    <SegmentedButtonRadio
                                        value={channel.gradientAngle}
                                        options={[
                                            { value: 180, label: "从上到下" },
                                            { value: 90, label: "从左到右" },
                                            { value: 135, label: "斜向" }
                                        ]}
                                        onChange={(v) => channelOnChange({ gradientAngle: Number(v) })}
                                    />
                                </div>
                            </div>
                            <div className="dec-edit-group">
                                <div className="dec-edit-group-desc" style={{ marginTop: 0 }}>
                                    {t('提示：两频道整页一次保存发布；关闭分频道后两频道模块保留，重新开启恢复。')}
                                </div>
                            </div>
                        </>
                    ) : null}
                </>
            ) : null}
            {/* 页面设置以 PC 编辑器 PageSettings 为准：分段按钮（type="button"），非模块字段的圆点口径 */}
            <SegmentedButtonRadioRowField
                {...fp}
                field="headerStyle"
                label="头部风格"
                options={[
                    { value: 1, label: "默认风格" },
                    { value: 2, label: "简约风格" }
                ]}
            />
            {/* 原版此项无「重置」链（showDecColorReset 未开），用 resetValue 同值实现等效无操作重置 */}
            <ColorField {...fp} field="titleBackgroundColor" label="标题栏背景颜色" resetValue={String(data.titleBackgroundColor ?? "")} />
            <ColorField {...fp} field="titleColor" label="标题栏文字颜色" resetValue={String(data.titleColor ?? "")} />
            <div className="dec-edit-group">
                <div className="dec-edit-group-desc" style={{ marginTop: 0 }}>
                    {t('提示：标题背景颜色和文字修改仅适用于微信小程序和原生/半原生APP。')}
                </div>
            </div>
            <DecDivider />
            <ColorField {...fp} field="backgroundColor" label="页面背景颜色" resetValue={String(data.backgroundColor ?? "")} />
            <PicSelectField {...fp} field="backgroundImage" label="背景图" />
            <div className="dec-edit-group dec-edit-group-block">
                <div className="dec-edit-group-title">
                    <div className="label">{t('背景图显示')}</div>
                    <div className="value">{t(repeatLabels[Number(data.backgroundRepeat ?? 1)] || "不平铺")}</div>
                </div>
                <div className="dec-edit-group-con">
                    <SegmentedButtonRadio
                        value={Number(data.backgroundRepeat ?? 1)}
                        options={[
                            { value: 1, label: "不平铺" },
                            { value: 2, label: "平铺" },
                            { value: 3, label: "纵向平铺" },
                            { value: 4, label: "横向平铺" }
                        ]}
                        onChange={(v) => onChange({ backgroundRepeat: Number(v) })}
                    />
                </div>
            </div>
            <div className="dec-edit-group dec-edit-group-block">
                <div className="dec-edit-group-title">
                    <div className="label">{t('背景图填充大小')}</div>
                    <div className="value">{t(sizeLabels[Number(data.backgroundSize ?? 1)] || "横向100%")}</div>
                </div>
                <div className="dec-edit-group-con">
                    <SegmentedButtonRadio
                        value={Number(data.backgroundSize ?? 1)}
                        options={[
                            { value: 1, label: "横向100%" },
                            { value: 2, label: "纵向100%" },
                            { value: 3, label: "100%填充" }
                        ]}
                        onChange={(v) => onChange({ backgroundSize: Number(v) })}
                    />
                </div>
            </div>
        </div>
    );
}

export default function SettingsPanel() {
    const { t } = useI18n();
    const s = {
        editMode: useEditorSelector(state => state.editMode),
        pageType: useEditorSelector(state => state.pageType),
        decorateType: useEditorSelector(state => state.decorateType),
        pageModule: useEditorSelector(state => state.pageModule),
        activeChannel: useEditorSelector(state => state.activeChannel)
    };
    const activeModule = useEditorSelector(state => state.activeModuleIndex === null ? null : state.moduleList[state.activeModuleIndex]);
    const isModuleMode = s.editMode === "module" && !!activeModule;
    // 原版 SettingPanel：只有显式进入 editMode="page"（点击顶部页面头）才显示页面设置；
    // 初始化 editMode=null 时右栏为空，pageType 6/8 永不提供页面设置。
    const showPageSettings = s.editMode === "page" && s.pageType !== 10 && s.pageType !== 6 && s.pageType !== 8;

    const SettingsComp = useMemo(() => {
        if (!isModuleMode || !activeModule) return null;
        return getLazySettings(activeModule.type, activeModule.url);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isModuleMode, activeModule?.type, activeModule?.url, activeModule?.moduleIndex]);

    // 原版三种商详的 Settings.vue 标题统一为「商品详情」，A1/A2/A3 风格由模块内容体现；
    // 模块库/画布上的名称才带样式后缀，右栏标题不带。
    const isProductDetailModule = !!activeModule && ["productDetailA1", "productDetailA2", "productDetailA3"].includes(activeModule.type);
    const headerTitle = isModuleMode && activeModule ? (isProductDetailModule ? "商品详情" : activeModule.label || activeModule.type) : "页面设置";
    // 标题区说明：原版各模块 Settings 标题下自带一句说明，我方移植时漏传（壳层 DecSettingsPanel 早已支持 desc）；
    // 口径对齐 PC 编辑器——说明挂在模块注册定义（ModuleDefinition.desc）上，仅声明了的模块显示。
    const headerDesc = isModuleMode && activeModule ? getModuleDefinition(activeModule.type, activeModule.url)?.desc : undefined;

    // 原版商品详情/搜索页不提供独立页面设置；未选中模块时右栏只有固定白底容器，不显示标题。
    if (!isModuleMode && !showPageSettings) {
        return <div className="dec-settings-scope dec-settings-panel h5-editor-settings h5-editor-settings--empty" aria-hidden="true" />;
    }

    return (
        <DecSettingsPanel title={t(headerTitle)} extra={headerDesc ? (
            <Tooltip content={t(headerDesc)} position="left">
                <span tabIndex={0} className="h5-help" aria-label={t(headerDesc)}><IconHelpCircle /></span>
            </Tooltip>
        ) : undefined} className="h5-editor-settings">
            {isModuleMode && activeModule && SettingsComp ? (
                <div className="ad-inspector" key={activeModule.moduleIndex}>
                <ModuleErrorBoundary label={activeModule.type} resetKey={activeModule.moduleIndex}>
                    <Suspense fallback={<div className="h5-editor-preview-loading">{t('设置加载中…')}</div>}>
                        <SettingsComp
                            data={activeModule.module}
                            onChange={(patch: Record<string, any>) => editorStore.updateActiveModule(patch)}
                            moduleIndex={activeModule.moduleIndex}
                        />
                    </Suspense>
                </ModuleErrorBoundary>
                </div>
            ) : showPageSettings ? (
                <div className="ad-inspector"><PageSettings
                    pageModule={s.pageModule}
                    pageType={s.pageType}
                    decorateType={s.decorateType}
                    activeChannel={s.activeChannel}
                /></div>
            ) : null}
        </DecSettingsPanel>
    );
}
