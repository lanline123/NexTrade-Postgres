import { Button, Select } from '@douyinfe/semi-ui';
import { IconList } from '@douyinfe/semi-icons';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import { confirmAction } from './confirm';

interface SettingsActionsProps {
  changes: number;
  saving: boolean;
  onRestore: () => void;
  onSave: () => void;
  children?: ReactNode;
  sections: Array<{ label: string; value: number }>;
  onJump: (section: number) => void;
}

export default function SettingsActions({
  changes, saving, onRestore, onSave, children, sections, onJump,
}: SettingsActionsProps) {
  const { t } = useI18n();
  return (
    <div className="settings-actions">
      {sections.length > 1 && (
        <Select
          className="settings-jump"
          prefix={<IconList />}
          aria-label={t('跳转到分区')}
          placeholder={t('跳转到分区')}
          optionList={sections}
          value=""
          onSelect={value => onJump(Number(value))}
        />
      )}
      <span className="settings-changes" role="status">
        {changes > 0 && t('{count} 项未保存', { count: changes })}
      </span>
      <div className="settings-buttons">
        {children}
        {changes > 0 && (
          <Button disabled={saving} type="tertiary" theme="outline" onClick={() => confirmAction({
            title: t('撤销本页修改？'),
            content: t('未保存的内容将恢复到上次保存的状态。'),
            okText: t('撤销修改'),
            onOk: onRestore,
          })}>{t('撤销修改')}</Button>
        )}
        <Button theme="solid" type="primary" loading={saving} onClick={onSave}>{t('保存')}</Button>
      </div>
    </div>
  );
}
