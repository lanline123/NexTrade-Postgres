import { SettingsTabs } from "../../../shared/SettingsTabs";
import { SettingGroup, SettingRow, ColorField, NumberField, RadioRowField, SinglePicField, TextField } from "../../../shared/settingWidgets";
import { defaultFrame } from "../../../contract/sharedDefaults";

export default function CatNavSettings({ data, onChange }: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }) {
    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["分类", "搜索联动"]}>
                <SettingGroup title="分类导航">
                    <NumberField data={data} onChange={onChange} field="itemWidth" label="分类名宽度(%)" max={50} suffix="%" />
                    <ColorField data={data} onChange={onChange} field="textColor" label="文字颜色" />
                    {/* 原版背景颜色「重置」回 defaultFrame.backgroundColor（#ffffff），非清空 */}
                    <ColorField data={data} onChange={onChange} field="backgroundColor" label="背景颜色" resetValue={defaultFrame.backgroundColor} />
                    <SinglePicField data={data} onChange={onChange} field="navBackgroundPic" label="背景图" />
                    <SettingRow label="设置分类">
                        <a className="btn-link" href="/decorate-info/mobile-cat-nav/list" target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>
                            前往设置
                        </a>
                    </SettingRow>
                </SettingGroup>
                <>
                    <SettingGroup title="顶部搜索栏">
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="isGanged"
                            label="搜索联动"
                            options={[
                                { value: 1, label: '联动' },
                                { value: 0, label: '不联动' },
                            ]}
                        />
                        <p className="ad-hint">开启后请将此模块放在页面首位。向下滚动时，顶部标志会收起。</p>
                    </SettingGroup>
                    <SettingGroup title="商城标志">
                        <SinglePicField data={data} onChange={onChange} field="logoPic" label="LOGO图" />
                        <p className="ad-hint">建议尺寸 1374 × 324 px</p>
                        <NumberField data={data} onChange={onChange} field="logoHeight" label="LOGO高度" max={200} suffix="px" />
                    </SettingGroup>
                    <SettingGroup title="搜索框外观">
                        <TextField data={data} onChange={onChange} field="searchText" label="搜索框文字" />
                        <NumberField data={data} onChange={onChange} field="boxPadding" label="搜索框边距" max={30} suffix="px" />
                        <ColorField data={data} onChange={onChange} field="searchTextColor" label="搜索文字颜色" />
                        <ColorField data={data} onChange={onChange} field="itemBackgroundColor" label="搜索组件背景" />
                        <NumberField data={data} onChange={onChange} field="itemRadius" label="搜索组件圆角" max={50} suffix="px" />
                        <NumberField data={data} onChange={onChange} field="boxPaddingTop" label="上边距" max={30} suffix="px" />
                        <NumberField data={data} onChange={onChange} field="boxPaddingBottom" label="下边距" max={30} suffix="px" />
                    </SettingGroup>
                </>
            </SettingsTabs>
        </div>
    );
}
