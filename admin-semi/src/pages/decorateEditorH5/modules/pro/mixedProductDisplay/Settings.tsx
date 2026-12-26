import GroupListEditor from "../../../shared/GroupListEditor";
/**
* 商品混排 设置（对齐 view/admin mobilePro/mixedProductDisplay/Settings.vue）
*
* 页签：商品设置（ComboGroupEdit 分组编辑 / 右侧小图 / 倒计时设置 / 参数设置）
* / 扩展设置（颜色设置 8 色 + ModuleStyle/ContentStyle type="mixedProductDisplay"）。
* 分组内商品选择走共享 ProductInfoSelect（快照式选品），可增删/更换/拖拽排序各组 pruductList（字段名沿原版拼写）。
* 逐组来源【我方新增】：productSelectType 1 选商品（pruductList 快照）/2 按分类/3 按标签，
* 分类/标签字段走共享 ProductCategoryField/ProductTagField（标量 productCategoryId/productTag/
* productNumber 契约）；旧数据无 productSelectType=选商品，行为不变。
* 查看更多链接已恢复原版选链方式：PicLinkField（原版 comboGroup/Edit 以 SelectLink 绑定 element.moreLink
* 整体、点开为右侧抽屉选链，选中即回写完整 LinkType；2026-11-21 复核修复，此前为文本输入写嵌套
* link.link——渲染端 urlFormat 不读该层，手填地址恒不生效）。
* 时间选择：el-time-picker/el-date-picker 以原生 time/datetime-local 输入承接，写回时间戳数组/数值。
* 商品销量 productSales 在原版 Settings 中被注释、不生效，故不提供编辑入口（defaults 保留字段）。
*/
import { Checkbox, CheckboxGroup, DatePicker, Input, TimePicker } from "@douyinfe/semi-ui";
import {
    SettingGroup,
    SettingRow,
    RadioRowField,
    RangeField,
    ColorField,
    SinglePicField,
    PicLinkField
} from "../../../shared/settingWidgets";
import { SettingsTabs, ExtensionStyleSettings, PicFillTypeField } from "../../../shared/styleEdits";
import ProductInfoSelect from "../../../shared/ProductInfoSelect";
import { ChoiceGroup } from "../../../shared/ChoiceGroup";
import { ProductCategoryField, ProductTagField } from "../../../../../components/decorate/ProductSourceSelect";
import { useI18n } from "../../../../../i18n";

type Patch = Record<string, any>;
interface Props {
    data: Record<string, any>;
    onChange: (patch: Patch) => void;
}

const SHOW_OPTIONS = [
    { value: 1, label: "显示" },
    { value: 0, label: "不显示" }
];

