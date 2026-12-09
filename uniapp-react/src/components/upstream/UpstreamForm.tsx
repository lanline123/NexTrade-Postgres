import { View, Text, Input } from "@tarojs/components";
import { emptyRow, formRows, type UpstreamFormSchema, type UpstreamFormValues } from "@/api/upstream";
import { t } from "@/utils/i18n";
import "./UpstreamForm.scss";

/**
 * 上游 buff 规格表单（我方新增）：按 formSchema 渲染，multiRow 可增删行。
 * H5 结算页与履约链接页共用；受控组件，值形状与 upstreamForms[].values 一致。
 */
export default function UpstreamForm({
    schema,
    values,
    onChange
}: {
    schema: UpstreamFormSchema;
    values: UpstreamFormValues;
    onChange: (next: UpstreamFormValues) => void;
}) {
    const rows = formRows(values, schema);

    const emit = (nextRows: Array<Record<string, any>>) => {
        onChange(schema.multiRow ? { rows: nextRows } : nextRows[0] || emptyRow(schema));
    };

    const setCell = (rowIndex: number, key: string, value: string) => {
        emit(rows.map((row, i) => (i === rowIndex ? { ...row, [key]: value } : row)));
    };

    return (
        <View className="upstream-form">
            {rows.map((row, rowIndex) => (
                <View className={schema.multiRow ? "upstream-form__group" : undefined} key={rowIndex}>
                    {schema.multiRow ? (
                        <View className="upstream-form__group-head">
                            <Text className="upstream-form__group-title">
                                {t("第{0}组", { 0: rowIndex + 1 })}
                            </Text>
                            {rows.length > 1 ? (
                                <Text
                                    className="upstream-form__del"
                                    onClick={() => emit(rows.filter((_, i) => i !== rowIndex))}
                                >
                                    {t("删除本组")}
                                </Text>
                            ) : null}
                        </View>
                    ) : null}
                    {schema.fields.map((field) => (
                        <View className="upstream-form__row" key={field.key}>
                            <Text className="upstream-form__label">
                                {field.required ? <Text className="upstream-form__req">*</Text> : null}
                                {field.label}
                            </Text>
                            <Input
                                className="upstream-form__input"
                                type={field.type === "number" ? "number" : "text"}
                                value={String(row?.[field.key] ?? "")}
                                placeholder={t("请输入{0}", { 0: field.label })}
                                onInput={(e) => setCell(rowIndex, field.key, String(e.detail.value ?? ""))}
                            />
                            {field.type === "number" && (field.min !== undefined || field.max !== undefined) ? (
                                <Text className="upstream-form__hint">
                                    {field.min !== undefined ? `${t("最小")} ${field.min}` : ""}
                                    {field.min !== undefined && field.max !== undefined ? " · " : ""}
                                    {field.max !== undefined ? `${t("最大")} ${field.max}` : ""}
                                </Text>
                            ) : null}
                        </View>
                    ))}
                </View>
            ))}
            {schema.multiRow ? (
                <View className="upstream-form__add" onClick={() => emit([...rows, emptyRow(schema)])}>
                    <Text>+ {t("添加一组")}</Text>
                </View>
            ) : null}
        </View>
    );
}
