/**
 * 顶栏授权徽标（我方新增，对接授权中心 auth.recy.cc 的判定）。
 *
 * 数据来自后端 `GET /adminapi/license/status`（经 `src/license.ts` 归一化）：
 * - 已授权：绿色「已授权 · 商业版 / 企业版」；
 * - 未授权（含已过期）：红色「未授权」，弹窗提示「本系统尚未获得授权，请联系授权方」；
 * - 待确认（从未成功上报 / 状态口不可达）：灰色「授权状态待确认」。
 *
 * 状态由 AdminLayout 统一拉取后经 props 传入（与菜单版本控制共用同一份
 * 状态）；无 props 时组件自行拉取兜底。fail-soft：拉取失败只显示灰色
 * 待确认，绝不报错弹窗、绝不影响顶栏其余功能。
 *
 * 注：与原版授权码桩（旧 `/setting/licensed/index`）无关——旧徽标逻辑
 * （有授权码才显示图标）已被本组件取代，旧接口保留给「授权信息」页。
 *
 * 2026-12-09：弹窗样式现代化重设计（状态头 + 明细卡 + 实例标识块），
 * 字段、显示条件与判定口径不变。
 * 2026-12-09 续修：弹窗加 licensed-modal-shell 类（内容限高 + 正文区滚动，
 * 防底部实例标识被裁）；全站弹窗垂直居中由 styles.css 全局规则统一处理。
 */

import { useEffect, useState } from 'react';
import { Modal, Progress, Tag, Typography } from '@douyinfe/semi-ui';
import { IconSafe } from '@douyinfe/semi-icons';
import {
  fetchLicenseStatus,
  licenseRank,
  type LicenseStatus,
} from '../license';
import { useI18n } from '../i18n';

const { Text } = Typography;

const TIER_NAME: Record<string, string> = {
  commercial: '商业版',
  enterprise: '企业版',
};

/** 距到期时间的天数（向上取整）；无法解析时返回 null，仅用于展示。 */
function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const ts = Date.parse(dateStr.replace(' ', 'T'));
  if (Number.isNaN(ts)) return null;
  return Math.ceil((ts - Date.now()) / 86400000);
}

export default function LicensedBadge({ status: statusProp }: { status?: LicenseStatus }) {
  const { t } = useI18n();
  const [selfStatus, setSelfStatus] = useState<LicenseStatus | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (statusProp) return;
    let alive = true;
    void fetchLicenseStatus().then((status) => {
      if (alive) setSelfStatus(status);
    });
    return () => {
      alive = false;
    };
  }, [statusProp]);

  const status = statusProp ?? selfStatus;
  if (!status) return null;

  const rank = licenseRank(status);
  const isAuthorized = rank > 0;
  const isUnknown = status.status === 'unknown';
  const color = isAuthorized ? 'green' : isUnknown ? 'grey' : 'red';
  const label = isAuthorized
    ? `${t('已授权')} · ${t(TIER_NAME[status.tier ?? ''] ?? '')}`
    : isUnknown
      ? t('授权状态待确认')
      : t('未授权');
  const days = isAuthorized ? daysUntil(status.expiresAt) : null;
  const quotaPercent =
    status.subdomainsUsed != null && status.subdomainLimit != null && status.subdomainLimit > 0
      ? Math.min(100, Math.round((status.subdomainsUsed / status.subdomainLimit) * 100))
      : null;

  return (
    <>
      <button
        type="button"
        className={`topbar-icon-btn licensed-topbar-btn is-${color}`}
        title={`${t('授权信息')} · ${label}`}
        aria-label={t('授权信息')}
        onClick={() => setVisible(true)}
      >
        <IconSafe style={{ fontSize: 22 }} />
      </button>
      <Modal title={t('授权信息')} visible={visible} onCancel={() => setVisible(false)} footer={null} width={520} className="licensed-modal-shell">
        <div className="licensed-modal">
          <div className={`licensed-hero licensed-hero--${color}`}>
            <div className="licensed-hero__icon">
              <IconSafe size="extra-large" />
            </div>
            <div className="licensed-hero__main">
              <div className="licensed-hero__title">{label}</div>
              <div className="licensed-hero__sub">
                {isAuthorized
                  ? `${t('到期时间')}：${status.expiresAt || '-'}`
                  : isUnknown
                    ? t('尚未完成首次授权校验，状态待确认')
                    : t('本系统尚未获得授权，请联系授权方')}
              </div>
            </div>
            {days != null && days >= 0 && (
              <div className="licensed-hero__days">
                <div className="licensed-hero__days-num">{days}</div>
                <div className="licensed-hero__days-label">{t('剩余天数')}</div>
              </div>
            )}
            {status.expired && (
              <Tag color="red" size="large">
                {t('已过期')}
              </Tag>
            )}
          </div>

          <div className="licensed-card">
            <div className="licensed-row">
              <span className="licensed-row__label">{t('授权状态')}</span>
              <span className="licensed-row__value">
                <span className={`licensed-dot licensed-dot--${color}`} />
                {label}
              </span>
            </div>
            {status.expired && (
              <div className="licensed-row">
                <span className="licensed-row__label">{t('到期状态')}</span>
                <span className="licensed-row__value licensed-row__value--danger">{t('已过期')}</span>
              </div>
            )}
            <div className="licensed-row">
              <span className="licensed-row__label">{t('到期时间')}</span>
              <span className="licensed-row__value">{status.expiresAt || '-'}</span>
            </div>
            {status.tier === 'enterprise' && (
              <>
                <div className="licensed-row">
                  <span className="licensed-row__label">{t('子域名额度')}</span>
                  <span className="licensed-row__value">
                    {status.subdomainsUsed ?? '-'} / {status.subdomainLimit ?? '-'}
                  </span>
                </div>
                {quotaPercent != null && (
                  <div className="licensed-row__extra">
                    <Progress percent={quotaPercent} size="small" showInfo={false} />
                  </div>
                )}
              </>
            )}
            <div className="licensed-row">
              <span className="licensed-row__label">{t('校验时间')}</span>
              <span className="licensed-row__value">{status.checkedAt || '-'}</span>
            </div>
          </div>

          <div className="licensed-key">
            <div className="licensed-key__label">{t('实例标识')}</div>
            <div className="licensed-key__box">
              <Text copyable={status.instanceKey ? { content: status.instanceKey } : false}>
                {status.instanceKey || '-'}
              </Text>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
