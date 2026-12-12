'use client';

/**
 * 会员双因素认证（原版有 · v6.0.1，对应 v6 PC TwoFactorDialog +
 * StepUpDialog）：账户安全页绑定/解绑/备用码面板，以及敏感操作
 * 二次验证弹窗（apiPost 回 5010 时自动弹出并重试）。
 * 密钥与备用码只放内存，关闭弹窗即清空。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, Toast } from '@douyinfe/semi-ui';
import { setStepUpHandler } from '@/lib/client-api';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  regenerateBackupCodes,
  sendTwoFactorCode,
  setupTwoFactor,
  type TwoFactorCodeType,
  type TwoFactorSetup,
  type TwoFactorStatus,
} from '@/lib/two-factor';

type Resolver = (value: { code: string; codeType: TwoFactorCodeType } | null) => void;

/** 敏感操作二次验证弹窗：挂在会员段 layout，全会员中心共用。 */
export function TwoFactorStepUpModal() {
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [codeType, setCodeType] = useState<TwoFactorCodeType>('totp');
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

  const finish = (value: { code: string; codeType: TwoFactorCodeType } | null) => {
    setVisible(false);
    setCode('');
    resolver.current?.(value);
    resolver.current = null;
  };

  return (
    <Modal
      className="mp-security-dialog"
      title="两步验证"
      visible={visible}
      onCancel={() => finish(null)}
      footer={null}
    >
      <div className="security-form">
        <p>该操作需要二次验证，请输入验证器动态码或备用码。</p>
        <div style={{ display: 'flex', gap: 16 }}>
          <label>
            <input
              type="radio"
              checked={codeType === 'totp'}
              onChange={() => setCodeType('totp')}
            />{' '}
            动态码
          </label>
          <label>
            <input
              type="radio"
              checked={codeType === 'backup'}
              onChange={() => setCodeType('backup')}
            />{' '}
            备用码
          </label>
        </div>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder={codeType === 'totp' ? '6 位动态码' : '备用码（XXXXX-XXXXX）'}
          maxLength={codeType === 'totp' ? 6 : 11}
          autoComplete="one-time-code"
        />
        <Button
          theme="solid"
          type="primary"
          onClick={() => {
            if (!code.trim()) return Toast.warning({ content: '请输入验证码' });
            finish({ code: code.trim(), codeType });
          }}
        >
          验证
        </Button>
      </div>
    </Modal>
  );
}

