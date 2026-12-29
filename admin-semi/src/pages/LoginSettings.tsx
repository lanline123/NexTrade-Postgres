import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconComment, IconGlobe, IconInfoCircle, IconMail, IconPhone, IconText, IconUser } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';
import './login-settings.css';

type Field = [string, unknown];
type Group = { title: string; items: Field[] };
type Props = {
  groups: Group[];
  changed: Set<string>;
  visibleKeys: Set<string>;
  renderField: (item: Field) => ReactNode;
};

const methods = [
  { id: 'Mobile', icon: <IconPhone />, name: '手机号', detail: '短信验证注册，支持验证码或密码登录。' },
  { id: 'Email', icon: <IconMail />, name: '邮箱', detail: '邮箱验证注册，使用邮箱和密码登录。' },
  { id: 'Username', icon: <IconUser />, name: '用户名', detail: '仅需用户名和密码，无需绑定手机或邮箱。' },
];
const tabs = [
  { name: '账号登录', icon: <IconUser /> },
  { name: '微信登录', icon: <IconComment /> },
  { name: '第三方登录', icon: <IconGlobe /> },
];
const section = (g: Group) => g.title === '基础设置' ? 0 : g.title === '微信登录' ? 1 : 2;
const on = (value: unknown) => String(value) === '1' || value === true;

export default function LoginSettings({ groups, changed, visibleKeys, renderField }: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState(0);
  const [provider, setProvider] = useState(() => groups.find(g => section(g) === 2 && on(g.items[0]?.[1]))?.title);
  const root = useRef<HTMLDivElement>(null);
  const providers = groups.filter(g => section(g) === 2);
  const selected = provider || providers[0]?.title;
  const modified = (group: Group) => group.items.some(([key]) => changed.has(key));
  const fields = groups.flatMap(g => g.items);
  const value = (key: string) => on(fields.find(([field]) => field === key)?.[1]);
  const noLogin = methods.every(m => !value('open' + m.id + 'Login'));

  useLayoutEffect(() => {
    const node = root.current!;
    const reveal = (event: Event) => {
      const panel = event.target as HTMLElement;
      const next = Number(panel.dataset.searchReveal);
      if (next === 2) setProvider(panel.dataset.platform || '');
      setTab(next);
    };
    node.addEventListener('search-reveal', reveal);
    return () => node.removeEventListener('search-reveal', reveal);
  }, []);

  return (
    <div className="login-panel base-settings-card" ref={root}>
      <div role="tablist" aria-label={t('登录方式')} className="login-tabs">
        {tabs.map(({ name, icon }, index) => (
          <button key={name} type="button" role="tab" aria-selected={tab === index}
            id={'login-tab-' + index} aria-controls={'login-pane-' + index}
            tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)}
            onKeyDown={event => {
              const next = { ArrowRight: (index + 1) % 3, ArrowLeft: (index + 2) % 3, Home: 0, End: 2 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setTab(next);
              document.getElementById('login-tab-' + next)?.focus();
            }}>
            {icon}{t(name)}
            {groups.some(g => section(g) === index && modified(g)) && <i aria-label={t('未保存')} />}
          </button>
        ))}
      </div>
      {tabs.map(({ name }, index) => (
        <div key={name} role="tabpanel" id={'login-pane-' + index} aria-labelledby={'login-tab-' + index}
          hidden={tab !== index} className={'login-pane pane-' + index}>
          {index === 2 && (
            <nav aria-label={t('选择平台')}>
              {providers.map(g => (
                <button type="button" key={g.title} aria-pressed={selected === g.title}
                  onClick={() => setProvider(g.title)}>
                  {g.title.replace(/ 登录$/, '')}{modified(g) && <i aria-label={t('未保存')} />}
                  <small data-on={on(g.items[0]?.[1])}>{on(g.items[0]?.[1]) ? t('已开启') : t('关闭')}</small>
                </button>
              ))}
            </nav>
          )}
          {groups.filter(g => section(g) === index).map(group => {
            const items = group.items.filter(([key]) => visibleKeys.has(key));
            const field = (key: string) => {
              const item = items.find(([k]) => k === key);
              return item && renderField(item);
            };
            return (
              <section key={group.title} data-search-reveal={index} data-platform={group.title}
                hidden={tab !== index || (index === 2 && group.title !== selected)}>
                {index === 0 ? (
                  <>
                    <div className="login-row login-head"><span>{t('会员账号')}</span><span>{t('允许注册')}</span><span>{t('允许登录')}</span></div>
                    {methods.map(({ name, detail, icon, id }) => (
                      <div className="login-row" key={id}>
                        <div className={'login-method method-' + id}>
                          <span>{icon}</span>
                          <div><strong>{t(name)}</strong><p>{t(detail)}</p></div>
                        </div>
                        {field('open' + id + 'Register')}
                        {field('open' + id + 'Login')}
                      </div>
                    ))}
                    {noLogin && <p role="alert">{t('三种账号登录均已关闭，请确认已有其他可用登录方式。')}</p>}
                    {!noLogin && methods.filter(m => value('open' + m.id + 'Register') && !value('open' + m.id + 'Login')).map(m =>
                      <p role="alert" key={m.id}>{t(m.name)} · {t('允许注册，但新会员无法直接用此方式登录。')}</p>)}
                    <p className="login-note login-policy-note">
                      <IconInfoCircle />{t('注册受商城总开关控制。手机号注册和登录均开启时，首次短信登录会自动建号。')}
                    </p>
                    <div className="login-options">
                      {items.filter(([key]) => !methods.some(m => ['Register', 'Login'].some(s => key === 'open' + m.id + s)))
                        .map(item => (
                          <div className="login-option" key={item[0]}>
                            <span aria-hidden="true">{item[0] === 'usernamePrefix' ? <IconText /> : <IconGlobe />}</span>
                            {renderField(item)}
                          </div>
                        ))}
                    </div>
                  </>
                ) : index === 1 ? (
                  <>
                    <h3>{t('微信授权与小程序')}</h3>
                    {field('openWechatOauth')}
                    {value('openWechatOauth') && (
                      <div className="login-grid login-credentials">
                        {['wechatAppId', 'wechatAppSecret', 'wechatServerToken', 'wechatServerSecret'].map(field)}
                      </div>
                    )}
                    <div className="login-grid">
                      {['openWechatPcLogin', 'openWechatRegister', 'wechatRegisterBindPhone', 'wechatShareNeedLogin'].map(field)}
                    </div>
                    <h3>{t('微信内浏览器')}</h3>
                    <div className="login-grid">{items.filter(([k]) => k.startsWith('wechatH5')).map(renderField)}</div>
                    <p className="login-note">{t('仅影响微信 H5，仍受账号登录开关限制。')}</p>
                  </>
                ) : (
                  <>
                    {items.slice(0, 1).map(renderField)}
                    <p className="login-note">{t('开启后填写平台应用凭据，保存后生效。')}</p>
                    <div className="login-grid">{items.slice(1).map(renderField)}</div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      ))}
    </div>
  );
}
