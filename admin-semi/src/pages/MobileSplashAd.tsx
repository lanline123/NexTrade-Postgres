import { useEffect, useRef, useState } from 'react';
import { Button, Input, InputNumber, Popconfirm, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import { IconGallery, IconPlus, IconVideo, IconRefresh, IconTick, IconChevronLeft, IconChevronRight, IconPlayCircle } from '@douyinfe/semi-icons';
import DeleteIcon from '../components/DeleteIcon';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import GalleryPickerModal from '../components/GalleryPickerModal';
import { LinkField } from '../components/LinkPicker';
import { splashConfig, splashItem, splashPayload, type SplashItem, type SplashConfig } from '../../../shared/splash-ad/model';
import SplashSource, { defaultSplashLimits, splashLimits } from './SplashSource';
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
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [showDefault, setShowDefault] = useState(false);
  const [failed, setFailed] = useState('');
  const [remaining, setRemaining] = useState<number>();
  const [playId, setPlayId] = useState(0);
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [source, setSource] = useState<'add' | 'replace' | 'gallery'>();
  const title = (ad: SplashItem, i: number) => {
    const fallback = t('素材') + ' ' + (i + 1);
    try {
      const name = decodeURIComponent(ad.url.split(/[?#]/)[0].split('/').pop() || '').replace(/\.[^.]+$/, '');
      return !name || /^[a-z\d_-]{16,}$/i.test(name) || name.length > 40 ? fallback : name;
    } catch { return fallback; }
  };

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

  const platformLabels = { h5: 'H5', android: t('安卓 App'), ios: 'iOS App', weapp: t('小程序') };
  const { platforms, ads, maxWaitTime, logoUrl, defaultImg } = config;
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
    if (!Number.isSafeInteger(config.h5IntervalHours) || config.h5IntervalHours < 0) {
      return Toast.error(t('展示间隔请填写非负整数'));
    }
    if (config.state) {
      if (!Object.values(platforms).some(Boolean)) return Toast.error(t('请至少选择一个展示端，或关闭开屏展示'));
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

  useEffect(() => {
    const list = strip.current;
    const card = list?.children[index] as HTMLElement | undefined;
    if (!list || !card || showDefault) return;
    const bounds = list.getBoundingClientRect();
    const item = card.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top - 4;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom + 4;
  }, [index, showDefault, loading]);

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
          <span className="sa-badge" data-on={!!config.state}>{config.state ? t('已开启') : t('已关闭')}</span>
        </div>
        <div className="sa-line">
          {dirty && <span className="sa-status">{t('未保存')}</span>}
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
              ) : <button className="sa-placeholder" onClick={() => showDefault
                ? setPicker({ type: 'image', target: 'defaultImg' }) : setSource(active ? 'replace' : 'add')}><IconGallery size="extra-large" />{media ? t('加载失败，点击更换') : t('点击添加素材')}</button>}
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
          <div className="sa-line">
            {!showDefault && ads.length > 1 && <Button theme="borderless" aria-label={t('上一条')}
              icon={<IconChevronLeft />} onClick={() => select((index + ads.length - 1) % ads.length)} />}
            <Button theme="borderless" icon={<IconPlayCircle />} disabled={!media || !!failed || maxWaitTime < 1}
            onClick={() => { setPlayId(n => n + 1); setRemaining(maxWaitTime); }}>{t('模拟播放')}</Button>
            {!showDefault && ads.length > 1 && <Button theme="borderless" aria-label={t('下一条')}
              icon={<IconChevronRight />} onClick={() => select((index + 1) % ads.length)} />}
          </div>
        </aside>
        <div className="sa-settings">
          <section>
            <div className="sa-line sa-section-head">
              <h3>{t('推荐素材')} <small className="sa-badge">{t('已启用')} {enabled.length} / {ads.length}</small></h3>
              <Button theme="borderless" icon={<IconGallery />} onClick={() => setSource('gallery')}>{t('素材库')}</Button>
            </div>
            <p>{t('每次开屏随机展示一条已启用的素材，优先避开上次展示的内容。')}</p>
            <div className="sa-strip" ref={strip}>
              {ads.map((ad, i) => (
                <div key={i} className="sa-card" data-selected={index === i && !showDefault} data-enabled={ad.enabled}>
                  <button className="sa-tile" aria-label={title(ad, i)} aria-pressed={index === i && !showDefault}
                    onClick={() => select(i)}>
                    {ad.type === 'video' ? <video muted playsInline preload="metadata" src={url(ad.url)} />
                      : <img loading="lazy" src={url(ad.url)} alt="" />}
                    {ad.type === 'video' && <IconVideo className="sa-video" />}
                    {!ad.enabled && <span className="sa-disabled">{t('已停用')}</span>}
                    {index === i && !showDefault && <span className="sa-tick"><IconTick size="small" /></span>}
                  </button>
                  <div className="sa-caption">
                    <button title={title(ad, i)} onClick={() => select(i)}>{title(ad, i)}</button>
                    <Switch size="small" aria-label={t('启用素材') + ' ' + (i + 1)} checked={ad.enabled}
                      onChange={enabled => patch({ ads: ads.map((item, n) => n === i ? { ...item, enabled } : item) })} />
                  </div>
                </div>
              ))}
              <button className="sa-add" onClick={() => setSource('add')}><IconPlus size="extra-large" />{t('添加素材')}</button>
            </div>
            {active && !showDefault && (
              <div className="sa-edit" key={index}>
                <div className="sa-line sa-section-head">
                  <strong>{title(active, index)}</strong>
                  <div className="sa-line">
                    <Button size="small" theme="borderless" icon={<IconRefresh />} onClick={() => setSource('replace')}>
                      {t('更换素材')}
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
                    <Input maxLength={6} suffix={active.buttonText.length + "/6"} value={active.buttonText} placeholder={t('立即查看')} onChange={buttonText => changeAd({ buttonText })} />
                  </div>}
                </div>}
              </div>
            )}
          </section>
          <section className="sa-options">
            <div className="sa-line sa-section-head">
              <div className="sa-line">
                <h3>{t('开屏展示')}</h3>
                <Switch size="small" aria-label={t('开屏广告')} checked={!!config.state} onChange={v => patch({ state: v ? 1 : 0 })} />
                <span className="sa-status">{config.state ? t('仅在已启用的端进入首页时展示') : t('关闭期间仍可编辑和预览')}</span>
              </div>
              <div className="sa-line">
                <span>{t('展示时长')}</span>
                <InputNumber min={1} precision={0} value={maxWaitTime} style={{ width: 84 }}
                  onChange={value => patch({ maxWaitTime: Number(value) })} />
                <span>{t('秒')}</span>
              </div>
            </div>
            <div className="sa-line sa-platforms" role="group" aria-label={t('展示端')}>
              <span>{t('展示端')}</span>
              {(Object.keys(platforms) as (keyof typeof platforms)[]).map(key => (
                <div className="sa-line" key={key}>
                  <Switch size="small" aria-label={platformLabels[key]} checked={platforms[key]}
                    onChange={value => patch({ platforms: { ...platforms, [key]: value } })} />
                  <span>{platformLabels[key]}</span>
                </div>
              ))}
            </div>
            {platforms.h5 && (
              <div className="sa-line sa-interval">
                <span>{t('H5 展示间隔')}</span>
                <InputNumber aria-label={t('H5 展示间隔')} min={0} precision={0} value={config.h5IntervalHours} style={{ width: 84 }}
                  onChange={value => patch({ h5IntervalHours: Number(value) })} />
                <span>{t('小时')}</span>
                <small>{t('同一浏览器内按账号计次，游客单独计次。填 0 每次进入首页都展示。')}</small>
              </div>
            )}
            <details>
              <summary>{t('品牌与默认图')}</summary>
              {brandField('logoUrl', t('底部 Logo'), t('推荐广告下方的白色品牌区，建议上传透明底横版图片。未设置时使用商城品牌。'))}
              {brandField('defaultImg', t('默认开屏图'), t('没有启用的推荐素材或加载失败时全屏展示，建议 1200 × 2670，图片中可包含品牌和标语。'))}
            </details>
          </section>
        </div>
      </div>
      {source && <SplashSource mode={source} initialType={source === 'replace' ? active.type : 'image'}
        close={() => setSource(undefined)}
        gallery={type => setPicker({ target: source === 'replace' ? 'replace' : 'add', type })}
        confirm={items => {
          if (source === 'replace') return pick([items[0].url], { target: 'replace', type: items[0].type });
          const batch = items.filter(item => !ads.some(ad => ad.url === item.url));
          if (!batch.length) return Toast.warning(t('素材已添加'));
          patch({ ads: [...ads, ...batch.map(splashItem)] });
          select(ads.length);
        }} />}
      {picker && <GalleryPickerModal visible mediaType={picker.type} multiple={picker.target === 'add'}
        imageLimits={picker.target === 'logoUrl' || picker.type === 'video' ? undefined
          : picker.target === 'defaultImg' ? defaultSplashLimits : splashLimits}
        onCancel={() => setPicker(undefined)} onConfirm={urls => pick(urls)} />}
    </div>
  );
}
