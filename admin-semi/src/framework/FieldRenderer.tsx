import { useEffect, useState } from 'react';
import { Button, Form, Switch } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import type { FieldConfig, OptionItem } from './types';

interface FieldRendererProps {
  config: FieldConfig;
  formApi: any;
  values: Record<string, any>;
  mode: 'create' | 'edit';
  inputWidth?: number;
}

function RemoteSelect({
  config,
  common,
}: {
  config: FieldConfig;
  common: Record<string, any>;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [options, setOptions] = useState<OptionItem[]>(config.options || []);

  useEffect(() => {
    if (!config.optionsApi) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    apiGet<any>(config.optionsApi, { page: 1, size: 200, ...config.optionsParams })
      .then((result) => {
        if (!alive) return;
        const list = Array.isArray(result) ? result : result?.records || result?.list || [];
        const labelKey = config.optionLabel || 'label';
        const valueKey = config.optionValue || 'value';
        setOptions(
          list.map((item: Record<string, any>) => ({
            label: String(item[labelKey] ?? item.name ?? item.label ?? ''),
            value: item[valueKey] ?? item.id ?? item.value,
          })),
        );
      })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => {
      alive = false;
    };
  }, [config.optionsApi, config.optionLabel, config.optionValue, config.optionsParams, retry]);

  return (
    <Form.Select
      {...(common as any)}
      multiple={config.multiple}
      loading={loading}
      showClear
      extraText={failed ? (
        <span className="field-load-error" role="alert">
          {t('选项加载失败')}
          <Button type="tertiary" theme="borderless" size="small" onClick={() => setRetry(n => n + 1)}>
            {t('重试')}
          </Button>
        </span>
      ) : config.extraText}
      filter
      optionList={options}
    />
  );
}

function SwitchField({
  config,
  formApi,
  values,
}: {
  config: FieldConfig;
  formApi: any;
  values: Record<string, any>;
}) {
  const { t } = useI18n();
  const normalize = (value: any) => value === true || Number(value) === 1;
  const [checked, setChecked] = useState(normalize(values[config.field]));

  useEffect(() => {
    setChecked(normalize(values[config.field]));
  }, [values[config.field]]);

  return (
    <div className="framework-switch-field">
      <label className="framework-custom-label">{config.label}</label>
      <div className="framework-switch-control">
        <Switch
          aria-label={config.label}
          checked={checked}
          disabled={config.disabled}
          onChange={(next) => {
            setChecked(next);
            formApi?.setValue(config.field, next ? 1 : 0);
          }}
        />
        <span className={checked ? 'framework-switch-on' : 'framework-switch-off'}>
          {checked ? config.checkedText || t('已开启') : config.uncheckedText || t('已关闭')}
        </span>
      </div>
    </div>
  );
}

export default function FieldRenderer({
  config,
  formApi,
  values,
  mode,
  inputWidth,
}: FieldRendererProps) {
  const { t } = useI18n();
  const width = config.width ?? config.inputWidth ?? inputWidth ?? 360;
  const required = config.required || config.requiredWhen?.(mode);
  const rules =
    config.rules ??
    (required ? [{ required: true, message: t('请填写{label}', { label: t(config.label) }) }] : undefined);
  const common = {
    field: config.field,
    label: config.label,
    placeholder: config.placeholder,
    disabled: config.disabled,
    rules,
    extraText: config.extraText,
    style: { width, maxWidth: '100%' },
  };

  if (config.type === 'custom' && config.render) {
    if (config.hideLabel) {
      return (
        <div className="framework-custom-field is-full">
          <div className="framework-custom-content is-full">
            {config.render({ formApi, values, mode })}
          </div>
        </div>
      );
    }
    return (
      <div className="framework-custom-field">
        <label className="framework-custom-label">{config.label}</label>
        <div className="framework-custom-content">{config.render({ formApi, values, mode })}</div>
      </div>
    );
  }

  switch (config.type) {
    case 'textarea':
      return <Form.TextArea {...common} autosize={{ minRows: 3, maxRows: 8 }} />;
    case 'number':
      return <Form.InputNumber {...common} min={0} />;
    case 'select':
      if (config.optionsApi) return <RemoteSelect config={config} common={common} />;
      return <Form.Select {...common} multiple={config.multiple} filter showClear optionList={config.options || []} />;
    case 'radio':
      return <Form.RadioGroup {...common} options={config.options || []} />;
    case 'checkbox':
      return (
        <Form.CheckboxGroup
          {...(common as any)}
          direction="horizontal"
          options={config.options || []}
        />
      );
    case 'switch':
      return <SwitchField config={config} formApi={formApi} values={values} />;
    case 'date':
      return <Form.DatePicker {...common} type="date" />;
    default:
      return <Form.Input {...common} />;
  }
}
