import type { ReactNode } from 'react';
import { IconAlertTriangle } from '@douyinfe/semi-icons';
import { Modal } from '@douyinfe/semi-ui';

/**
 * 确认弹窗标准件（样式收敛 P1-10）：删除/危险操作统一走 confirmDelete，
 * 一般确认走 confirmAction，不再各页手写 Modal.confirm 配置。
 * 文案由调用方传入已翻译字符串；ok/cancel 不传时保留 Semi 默认按钮文案，
 * 与存量 Modal.confirm 形态一致。onOk 可返回 Promise，弹窗按 Semi 口径
 * 等待其完成（失败时调用方自行 Toast，弹窗保持打开与存量行为一致）。
 */
export interface ConfirmActionOptions {
  title: ReactNode;
  content?: ReactNode;
  okText?: string;
  cancelText?: string;
  /** 危险操作：确认按钮走 danger 形态。confirmDelete 恒为 true。 */
  danger?: boolean;
  onOk: () => void | Promise<void>;
  onCancel?: () => void;
}

export function confirmAction({ title, content, okText, cancelText, danger, onOk, onCancel }: ConfirmActionOptions) {
  Modal.confirm({
    className: danger ? 'admin-confirm is-danger' : 'admin-confirm',
    width: 'min(420px, calc(100vw - 32px))',
    title,
    content,
    ...(okText ? { okText } : {}),
    ...(cancelText ? { cancelText } : {}),
    ...(danger ? {
      icon: <IconAlertTriangle style={{ color: 'var(--semi-color-danger)' }} />,
      okButtonProps: { type: 'danger' as const },
    } : {}),
    onOk,
    onCancel,
  });
}

export function confirmDelete(options: Omit<ConfirmActionOptions, 'danger'>) {
  confirmAction({ ...options, danger: true });
}