const fromTimeValue = (base: number, v: string): number => {
    const [h, m] = v.split(":").map(Number);
    const d = new Date(base || Date.now());
    d.setHours(h || 0, m || 0, 0, 0);
    return d.getTime();
};
function GroupEditor({ data, onChange }: Props) {
    const { t } = useI18n();
    return (
        <GroupListEditor data={data} onChange={onChange} field="productGroups" title="商品分组"
            canAdd={false} canRemove={false}
            renderItem={(group, _, props) => {
                // 商品来源判别（我方新增）：productSelectType 1 选商品（pruductList 快照）/2 按分类
                // （标量 productCategoryId）/3 按标签（productTag）；旧数据无此字段=1，行为不变。
                // 切换只写判别字段（+首次播种数量/标签），快照与已选分类/标签均保留，切回即恢复。
                // 数量播种=该组现有快照数，无快照时按演示组展示数 4。
                const selectType = [2, 3].includes(Number(group.productSelectType)) ? Number(group.productSelectType) : 1;
                const switchSource = (nextType: number) => {
                    const patch: Patch = { productSelectType: nextType };
                    if (nextType !== 1 && !(Number(group.productNumber) > 0)) {
                        patch.productNumber = (Array.isArray(group.pruductList) ? group.pruductList.length : 0) || 4;
                    }
                    if (nextType === 3 && !group.productTag) patch.productTag = "best";
                    props.onChange(patch);
                };
                return (
                    <>
                        <SettingRow label="分组大标题">
                            <Input
                                value={group.groupTitle ?? ""}
                                placeholder={t("请输入标题内容")}
                                style={{ width: 240, maxWidth: "100%" }}
                                onChange={(v: string) => props.onChange({ groupTitle: v })}
                            />
                        </SettingRow>
                        <SettingRow label="分组小标题">
                            <Input
                                value={group.groupSubTitle ?? ""}
                                placeholder={t("请输入标题内容")}
                                style={{ width: 240, maxWidth: "100%" }}
                                onChange={(v: string) => props.onChange({ groupSubTitle: v })}
                            />
                        </SettingRow>
                        <SettingRow label="更多链接">
                            {/* 原版 comboGroup/Edit 以 SelectLink 绑定 element.moreLink 整体，选中即回写完整 LinkType（与 comboSuggestions 同字段同口径） */}
                            <PicLinkField
                                value={typeof group.moreLink === "string" ? { link: group.moreLink, title: "" } : group.moreLink ?? null}
                                onChange={(v) => props.onChange({ moreLink: v })}
                            />
                        </SettingRow>
                        <SettingRow label="商品来源" block>
                            <ChoiceGroup
                                label="商品来源"
                                value={selectType}
                                options={[
                                    { value: 1, label: "选商品" },
                                    { value: 2, label: "按分类" },
                                    { value: 3, label: "按标签" }
                                ]}
                                onChange={switchSource}
                            />
                        </SettingRow>
                        {selectType === 2 ? (
                            <SettingRow label="选择商品" block>
                                <ProductCategoryField value={group} onChange={(patch) => props.onChange(patch)} />
                            </SettingRow>
                        ) : selectType === 3 ? (
                            <SettingRow label="选择商品" block>
                                <ProductTagField value={group} onChange={(patch) => props.onChange(patch)} />
                            </SettingRow>
                        ) : (
                            <SettingRow label="选择商品" block>
                                <ProductInfoSelect
                                    value={Array.isArray(group.pruductList) ? group.pruductList : []}
                                    onChange={(next) => props.onChange({ pruductList: next })}
                                    isMultiple
                                />
                            </SettingRow>
                        )}
                    </>
                );
            }} />
    );
}