/** 账户安全页两步验证区块（状态行由 SecurityClient 渲染时嵌入本面板）。 */
export default function TwoFactorPanel() {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [bindOpen, setBindOpen] = useState(false);
  const [method, setMethod] = useState<'password' | 'mobile' | 'email'>('password');
  const [password, setPassword] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [bindCode, setBindCode] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [action, setAction] = useState<'disable' | 'regenerate' | null>(null);
  const [actionCode, setActionCode] = useState('');
  const [actionCodeType, setActionCodeType] = useState<TwoFactorCodeType>('totp');
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      setStatus(await getTwoFactorStatus());
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!status || !status.featureEnabled) {
    return null;
  }

  const closeBind = () => {
    setBindOpen(false);
    setPassword('');
    setVerifyCode('');
    setSetup(null);
    setBindCode('');
    setShowSecret(false);
  };

  const startSetup = async () => {
    setSaving(true);
    try {
      const result =
        method === 'password'
          ? await setupTwoFactor({ password })
          : await setupTwoFactor({ channel: method, verifyCode });
      setSetup(result);
      setPassword('');
      setVerifyCode('');
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '获取二维码失败' });
    } finally {
      setSaving(false);
    }
  };

  const confirmEnable = async () => {
    if (!setup || !bindCode.trim()) return Toast.warning({ content: '请输入 6 位动态码' });
    setSaving(true);
    try {
      const codes = await enableTwoFactor(setup.setupToken, bindCode.trim());
      closeBind();
      setBackupCodes(codes);
      Toast.success({ content: '两步验证已绑定' });
      void reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '绑定失败' });
    } finally {
      setSaving(false);
    }
  };

  const confirmAction = async () => {
    if (!action || !actionCode.trim()) return Toast.warning({ content: '请输入验证码' });
    setSaving(true);
    try {
      if (action === 'disable') {
        await disableTwoFactor(actionCode.trim(), actionCodeType);
        Toast.success({ content: '两步验证已关闭' });
      } else {
        setBackupCodes(await regenerateBackupCodes(actionCode.trim()));
        Toast.success({ content: '备用码已重新生成，旧备用码失效' });
      }
      setAction(null);
      setActionCode('');
      void reload();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '操作失败' });
    } finally {
      setSaving(false);
    }
  };

  const methods = status.identityMethods || ['password'];

  return (
    <>
      <li className="col">
        <div className="title">两步验证</div>
        <div className="input-box">
          <div className="account">
            {status.bound ? `已绑定（剩余备用码 ${status.backupCodeRemaining} 个）` : '未绑定'}
          </div>
          {!status.bound ? (
            <div className="action-box block-color" role="button" tabIndex={0} onClick={() => setBindOpen(true)}>
              绑定
            </div>
          ) : (
            <>
              <div
                className="action-box block-color"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setAction('regenerate');
                  setActionCodeType('totp');
                }}
              >
                重新生成备用码
              </div>
              <div
                className="action-box block-color"
                role="button"
                tabIndex={0}
                onClick={() => {
                  setAction('disable');
                  setActionCodeType('totp');
                }}
              >
                关闭
              </div>
            </>
          )}
        </div>
      </li>

      <Modal className="mp-security-dialog" title="绑定验证器" visible={bindOpen} onCancel={closeBind} footer={null}>
        {!setup ? (
          <div className="security-form">
            <p>绑定前先确认本人身份。</p>
            <div style={{ display: 'flex', gap: 16 }}>
              {methods.map((item) => (
                <label key={item}>
                  <input
                    type="radio"
                    checked={method === item}
                    onChange={() => setMethod(item as typeof method)}
                  />{' '}
                  {item === 'password' ? '登录密码' : item === 'mobile' ? '手机验证码' : '邮箱验证码'}
                </label>
              ))}
            </div>
            {method === 'password' ? (
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="请输入登录密码"
              />
            ) : (
              <div className="security-form__row">
                <input
                  value={verifyCode}
                  onChange={(event) => setVerifyCode(event.target.value)}
                  placeholder="请输入验证码"
                />
                <Button
                  onClick={async () => {
                    try {
                      await sendTwoFactorCode(method);
                      Toast.success({ content: '验证码已发送' });
                    } catch (error) {
                      Toast.error({ content: error instanceof Error ? error.message : '发送失败' });
                    }
                  }}
                >
                  获取验证码
                </Button>
              </div>
            )}
            <Button theme="solid" type="primary" loading={saving} onClick={() => void startSetup()}>
              下一步
            </Button>
          </div>
        ) : (
          <div className="security-form" style={{ textAlign: 'center' }}>
            {setup.qrCode ? <img src={setup.qrCode} alt="绑定二维码" width={220} height={220} /> : null}
            <p>使用验证器 App 扫描二维码，然后输入 6 位动态码。</p>
            {showSecret ? (
              <p>
                <code style={{ wordBreak: 'break-all' }}>{setup.secret}</code>
              </p>
            ) : (
              <Button theme="borderless" size="small" onClick={() => setShowSecret(true)}>
                无法扫码？手动输入密钥
              </Button>
            )}
            <input
              value={bindCode}
              onChange={(event) => setBindCode(event.target.value)}
              placeholder="6 位动态码"
              maxLength={6}
              autoComplete="one-time-code"
            />
            <Button theme="solid" type="primary" loading={saving} onClick={() => void confirmEnable()}>
              确认绑定
            </Button>
          </div>
        )}
      </Modal>

      <Modal
        className="mp-security-dialog"
        title="备用码"
        visible={Boolean(backupCodes)}
        onCancel={() => setBackupCodes(null)}
        footer={null}
      >
        <div className="security-form">
          <p>备用码仅显示这一次，每个只能使用一次，请妥善保存。</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {(backupCodes || []).map((code) => (
              <code key={code} style={{ padding: 8, background: 'var(--semi-color-fill-0)', borderRadius: 4 }}>
                {code}
              </code>
            ))}
          </div>
          <Button theme="solid" type="primary" onClick={() => setBackupCodes(null)}>
            我已保存
          </Button>
        </div>
      </Modal>

      <Modal
        className="mp-security-dialog"
        title={action === 'disable' ? '关闭两步验证' : '重新生成备用码'}
        visible={Boolean(action)}
        onCancel={() => setAction(null)}
        footer={null}
      >
        <div className="security-form">
          {action === 'disable' && (
            <div style={{ display: 'flex', gap: 16 }}>
              <label>
                <input
                  type="radio"
                  checked={actionCodeType === 'totp'}
                  onChange={() => setActionCodeType('totp')}
                />{' '}
                动态码
              </label>
              <label>
                <input
                  type="radio"
                  checked={actionCodeType === 'backup'}
                  onChange={() => setActionCodeType('backup')}
                />{' '}
                备用码
              </label>
            </div>
          )}
          <input
            value={actionCode}
            onChange={(event) => setActionCode(event.target.value)}
            placeholder={actionCodeType === 'totp' ? '6 位动态码' : '备用码（XXXXX-XXXXX）'}
            maxLength={actionCodeType === 'totp' ? 6 : 11}
            autoComplete="one-time-code"
          />
          <Button theme="solid" type="primary" loading={saving} onClick={() => void confirmAction()}>
            确认
          </Button>
        </div>
      </Modal>
    </>
  );
}
