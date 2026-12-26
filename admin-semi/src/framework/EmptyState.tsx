import type { ReactNode } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { IconAlertCircle, IconFilter, IconInbox, IconRefresh } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';

/**
 * 空态标准件（样式收敛 P1-10）：全站空态统一走这里，不再各页散写
 * Semi <Empty> 或手写 div。三态语义沿用 ListPage 既有口径：
 * - empty：暂无数据（默认文案「暂无数据」，可用 title 覆盖为业务文案）
 * - filtered：筛选无结果，带「清空筛选」动作（onAction 必传）
 * - error：加载失败，带「重试」动作（onAction 必传，description 放错误详情）
 * 文案传入已翻译字符串；默认文案在本件内走 i18n。
 */
export interface EmptyStateProps {
  variant?: 'empty' | 'filtered' | 'error';
  /** 主文案（已翻译）；不传按 variant 取默认文案。 */
  title?: ReactNode;
  /** 次级说明（已翻译），如错误详情。 */
  description?: ReactNode;
  /** 动作按钮文案（已翻译）；filtered/error 不传时取默认「清空筛选」/「重试」。 */
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({ variant = 'empty', title, description, actionLabel, onAction }: EmptyStateProps) {
  const { t } = useI18n();
  const StateIcon = variant === 'error' ? IconAlertCircle : variant === 'filtered' ? IconFilter : IconInbox;
  const heading =
    title ??
    (variant === 'error' ? t('加载失败') : variant === 'filtered' ? t('未找到符合条件的数据') : t('暂无数据'));
  const detail = description ?? (variant === 'filtered' ? t('请调整搜索词或筛选条件后再试。') : undefined);
  const label = actionLabel ?? (variant === 'error' ? t('重试') : variant === 'filtered' ? t('清空筛选') : undefined);
  return (
    <div className={`framework-empty is-${variant}`} role="status">
      <span className="framework-empty-symbol" aria-hidden="true"><StateIcon size="extra-large" /></span>
      <strong>{heading}</strong>
      {detail && <div className="framework-empty-description">{detail}</div>}
      {onAction && label ? (
        <Button type="primary" theme="light" icon={variant === 'error' ? <IconRefresh /> : undefined} onClick={onAction}>
          {label}
        </Button>
      ) : null}
    </div>
  );
}
