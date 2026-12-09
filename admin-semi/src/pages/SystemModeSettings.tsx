import type { ReactNode } from 'react';
import { Card, Radio, Space, Typography } from '@douyinfe/semi-ui';
import { useI18n } from '../i18n';
import { cacheSystemMode, normalizeSystemMode, type SystemMode } from '../systemMode';
import AutoConfigPage, {
  type ConfigRendererContext,
} from './AutoConfigPage';

const { Text } = Typography;

/**
 * 系统模式设置（设置 → 商城设置 → 系统模式）—— 我方新增，原版无此设置。
 *
 * 照 BuyStyleSettings 形态：配置存后端 config code `systemMode`，
 * 后台读 GET /setting/config/systemModeSettings、写 POST /setting/config/saveSystemMode，
 * 前台通过 GET /api/common/config/systemMode 读取。默认 all（全功能），
 * 门控只做入口/菜单渲染层隐藏，不删数据、不拦直达链接（见 system-mode-design.md）。
 *
 * 已按样式收敛规范 A2 转 AutoConfigPage 引擎 def：原页保存提交
 * 单字段全量对象 { mode }，与引擎「保存提交 values 全量」语义等价。
 * 三个模式选项各带说明文案，引擎 options 控件放不下逐项说明，
 * 故 mode 字段由下方 renderer 复刻原选项卡（单选 + 标题 + 说明）；
 * 回读归一化在 renderer 内走 normalizeSystemMode（与原页一致），
 * 保存成功后的本地缓存同步 cacheSystemMode 走引擎 onSaved 复刻。
 */

const MODE_OPTIONS: Array<{ value: SystemMode; label: string; desc: string }> = [
  {
    value: 'all',
    label: '全功能',
    desc: '商城与礼品卡功能全部开启（默认）。存量部署升级后行为与现状完全一致。',
  },
  {
    value: 'giftcard',
    label: '礼品卡系统',
    desc: '以购卡、兑换、我的礼品卡与福利商品为一级入口；秒杀、拼团、优惠券等普通商城营销入口收起。已发出的礼品卡仍可兑换、抵扣。',
  },
  {
    value: 'mall',
    label: '商城系统',
    desc: '普通商城形态：礼品卡整体收起（无购卡、无兑换入口、无结算抵扣区，后台隐藏礼品卡菜单）。已有订单与已发卡的直达处理不受影响。',
  },
];

/** 模式选项卡：与原页逐项一致（整卡可点、选中态走主题令牌色、单选钮 + 标题 + 说明）。 */
function SystemModeOptions({ values, update }: ConfigRendererContext) {
  const { t } = useI18n();
  const mode = normalizeSystemMode(values as Record<string, unknown>);
  return (
    <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
      {MODE_OPTIONS.map((opt) => {
        const selected = mode === opt.value;
        return (
          <div key={opt.value} style={{ width: '100%' }} onClick={() => update('mode', opt.value)}>
            <Card
              style={{
                width: '100%',
                cursor: 'pointer',
                borderColor: selected ? 'var(--semi-color-primary)' : undefined,
                background: selected ? 'var(--semi-color-primary-light-default)' : undefined,
              }}
            >
              <Space align="start" spacing={10}>
                <Radio checked={selected} value={opt.value} onChange={() => update('mode', opt.value)} />
                <div style={{ display: 'grid', gap: 4 }}>
                  <Text strong>
                    {t(opt.label)}
                    {opt.value === 'all' ? <Text type="tertiary">（{t('默认')}）</Text> : null}
                  </Text>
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
  title: '系统模式',
  getApi: '/setting/config/systemModeSettings',
  saveApi: '/setting/config/saveSystemMode',
  sections: [{ title: '系统模式', fields: ['mode'] }],
  labels: {
    mode: '系统模式',
  },
  fieldHelp: {
    mode: '说明：切换模式只隐藏对应入口与菜单，不删除、不修改任何业务数据；切回「全功能」即原样恢复。已发出的礼品卡在任何模式下仍可兑换与结算抵扣。',
  },
  defaults: {
    mode: 'all',
  },
  renderers: {
    mode: (context) => <SystemModeOptions {...context} />,
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，fieldHelp 需在页面侧翻译。 */
const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function SystemModeSettings() {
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
        // 同步本地缓存，后台菜单门控刷新后即按新模式渲染
        cacheSystemMode(normalizeSystemMode(values as Record<string, unknown>));
      }}
    />
  );
}
