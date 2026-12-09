import { useI18n } from '../i18n';
import AutoConfigPage, {
  type ConfigControlType,
  type ConfigNumberLimit,
} from './AutoConfigPage';

/**
 * 账号安全（设置 → 商城设置 → 账号安全）。我方新增（论坛 B 类第 6 项，
 * 用户 2026-11-21 拍板）。
 *
 * 密码登录失败计数与临时锁定：按账号计数（会员端 + 后台端，作用域
 * 分开），在「锁定时长」窗口内失败达到「最大失败次数」即锁定账号
 * 对应时长；锁定期间密码登录直接拒绝并提示剩余时间，登录成功清零
 * 计数，锁定到期自动解除。短信/验证码登录不计入、也不受锁定影响
 * （手机号本人仍可验证码登录）。配置存后端 config code
 * `accountSecurity`，登录链实时读取生效。
 *
 * 已按样式收敛规范 A2 转 AutoConfigPage 引擎 def：原页 GET 后以
 * { ...DEFAULT_CFG, ...res } 合并、保存提交 cfg 全量对象，与引擎
 * 「defaults 合并回读值、保存提交 values 全量」语义逐项等价。
 */
const def: {
  title: string;
  getApi: string;
  saveApi: string;
  sections: Array<{ title: string; fields: string[] }>;
  labels: Record<string, string>;
  controls: Record<string, ConfigControlType>;
  fieldHelp: Record<string, string>;
  numberLimits: Record<string, ConfigNumberLimit>;
  defaults: Record<string, unknown>;
} = {
  title: '账号安全',
  getApi: '/setting/config/accountSecuritySettings',
  saveApi: '/setting/config/saveAccountSecurity',
  sections: [
    { title: '账号安全', fields: ['enabled', 'maxFailures', 'lockMinutes'] },
  ],
  labels: {
    enabled: '启用登录失败锁定',
    maxFailures: '最大失败次数',
    lockMinutes: '锁定时长（分钟）',
  },
  controls: {
    enabled: 'switch',
  },
  fieldHelp: {
    enabled: '关闭后不再统计失败次数，已锁定的账号在到期前仍保持锁定（可手动解锁）',
    maxFailures: '在锁定时长窗口内，密码登录连续失败达到该次数即锁定',
    lockMinutes:
      '同时作为失败计数窗口；到期后自动解除锁定。说明：锁定按账号维度生效（会员端与后台端分别计数），不封禁 IP，避免共享网络出口误伤；短信/验证码登录不计入失败次数，锁定期间仍可使用；登录成功会清零失败计数。会员被锁定后可在「会员详情 → 登录安全」中查看状态并手动解除。',
  },
  numberLimits: {
    maxFailures: { min: 1, max: 20, precision: 0 },
    lockMinutes: { min: 1, max: 1440, precision: 0 },
  },
  defaults: {
    enabled: true,
    maxFailures: 5,
    lockMinutes: 15,
  },
};

/** AutoConfigPage 只对 labels/sections 做 t()，fieldHelp 需在页面侧翻译。 */
const translateMap = (
  source: Record<string, string>,
  t: (key: string, params?: Record<string, string | number>) => string,
) =>
  Object.fromEntries(Object.entries(source).map(([key, value]): [string, string] => [key, t(value)]));

export default function AccountSecuritySettings() {
  const { t } = useI18n();
  return (
    <AutoConfigPage
      title={def.title}
      getApi={def.getApi}
      saveApi={def.saveApi}
      sections={def.sections}
      labels={def.labels}
      controls={def.controls}
      fieldHelp={translateMap(def.fieldHelp, t)}
      numberLimits={def.numberLimits}
      defaults={def.defaults}
    />
  );
}
