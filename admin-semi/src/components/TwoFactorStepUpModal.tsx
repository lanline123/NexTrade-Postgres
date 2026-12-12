/**
 * 双因素二次验证弹窗（原版有 · v6.0.1，对应 v6 admin StepUpModal）。
 * 挂载后向 api 层注册 handler：敏感接口回 5010 时弹出，收集动态码/
 * 备用码后由 api 层换取 step-up 凭证并自动重试原请求一次。
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal, Radio, Space, Toast } from '@douyinfe/semi-ui';
import { setStepUpHandler } from '../api';
import { useI18n } from '../i18n';

type Resolver = (value: { code: string; codeType: 'totp' | 'backup' } | null) => void;

export default function TwoFactorStepUpModal() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [codeType, setCodeType] = useState<'totp' | 'backup'>('totp');
  const resolver = useRef<Resolver | null>(null);

  useEffect(() => {
    setStepUpHandler(
      () =>
        new Promise((resolve) => {
          resolver.current = resolve;
          setCode('');
          setCodeType('totp');
          setVisible(true);
        }),
    );
    return () => setStepUpHandler(null);
  }, []);

  const finish = (value: { code: string; codeType: 'totp' | 'backup' } | null) => {
    setVisible(false);
    setCode('');
    resolver.current?.(value);
    resolver.current = null;
  };

  const submit = () => {
    const trimmed = code.trim();
    if (!trimmed) {
      Toast.warning({ content: t('请输入验证码') });
      return;
    }
    finish({ code: trimmed, codeType });
  };

  return (
    <Modal
      title={t('两步验证')}
      visible={visible}
      onCancel={() => finish(null)}
      width={420}
      footer={
        <Space>
          <Button onClick={() => finish(null)}>{t('取消')}</Button>
          <Button theme="solid" type="primary" onClick={submit}>
            {t('验证')}
          </Button>
        </Space>
      }
    >
      <p style={{ marginTop: 0 }}>{t('该操作需要二次验证，请输入验证器动态码或备用码。')}</p>
      <Radio.Group
        value={codeType}
        onChange={(event) => setCodeType(event.target.value as 'totp' | 'backup')}
        style={{ marginBottom: 12 }}
      >
        <Radio value="totp">{t('动态码')}</Radio>
        <Radio value="backup">{t('备用码')}</Radio>
      </Radio.Group>
      <Input
        value={code}
        onChange={setCode}
        placeholder={codeType === 'totp' ? t('6 位动态码') : t('备用码（XXXXX-XXXXX）')}
        maxLength={codeType === 'totp' ? 6 : 11}
        onEnterPress={submit}
        autoFocus
      />
    </Modal>
  );
}
