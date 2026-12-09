import type { ReactNode } from 'react';
import { InputNumber } from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import AutoConfigPage, {
  type ConfigControlType,
  type ConfigFieldRule,
  type ConfigRendererContext,
} from './AutoConfigPage';

/**
 * 买家取消退款（设置 → 商城设置 → 买家取消退款）。我方新增，
 * 论坛帖 347748，用户 2026-11-21 拍板口径。
 *
 * 已支付未发货的买家可在订单列表/详情自助「取消并退款」：
 * 生成来源为「买家取消」的退款申请，走既有财务退款链出款。
 * 配置存后端 config code `paidCancelRefund`：
 * - 主开关默认关：关时买家侧不出现入口，全站零行为变化；
 * - 小额免审（默认关）+ 免审金额上限：开启且退款额 ≤ 上限时
 *   申请自动通过、直达出款，记录上标明系统免审；
 * - 取消后进财务审核队列（默认开）：未命中免审时申请进财务
 *   审核队列，审核通过才出款；关闭时未命中免审也直接出款。
 *
 * 已按样式收敛规范 A2 转 AutoConfigPage 引擎 def：原页保存提交
 * 四字段全量对象，与引擎「保存提交 values 全量」语义等价。
 * smallExemptLimit 在原页是字符串字段、控件为 InputNumber
 * （显示 Number(值)、回写 String(值)），引擎对字符串值只会出文本框，
 * 故由下方 renderer 复刻该控件与回写类型；其禁用联动在 renderer 内
 * 按 values 自行判定（引擎 renderer 上下文不透传 disabled），其余
 * 两处禁用联动走 def.rules 的 disabledWhen。
 */

/** 免审金额上限：字符串字段 + InputNumber 控件，禁用条件与原页 limitDisabled 逐字一致。 */
function SmallExemptLimitInput({ values, update }: ConfigRendererContext) {
  const disabled = !values.enabled || !values.smallExemptEnabled;
  return (
    <InputNumber
      value={Number(values.smallExemptLimit) || 0}
      min={0}
      precision={2}
      disabled={disabled}
      style={{ width: 220 }}
      onChange={(v) => update('smallExemptLimit', v == null ? '0' : String(v))}
    />
  );
}

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  controls: Record<string, ConfigControlType>;
  rules: Record<string, ConfigFieldRule>;
  fieldHelp: Record<string, string>;
  defaults: Record<string, unknown>;
  renderers: Record<string, (context: ConfigRendererContext) => ReactNode>;
} = {
  title: '买家取消退款',
  getApi: '/setting/config/paidCancelRefundSettings',
  saveApi: '/setting/config/savePaidCancelRefund',
  sections: [
    {
      title: '买家取消退款',
      fields: ['enabled', 'smallExemptEnabled', 'smallExemptLimit', 'financeAuditEnabled'],
    },
  ],
  labels: {
    enabled: '已付未发货买家可取消退款',
    smallExemptEnabled: '小额免审',
    smallExemptLimit: '免审金额上限（元）',
    financeAuditEnabled: '取消后进财务审核队列',
  },
  controls: {
    enabled: 'switch',
    smallExemptEnabled: 'switch',
    financeAuditEnabled: 'switch',
  },
  rules: {
    smallExemptEnabled: { disabledWhen: { field: 'enabled', equals: false } },
    financeAuditEnabled: { disabledWhen: { field: 'enabled', equals: false } },
  },
  fieldHelp: {
    enabled:
      '已支付未发货的买家可自助取消订单并退款，退款走财务退款链出款（来源标记为「买家取消」）。已发货订单仍走售后通道。默认关闭。开启后买家订单列表/详情出现「取消并退款」入口；关闭时全站无此入口。',
    smallExemptEnabled: '开启后，退款金额不超过免审上限的申请自动通过、直接出款，退款记录标明系统免审。',
    smallExemptLimit: '填 0 表示不设免审（即使开启小额免审也不会命中）。',
    financeAuditEnabled:
      '默认开启。未命中小额免审的申请进入财务审核队列，审核通过后才出款；关闭后未命中免审的申请也直接出款。',
  },
  defaults: {
    enabled: false,
    smallExemptEnabled: false,
    smallExemptLimit: '0',
    financeAuditEnabled: true,
  },
  renderers: {
    smallExemptLimit: (context) => <SmallExemptLimitInput {...context} />,
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，fieldHelp 需在页面侧翻译。 */
const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function PaidCancelRefundSettings() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      controls={def.controls}
      rules={def.rules}
      fieldHelp={translateMap(def.fieldHelp, t)}
      defaults={def.defaults}
      renderers={def.renderers}
    />
  );
}