export default function MixedProductDisplaySettings({ data, onChange }: Props) {
    const { t } = useI18n();
    const moduleColor = data?.moduleColor ?? {};
    const setColor = (patch: Patch) => onChange({ moduleColor: { ...moduleColor, ...patch } });
    const colorProps: Props = { data: moduleColor, onChange: setColor };

    const dailyTime: number[] = Array.isArray(data?.dailyTime) ? data.dailyTime : [];
    const timeContent: string[] = Array.isArray(data?.timeContent) ? data.timeContent : [];
    const setTimeContent = (values: string[]) => {
        const order = ["时", "分", "秒"];
        onChange({ timeContent: [...values].sort((x, y) => order.indexOf(x) - order.indexOf(y)) });
    };

    return (
        <div className="h5-editor-settings-body">
            <SettingsTabs tabs={["商品", "展示", "配色", "边距"]}>
                <>
                    <GroupEditor data={data} onChange={onChange} />
                    <SettingGroup title="右侧装饰">
                        <SinglePicField data={data} onChange={onChange} field="rightPic" label="图片" />
                        <p className="ad-hint">建议宽度不超过 200 px，高度 48 px</p>
                    </SettingGroup>
                </>
                <>
                    <SettingGroup title="倒计时设置">
                        <RadioRowField data={data} onChange={onChange} field="showCountdown" label="倒计时" options={SHOW_OPTIONS} />
                        {Number(data?.showCountdown) === 1 ? (
                            <RadioRowField
                                data={data}
                                onChange={onChange}
                                field="countdownType"
                                label="倒计时类型"
                                options={[
                                    { value: "dailyCycle", label: "每日循环" },
                                    { value: "specifyTime", label: "指定时间" }
                                ]}
                            />
                        ) : null}
                        {data?.countdownType === "dailyCycle" && Number(data?.showCountdown) === 1 ? (
                            <SettingRow label="每日活动开始时间" block>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <TimePicker
                                        format="HH:mm"
                                        value={dailyTime[0] ? new Date(dailyTime[0]) : undefined}
                                        style={{ width: 108 }}
                                        onChange={(_time, timeString) => { if (timeString) onChange({ dailyTime: [fromTimeValue(dailyTime[0], String(timeString)), dailyTime[1] ?? 0] }); }}
                                    />
                                    <span>{t("至")}</span>
                                    <TimePicker
                                        format="HH:mm"
                                        value={dailyTime[1] ? new Date(dailyTime[1]) : undefined}
                                        style={{ width: 108 }}
                                        onChange={(_time, timeString) => { if (timeString) onChange({ dailyTime: [dailyTime[0] ?? 0, fromTimeValue(dailyTime[1], String(timeString))] }); }}
                                    />
                                </div>
                            </SettingRow>
                        ) : null}
                        {data?.countdownType === "specifyTime" && Number(data?.showCountdown) === 1 ? (
                            <SettingRow label="每日活动开始时间" block>
                                <DatePicker
                                    type="dateTime"
                                    format="yyyy-MM-dd HH:mm"
                                    value={data?.specifyTime ? new Date(Number(data.specifyTime)) : undefined}
                                    style={{ width: 240, maxWidth: "100%" }}
                                    onChange={(date) => onChange({ specifyTime: date ? new Date(date as Date).getTime() : 0 })}
                                />
                            </SettingRow>
                        ) : null}
                        {Number(data?.showCountdown) === 1 ? (
                            <SettingRow label="选择显示内容" block>
                                <CheckboxGroup value={timeContent} onChange={(v: any) => setTimeContent(v as string[])}>
                                    <Checkbox value="时">{t("时")}</Checkbox>
                                    <Checkbox value="分">{t("分")}</Checkbox>
                                    <Checkbox value="秒">{t("秒")}</Checkbox>
                                </CheckboxGroup>
                            </SettingRow>
                        ) : null}
                    </SettingGroup>
                    <SettingGroup title="参数设置">
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="picScale"
                            label="图片比例"
                            options={[
                                { value: "3:2", label: "3:2" },
                                { value: "1:1", label: "1:1" },
                                { value: "3:4", label: "3:4" },
                                { value: "16:9", label: "16:9" }
                            ]}
                        />
                        <PicFillTypeField data={data} onChange={onChange} field="picFillType" label="图片填充" />
                        <RangeField data={data} onChange={onChange} field="productRadius" label="商品圆角" max={40} />
                        <RadioRowField
                            data={data}
                            onChange={onChange}
                            field="morePosition"
                            label="更多链接占位"
                            options={[
                                { value: "top", label: "顶部标题区" },
                                { value: "auto", label: "标题+商品区" }
                            ]}
                        />
                    </SettingGroup>
                    <SettingGroup title="价格显示">
                        <RadioRowField data={data} onChange={onChange} field="showProductPrice" label="商品价格" options={SHOW_OPTIONS} />
                        {Number(data?.showProductPrice) === 1 ? (
                            <RadioRowField
                                data={data}
                                onChange={onChange}
                                field="priceWeight"
                                label="商品价格粗细"
                                options={[
                                    { value: 400, label: "常规体" },
                                    { value: 700, label: "加粗体" }
                                ]}
                            />
                        ) : null}
                        <RadioRowField data={data} onChange={onChange} field="crossedOutPrice" label="商品划线价" options={SHOW_OPTIONS} />
                    </SettingGroup>
                </>
                <>
                    <SettingGroup title="颜色设置">
                        <ColorField {...colorProps} field="titleColor" label="模块大标题颜色" resetValue="" />
                        <ColorField {...colorProps} field="sellingPointColor" label="卖点小标题颜色" resetValue="" />
                        <ColorField {...colorProps} field="countdownBackgroundColor" label="倒计时背景颜色" resetValue="" />
                        <ColorField {...colorProps} field="countdownColor" label="倒计时数字颜色" resetValue="" />
                    </SettingGroup>
                    <SettingGroup title="价格与分割线">
                        <ColorField {...colorProps} field="priceBackgroundColor" label="价格背景颜色" resetValue="" />
                        <ColorField {...colorProps} field="priceColor" label="商品价格颜色" resetValue="" />
                        <ColorField {...colorProps} field="crossedOutPriceColor" label="商品划线价颜色" resetValue="" />
                        <ColorField {...colorProps} field="lineColor" label="中间分割线颜色" resetValue="" />
                    </SettingGroup>
                </>
                <>
                    <ExtensionStyleSettings data={data} onChange={onChange} type="mixedProductDisplay" />
                </>
            </SettingsTabs>
        </div>
    );
}
