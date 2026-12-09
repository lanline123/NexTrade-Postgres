'use client';

/**
 * 上游 buff 规格表单（我方新增）：按 formSchema 渲染，multiRow 可增删行。
 * PC 结算页与履约链接页共用；受控组件，值形状与 upstreamForms[].values 一致
 * （单行 = 字段对象，multiRow = { rows: [...] }）。
 */
import type { UpstreamFormSchema, UpstreamFormValues } from '@/lib/upstream';
import { emptyRow, formRows } from '@/lib/upstream';

export default function UpstreamForm({
  schema,
  values,
  onChange,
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
    const next = rows.map((row, i) => (i === rowIndex ? { ...row, [key]: value } : row));
    emit(next);
  };

  return (
    <div className="upstream-form">
      {rows.map((row, rowIndex) => (
        <div
          key={rowIndex}
          style={{
            border: schema.multiRow ? '1px solid var(--semi-color-border, #e8e8e8)' : undefined,
            borderRadius: 6,
            padding: schema.multiRow ? '10px 12px' : undefined,
            marginBottom: schema.multiRow ? 10 : undefined,
          }}
        >
          {schema.multiRow ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 13, color: '#666' }}>第 {rowIndex + 1} 组</span>
              {rows.length > 1 ? (
                <button
                  type="button"
                  style={{ fontSize: 12, cursor: 'pointer', border: 'none', background: 'none', color: '#c0392b' }}
                  onClick={() => emit(rows.filter((_, i) => i !== rowIndex))}
                >
                  删除本组
                </button>
              ) : null}
            </div>
          ) : null}
          {schema.fields.map((field) => (
            <div key={field.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <label style={{ width: 90, flexShrink: 0, fontSize: 13 }}>
                {field.required ? <span style={{ color: '#c0392b' }}>*</span> : null}
                {field.label}
              </label>
              <input
                type={field.type === 'number' ? 'number' : 'text'}
                min={field.type === 'number' ? field.min : undefined}
                max={field.type === 'number' ? field.max : undefined}
                value={String(row?.[field.key] ?? '')}
                placeholder={`请输入${field.label}`}
                onChange={(event) => setCell(rowIndex, field.key, event.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 30,
                  padding: '0 8px',
                  fontSize: 13,
                  border: '1px solid var(--semi-color-border, #d9d9d9)',
                  borderRadius: 6,
                }}
              />
              {field.type === 'number' && (field.min !== undefined || field.max !== undefined) ? (
                <span style={{ fontSize: 12, color: '#999', flexShrink: 0 }}>
                  {field.min !== undefined ? `最小 ${field.min}` : ''}
                  {field.min !== undefined && field.max !== undefined ? ' · ' : ''}
                  {field.max !== undefined ? `最大 ${field.max}` : ''}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ))}
      {schema.multiRow ? (
        <button
          type="button"
          style={{
            padding: '4px 14px',
            fontSize: 13,
            cursor: 'pointer',
            borderRadius: 6,
            border: '1px dashed var(--semi-color-border, #d9d9d9)',
            background: 'var(--semi-color-bg-2, #fff)',
          }}
          onClick={() => emit([...rows, emptyRow(schema)])}
        >
          + 添加一组
        </button>
      ) : null}
    </div>
  );
}
