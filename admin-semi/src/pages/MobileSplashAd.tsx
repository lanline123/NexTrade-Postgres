import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Popconfirm, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { IconGallery, IconPlus, IconVideo, IconRefresh } from '@douyinfe/semi-icons';
import DeleteIcon from '../components/DeleteIcon';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import GalleryPickerModal from '../components/GalleryPickerModal';
import { LinkField } from '../components/LinkPicker';
import { splashConfig, splashItem, splashPayload, type SplashItem, type SplashConfig } from '../../../shared/splash-ad/model';
import './mobile-splash.css';

type Picker = { target: 'add' | 'replace' | 'logoUrl' | 'defaultImg'; type: SplashItem['type'] };
type Assets = { storageUrl?: string; storageLocalUrl?: string; shopLogo?: string; shopTitle?: string };

export function MobileSplashAd() {
  const { t } = useI18n();
  const [config, setConfig] = useState(() => splashConfig(null));
  const [saved, setSaved] = useState(config);
  const [assets, setAssets] = useState<Assets>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [picker, setPicker] = useState<Picker>();
  const [index, setIndex] = useState(0);
  const [showDefault, setShowDefault] = useState(false);
  const [failed, setFailed] = useState('');
  const [remaining, setRemaining] = useState<number>();
  const [playId, setPlayId] = useState(0);
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [manualUrl, setManualUrl] = useState('');
  const [manualType, setManualType] = useState<SplashItem['type']>('image');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    apiGet<Assets>('/setting/config/getAdminBase').then(v => { if (live && v) setAssets(v); }).catch(() => {});
    apiGet<{ data?: unknown } | null>('/decorate/decorateDiscrete/detail', { decorateSn: 'openAdvertising' })
      .then(result => {
        if (!live) return;
        const raw = result && 'data' in result ? result.data : result;
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (data != null && (typeof data !== 'object' || Array.isArray(data))) throw new Error(t('配置格式错误'));
        const next = splashConfig(data);
        setExtra(data || {});
        setConfig(next);
        setSaved(next);
        setIndex(Math.max(0, next.ads.findIndex(item => item.enabled)));
        setShowDefault(!next.ads.length && !!next.defaultImg);
      })
      .catch(e => { if (live) setError(e.message || t('加载失败')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [reload]);

  const { ads, maxWaitTime, logoUrl, defaultImg } = config;
  const active = ads[index];
  const enabled = ads.filter(item => item.enabled);
  const dirty = config !== saved;
  const url = (path = '') => {
    const host = assets.storageUrl || assets.storageLocalUrl;
    return !host || !path || /^(https?:|\/\/|data:|blob:)/i.test(path) ? path : host.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
  };
  const media = url(showDefault ? defaultImg : active?.url);
  const video = !showDefault && active?.type === 'video';
  const logo = url(logoUrl || assets.shopLogo);
  const patch = (value: Partial<SplashConfig>) => setConfig(prev => ({ ...prev, ...value }));
  const changeAd = (value: Partial<SplashItem>) => {
    patch({ ads: ads.map((ad, i) => i === index ? { ...ad, ...value } : ad) });
    setShowDefault(false);
  };
  const select = (i: number) => { setIndex(i); setShowDefault(false); setRemaining(undefined); };
  const pick = (urls: string[], selection = picker) => {
    if (!selection || !urls.length) return;
    const { target, type } = selection;
    setPicker(undefined);
    setFailed('');
    if (target === 'add') {
      const batch = [...new Set(urls)].filter(src => !ads.some(ad => ad.url === src));
      if (!batch.length) { Toast.warning(t('素材已添加')); return; }
      patch({ ads: [...ads, ...batch.map(src => splashItem({ url: src, type }))] });
      select(ads.length);
    } else if (target === 'replace') {
      changeAd({ url: urls[0], type });
    } else {
      patch({ [target]: urls[0] });
      setShowDefault(target === 'defaultImg');
    }
  };
  const save = async () => {
    if (saving || loading || error) return;
    if (config.state) {
      if (!Number.isSafeInteger(maxWaitTime) || maxWaitTime < 1) return Toast.error(t('请输入大于0的整数'));
      if (!enabled.length && !defaultImg) return Toast.error(t('请启用至少一条推荐素材或上传默认图'));
      const invalid = ads.findIndex(ad => {
        if (!ad.enabled) return false;
        if (!ad.url) return true;
        if (!ad.redirectType) return false;
        const link = ad.redirectUrl;
        if (link.path === 'custom') {
          const target = String(link.appLink || link.link || '').trim();
          return !target || /^(?!https?:)[a-z][a-z\d+.-]*:/i.test(target);
        }
        if (link.path === 'base' || link.path === 'default') return !link.link;
        return !link.path || !(link.data?.id || link.id || link.link || link.appLink);
      });
      if (invalid >= 0) {
        select(invalid);
        return Toast.error(ads[invalid].url ? t('请选择跳转链接') : t('请选择素材'));
      }
    }
    setSaving(true);
    try {
      const data = { ...extra, ...splashPayload(config) };
      await apiPost('/decorate/decorateDiscrete/update', { decorateSn: 'openAdvertising', decorateName: '开屏广告', data });
      setSaved(config);
      Toast.success(t('保存成功'));
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('提交失败'));
    } finally { setSaving(false); }
  };

  useEffect(() => { setRemaining(undefined); setFailed(''); }, [media, showDefault, maxWaitTime, index]);
  useEffect(() => {
    if (!remaining) return;
    const id = window.setTimeout(() => setRemaining(remaining - 1), 1000);
    return () => window.clearTimeout(id);
  }, [remaining, playId]);

  if (loading) return <div className="sa-loading"><Spin size="large" /></div>;
  if (error) return <div className="sa-loading" role="alert">{error}<Button onClick={() => setReload(n => n + 1)}>{t('重试')}</Button></div>;

  const brandField = (key: 'logoUrl' | 'defaultImg', title: string, hint: string) => (
    <div className="sa-asset">
      <button type="button" className={'sa-thumb sa-' + key} aria-label={title}
        onClick={() => setPicker({ target: key, type: 'image' })}>
        {config[key] ? <img alt={title} src={url(config[key])} /> : <IconPlus />}
      </button>
      <div className="sa-grow">
        <strong>{title}</strong><p>{hint}</p>
        <div className="sa-actions">
          <button onClick={() => setPicker({ target: key, type: 'image' })}>{config[key] ? t('更换') : t('上传图片')}</button>
          {config[key] && <button onClick={() => setShowDefault(key === 'defaultImg')}>{t('预览')}</button>}
          {config[key] && <button className="sa-remove" onClick={() => patch({ [key]: '' })}>{t('移除')}</button>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="sa-editor">
      <div className="sa-bar">
        <div className="sa-line">
          <Switch aria-label={t('开屏广告')} checked={!!config.state} onChange={v => patch({ state: v ? 1 : 0 })} />
          <strong>{config.state ? t('已开启') : t('已关闭')}</strong>
          <span className="sa-status">{config.state ? t('进入商城首页时展示') : t('关闭期间仍可编辑和预览')}</span>
        </div>
        <div className="sa-line">
          <span>{t('展示时长')}</span>
          <InputNumber min={1} precision={0} value={maxWaitTime} style={{ width: 84 }}
            onChange={value => patch({ maxWaitTime: Number(value) })} />
          <span>{t('秒')}</span>
          <Button disabled={!dirty || saving} onClick={() => { setConfig(saved); select(0); setShowDefault(!saved.ads.length); }}>
            {t('还原')}
          </Button>
          <Button type="primary" theme="solid" loading={saving} disabled={!dirty} onClick={save}>{t('保存设置')}</Button>
        </div>
      </div>
      <div className="sa-layout">
        <aside className="sa-preview">
          <div className="sa-view-toggle">
            <button aria-pressed={!showDefault} onClick={() => setShowDefault(false)}>{t('推荐广告')}</button>
            <button aria-pressed={showDefault} onClick={() => setShowDefault(true)}>{t('默认图')}</button>
          </div>
          <div className="sa-phone">
            <div className="sa-stage">
              {media && failed !== media ? (
                video ? <video key={media + playId} src={media} muted playsInline autoPlay onError={() => setFailed(media)} />
                  : <img key={media} src={media} alt="" className={showDefault ? 'sa-contain' : ''} onError={() => setFailed(media)} />
              ) : <button className="sa-placeholder" onClick={() => setPicker({
                type: showDefault ? 'image' : active?.type || 'image', target: showDefault ? 'defaultImg' : active ? 'replace' : 'add'
              })}><IconGallery size="extra-large" />{media ? t('加载失败，点击更换') : t('点击添加素材')}</button>}
              {media && <button className="sa-skip" onClick={() => setRemaining(0)}>{t('跳过')} {remaining ?? maxWaitTime}</button>}
              {!showDefault && active?.redirectType === 1 && active.showButton && (
                <div className="sa-go">{active.buttonText || t('立即查看')}<b>GO›</b></div>
              )}
            </div>
            {!showDefault && (logo || assets.shopTitle) && <div className="sa-brand">
              {logo ? <img src={logo} alt="Logo" /> : assets.shopTitle}
            </div>}
            {remaining === 0 && <button className="sa-ended" onClick={() => { setPlayId(n => n + 1); setRemaining(maxWaitTime); }}>
              <IconRefresh />{t('重新播放')}
            </button>}
          </div>
          <Button theme="borderless" icon={<IconRefresh />} disabled={!media || !!failed || maxWaitTime < 1}
            onClick={() => { setPlayId(n => n + 1); setRemaining(maxWaitTime); }}>{t('模拟播放')}</Button>
        </aside>
        <div className="sa-settings">
          <section>
            <div className="sa-line sa-section-head">
              <h3>{t('推荐素材')} <small>{enabled.length} / {ads.length}</small></h3>
              <div className="sa-line">
                <Button icon={<IconGallery />} onClick={() => setPicker({ target: 'add', type: 'image' })}>{t('添加图片')}</Button>
                <Button icon={<IconVideo />} onClick={() => setPicker({ target: 'add', type: 'video' })}>{t('添加视频')}</Button>
              </div>
            </div>
            <p>{t('每次打开随机展示一条，优先避开上次素材。建议使用 1200 × 2340 的竖版图片或视频。')}</p>
            <details className="sa-url">
              <summary>{t('通过 URL 添加')}</summary>
              <div className="sa-line">
                <select aria-label={t('素材类型')} value={manualType} onChange={e => setManualType(e.target.value === 'video' ? 'video' : 'image')}>
                  <option value="image">{t('图片')}</option><option value="video">{t('视频')}</option>
                </select>
                <div className="sa-grow"><Input value={manualUrl} placeholder="https://" onChange={setManualUrl} /></div>
                <Button disabled={!manualUrl.trim()} onClick={() => {
                  if (!/^https?:\/\/[^\s]+$/i.test(manualUrl.trim())) return Toast.error(t('请输入正确的链接地址'));
                  pick([manualUrl.trim()], { target: 'add', type: manualType });
                  setManualUrl('');
                }}>{t('添加')}</Button>
              </div>
            </details>
            {ads.length ? <>
              <div className="sa-strip">
                {ads.map((ad, i) => (
                  <button key={i} aria-pressed={index === i && !showDefault} className="sa-tile" onClick={() => select(i)}>
                    {ad.type === 'video' ? <IconVideo size="extra-large" /> : <img src={url(ad.url)} alt="" />}
                    <small>{i + 1}</small>
                    {!ad.enabled && <span>{t('停用')}</span>}
                  </button>
                ))}
              </div>
              <div className="sa-edit" key={index}>
                <div className="sa-line sa-section-head">
                  <div className="sa-line">
                    <strong>{t('素材')} {index + 1}</strong>
                    <Switch size="small" aria-label={t('启用素材')} checked={active.enabled} onChange={enabled => changeAd({ enabled })} />
                    {active.enabled ? t('启用') : t('停用')}
                  </div>
                  <div className="sa-line">
                    <Button size="small" theme="borderless" onClick={() => setPicker({ target: 'replace', type: active.type })}>
                      {active.type === 'image' ? t('更换图片') : t('更换视频')}
                    </Button>
                    <Popconfirm title={t('确定移除这条素材吗？')} onConfirm={() => {
                      patch({ ads: ads.filter((_, i) => index !== i) });
                      select(Math.max(0, index - 1));
                    }}>
                      <Button size="small" type="danger" theme="borderless" icon={<DeleteIcon />} aria-label={t('移除')} />
                    </Popconfirm>
                  </div>
                </div>
                <div className="sa-field">
                  <span>{t('点击跳转')}</span>
                  <Switch size="small" aria-label={t('点击跳转')} checked={!!active.redirectType} onChange={v => changeAd({ redirectType: v ? 1 : 0 })} />
                  {active.redirectType === 1 && <div className="sa-grow">
                    <LinkField value={active.redirectUrl} onChange={redirectUrl => changeAd({ redirectUrl })} />
                  </div>}
                </div>
                {active.redirectType === 1 && <div className="sa-field">
                  <span>{t('查看按钮')}</span>
                  <Switch size="small" aria-label={t('查看按钮')} checked={active.showButton} onChange={showButton => changeAd({ showButton })} />
                  {active.showButton && <div className="sa-grow">
                    <Input maxLength={6} value={active.buttonText} placeholder={t('立即查看')} onChange={buttonText => changeAd({ buttonText })} />
                  </div>}
                </div>}
              </div>
            </> : <button className="sa-empty" onClick={() => setPicker({ target: 'add', type: 'image' })}>
              <IconPlus />{t('从素材库批量选择图片')}
            </button>}
          </section>
          <section>
            <h3>{t('品牌与默认图')}</h3>
            {brandField('logoUrl', t('底部 Logo'), t('推荐广告下方的白色品牌区，建议上传透明底横版图片。未设置时使用商城品牌。'))}
            {brandField('defaultImg', t('默认开屏图'), t('没有启用的推荐素材或加载失败时全屏展示，建议 1200 × 2670，图片中可包含品牌和标语。'))}
          </section>
        </div>
      </div>
      {picker && <GalleryPickerModal visible mediaType={picker.type} multiple={picker.target === 'add'}
        onCancel={() => setPicker(undefined)} onConfirm={urls => pick(urls)} />}
    </div>
  );
}
