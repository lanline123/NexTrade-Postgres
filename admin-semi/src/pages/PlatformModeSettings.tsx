import type { ReactNode } from 'react';
import { Card, Radio, Space, Typography } from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import {
  cachePlatformMode,
  normalizePlatformMode,
  type FundMode,
  type PlatformMode,
} from '../platformMode';
import AutoConfigPage, { type ConfigRendererContext } from './AutoConfigPage';

const { Text } = Typography;

/**
 * 平台经营/资金模式设置（设置 → 商城设置 → 平台模式）—— 原版有·v6.0.1。
 * 配置存后端 config code `platformModeSettings`，照 SystemModeSettings 形态。
 * 默认 operate + store_balance = 现行行为；切换不回溯存量订单
 * （资金按订单支付时快照走，见后端 platform_mode 文件头）。
 */

const MODE_OPTIONS: Array<{ value: PlatformMode; label: string; desc: string }> = [
  {
    value: 'operate',
    label: '经营模式',
    desc: '平台自营经营面全开（默认）。存量部署升级后行为与现状完全一致。',
  },
  {
    value: 'govern',
    label: '治理模式',
    desc: '平台只做治理：批发商品、询价、代客下单、周期购、客服设置等经营菜单隐藏，商品/订单/营销面按只读口径管理。切回经营模式即恢复。',
  },
];

const FUND_OPTIONS: Array<{ value: FundMode; label: string; desc: string }> = [
  {
    value: 'store_balance',
    label: '门店入账',
    desc: '门店订单结算入店铺余额，门店可提现（默认，现行行为）。',
  },
  {
    value: 'headquarters',
    label: '总部统收',
    desc: '切换后新支付的门店订单资金归平台代收，门店只看经营账单、不入余额、不能新建提现；切换前已支付订单仍按门店入账结算，不回溯。',
  },
];

function OptionCards<T extends string>({
  options,
  value,
  onPick,
}: {
  options: Array<{ value: T; label: string; desc: string }>;
  value: T;
  onPick: (v: T) => void;
}) {
  const { t } = useI18n();
  return (
    <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
      {options.map((opt) => {
        const selected = value === opt.value;
        return (
          <div key={opt.value} style={{ width: '100%' }} onClick={() => onPick(opt.value)}>
            <Card
              style={{
                width: '100%',
                cursor: 'pointer',
                borderColor: selected ? 'var(--semi-color-primary)' : undefined,
                background: selected ? 'var(--semi-color-primary-light-default)' : undefined,
              }}
            >
              <Space align="start" spacing={10}>
                <Radio checked={selected} value={opt.value} onChange={() => onPick(opt.value)} />
                <div style={{ display: 'grid', gap: 4 }}>
                  <Text strong>{t(opt.label)}</Text>
                  <Text type="tertiary">{t(opt.desc)}</Text>
                </div>
              </Space>
            </Card>
          </div>
        );
      })}
    </Space>
  );
}

const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  fieldHelp: Record<string, string>;
  defaults: Record<string, unknown>;
  renderers: Record<string, (context: ConfigRendererContext) => ReactNode>;
} = {
  title: '平台模式',
  getApi: '/setting/config/platformModeSettings',
  saveApi: '/setting/config/savePlatformMode',
  sections: [
    { title: '经营模式', fields: ['mode'] },
    { title: '门店资金模式', fields: ['fundMode'] },
  ],
  labels: { mode: '经营模式', fundMode: '门店资金模式' },
  fieldHelp: {
    mode: '说明：治理模式只隐藏经营菜单入口，不删除业务数据；切回经营模式即原样恢复。',
    fundMode:
      '说明：资金模式按订单支付时快照生效，切换不回溯存量订单与已提交提现单；非门店商户、供应商与平台自营不受影响。',
  },
  defaults: { mode: 'operate', fundMode: 'store_balance' },
  renderers: {
    mode: ({ values, update }) => (
      <OptionCards
        options={MODE_OPTIONS}
        value={normalizePlatformMode(values).mode}
        onPick={(v) => update('mode', v)}
      />
    ),
    fundMode: ({ values, update }) => (
      <OptionCards
        options={FUND_OPTIONS}
        value={normalizePlatformMode(values).fundMode}
        onPick={(v) => update('fundMode', v)}
      />
    ),
  },
};

const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function PlatformModeSettings() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      fieldHelp={translateMap(def.fieldHelp, t)}
      defaults={def.defaults}
      renderers={def.renderers}
      onSaved={(values) => {
        cachePlatformMode(normalizePlatformMode(values as Record<string, unknown>));
      }}
    />
  );
}
