import { useEffect, useState } from 'react';
import { Button, Input, Spin, Toast } from '@douyinfe/semi-ui';
import { AlertCircle, ArrowUpRight, Camera, Check, Headset, KeyRound, LockKeyhole, Mail, Smartphone, UserRound } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import GalleryPickerModal from '../components/GalleryPickerModal';
import { useI18n } from '../i18n';
import './kefu-account-info.css';

type Account = {
  adminId?: number;
  id?: number | string;
  username?: string;
  roleName?: string;
  mobile?: string;
  email?: string;
  avatar?: string;
};

export default function KefuAccountInfo() {
  const { t } = useI18n();
  const [account, setAccount] = useState<Account>();
  const [draft, setDraft] = useState({ avatar: '', email: '' });
  const [gallery, setGallery] = useState(false);
  const [failedImage, setFailedImage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet<Account & { adminUser?: Account }>('/authority/adminUser/mineDetail')
      .then((data) => {
        if (!active) return;
        const user = data.adminUser;
        const profile = {
          id: data.adminId ?? data.id ?? user?.adminId ?? user?.id,
          username: data.username ?? user?.username,
          mobile: data.mobile ?? user?.mobile,
          roleName: data.roleName ?? user?.roleName,
          email: data.email ?? user?.email ?? '',
          avatar: data.avatar ?? user?.avatar ?? '',
        };
        setAccount(profile);
        setDraft({ email: profile.email, avatar: profile.avatar });
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : '');
      });
    return () => { active = false; };
  }, [retry]);

  if (!account) {
    return (
      <div className="kai-state" role={error !== null ? 'alert' : 'status'}>
        {error !== null ? <>
          <AlertCircle size={20} />{error || t('加载失败')}
          <Button onClick={() => { setError(null); setRetry(n => n + 1); }}>{t('重试')}</Button>
        </> : <Spin size="large" />}
      </div>
    );
  }

  const id = account.id;
  const email = draft.email.trim();
  const dirty = draft.avatar !== account.avatar || email !== account.email;

  async function save() {
    if (!dirty || saving || !account) return;
    if (email && email !== account.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInvalid(true);
      return;
    }
    setSaving(true);
    try {
      const change = { avatar: draft.avatar, email };
      await apiPost('/authority/adminUser/modifyManageAccounts', { modifyType: 1, ...change });
      setAccount({ ...account, ...change });
      setDraft(change);
      Toast.success({ content: t('修改成功') });
    } catch (reason) {
      Toast.error({ content: reason instanceof Error ? reason.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  }

  const editAvatar = () => setGallery(true);
  return (
    <div className="kai">
      <div className="kai-layout">
        <section className="kai-panel">
          <div className="kai-profile">
            <button className="kai-avatar" type="button" disabled={saving} onClick={editAvatar} aria-label={t('更换头像')}>
              {draft.avatar && draft.avatar !== failedImage
                ? <img src={draft.avatar} alt="" onError={() => setFailedImage(draft.avatar)} />
                : <Headset size={40} strokeWidth={1.65} />}
              <span><Camera size={15} /></span>
            </button>
            <div className="kai-identity">
              <h2>{account.username || t('个人信息')}</h2>
              <div>{account.roleName && <span>{account.roleName}</span>}{id != null && id !== '' && <b>ID {id}</b>}</div>
            </div>
            <div className="kai-actions">
              <Button disabled={saving} onClick={editAvatar}>{t('更换头像')}</Button>
              {draft.avatar && <Button type="tertiary" theme="borderless" disabled={saving}
                onClick={() => setDraft({ ...draft, avatar: '' })}>{t('移除头像')}</Button>}
            </div>
          </div>
          <div className="kai-fields">
            <h3>{t('个人信息')}</h3>
            <div className="kai-pair">
              <div>
                <label htmlFor="kai-name">{t('管理员名称')}</label>
                <Input id="kai-name" prefix={<UserRound size={17} />} suffix={<LockKeyhole size={14} aria-label={t('只读')} />}
                  value={account.username || '—'} readonly />
              </div>
              <div>
                <label htmlFor="kai-phone">{t('手机号')}</label>
                <Input id="kai-phone" prefix={<Smartphone size={17} />} suffix={<LockKeyhole size={14} aria-label={t('只读')} />}
                  value={account.mobile || t('未绑定')} readonly />
              </div>
            </div>
            <label htmlFor="kai-email">{t('邮箱')}</label>
            <Input id="kai-email" prefix={<Mail size={17} />} value={draft.email} placeholder={t('请输入邮箱地址')}
              disabled={saving} validateStatus={invalid ? 'error' : 'default'} onEnterPress={() => void save()}
              onChange={value => { setInvalid(false); setDraft({ ...draft, email: value }); }} />
            {invalid && <p className="kai-error" role="alert">{t('请输入正确的邮箱地址')}</p>}
          </div>
          <div className="kai-bottom">
            <span role="status">{dirty && t('有未保存的修改')}</span>
            <Button type="tertiary" disabled={!dirty || saving} onClick={() => {
              setDraft({ avatar: account.avatar || '', email: account.email || '' });
              setInvalid(false);
            }}>{t('撤销修改')}</Button>
            <Button theme="solid" icon={<Check size={16} />} loading={saving} disabled={!dirty || saving}
              onClick={() => void save()}>{t('保存修改')}</Button>
          </div>
        </section>
        <aside className="kai-panel kai-token">
          <div className="kai-art" aria-hidden="true">
            <div className="kai-key"><KeyRound size={34} strokeWidth={1.7} /></div>
            <div className="kai-secret"><LockKeyhole size={16} />••••••••</div>
          </div>
          <h3>API Token</h3>
          <p>{t('在账号管理中生成或吊销第三方应用的访问令牌。完整令牌仅在生成时显示一次。')}</p>
          <a href="?page=accountManage&tab=apiToken" target="_blank" rel="noopener noreferrer">
            {t('管理 API Token')}<ArrowUpRight size={16} />
          </a>
        </aside>
      </div>
      <GalleryPickerModal visible={gallery} multiple={false} limit={1} onCancel={() => setGallery(false)}
        onConfirm={(urls) => {
          if (urls[0]) {
            setFailedImage('');
            setDraft({ ...draft, avatar: urls[0] });
          }
          setGallery(false);
        }} />
    </div>
  );
}
