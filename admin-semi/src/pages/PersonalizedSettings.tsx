import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Input, Switch } from '@douyinfe/semi-ui';
import { Camera, ChevronDown, CircleUserRound, Eye, Heart, MessageCircle, Package, Search, ShoppingBag, ShoppingCart, Truck, Undo2 } from 'lucide-react';
import { apiGet } from '../api';
import { fetchOnSaleProductPool } from '../components/demoProductFill';
import memberAvatar from '../../../uniapp-react/src/components/member-avatar/member.jpg';
import cartEmpty from '../../../uniapp-react/src/static/mini/images/cart/cart-empty.png';
import ImageUploader from '../components/ImageUploader';
import { useI18n } from '../i18n';
import './personalized-settings.css';

type Props = {
  values: Record<string, unknown>;
  changed: Set<string>;
  update: (key: string, value: unknown) => void;
};
type Scene = 'member' | 'cart' | 'search';

function previewUrl(path: string, base: string) {
  if (!path || typeof path !== 'string') return '';
  if (/^(https?:|blob:|data:|\/\/)/i.test(path)) return path;
  return (base || window.location.origin).replace(/\/$/, '') + '/' + path.replace(/^\//, '');
}

function MobilePreview({ scene, avatar, name, recommend }: {
  scene: 'member' | 'cart'; avatar: string; name: string; recommend: boolean;
}) {
  const { t } = useI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [height, setHeight] = useState(0);
  const [base, setBase] = useState('');
  const [rows, setRows] = useState<Record<string, unknown>[]>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    void apiGet<{ storageUrl?: string; storageLocalUrl?: string }>('/setting/config/getAdminBase')
      .then(data => { if (active) setBase(data.storageUrl || data.storageLocalUrl || ''); }).catch(() => {});
    void fetchOnSaleProductPool().then(pool => { if (active) setRows(pool); });
    return () => { active = false; };
  }, [attempt]);
  const products = useMemo(() => (rows ?? []).filter(row => row.productName && (row.picUrl || row.picThumb || row.picLarge))
    .slice(0, 2).map(row => ({
      productId: Number(row.productId), productName: String(row.productName),
      picUrl: previewUrl(String(row.picUrl || row.picThumb || row.picLarge), base),
      productPrice: row.productPrice == null ? null : String(row.productPrice),
      productStock: row.productStock, productStatus: row.productStatus, productType: row.productType,
    })), [rows, base]);
  const photo = previewUrl(avatar, base);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      if (event.data?.type === 'personal-ready') setReady(true);
      if (event.data?.type === 'personal-rendered') setRendered(true);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({
      type: 'personal-preview', scene, avatar: photo, title: name, products: recommend ? products : [],
    }, window.location.origin);
  }, [ready, scene, photo, name, products, recommend]);
  useEffect(() => {
    const content = frame.current?.contentDocument?.querySelector<HTMLElement>('.personal-mobile');
    if (!rendered || !content) return;
    const resize = () => setHeight(Math.ceil(content.getBoundingClientRect().height));
    const observer = new ResizeObserver(resize);
    observer.observe(content);
    resize();
    return () => observer.disconnect();
  }, [rendered]);
  const title = scene === 'cart' && (!name || name === '猜你喜欢') ? t('精选好物') : name;
  return <>
    <div className="personal-mobile-stage" style={height ? { height } : undefined} data-live={rendered}>
      <iframe ref={frame} title={t('移动端预览')} tabIndex={-1} aria-hidden={!rendered}
        src="/mobile/pages/decoratePreview/index?embed=1&personalized=1" />
      {!rendered && <div className="personal-fallback">
        {scene === 'member' ? <>
          <div className="personal-member"><img key={photo} src={photo || memberAvatar} alt=""
            onError={e => { if (e.currentTarget.getAttribute('src') !== memberAvatar) e.currentTarget.src = memberAvatar; }} />{t('商城会员')}</div>
          <div className="personal-orders">
            <div><strong>{t('我的订单')}</strong><small>{t('全部订单')} ›</small></div>
            <span><ShoppingBag/>{t('待付款')}</span><span><Package/>{t('待发货')}</span><span><Truck/>{t('待收货')}</span>
            <span><MessageCircle/>{t('待评价')}</span><span><Undo2/>{t('退换/售后')}</span>
          </div>
        </> : <div className="personal-cart"><img src={cartEmpty} alt=""/>{t('还没有商品？')}</div>}
        {recommend && products.length > 0 && <div className="personal-recs">
          <strong>{title}</strong><small>{t('您还可以逛一逛')}</small>
          <div className="personal-products">{products.map(item => <article key={item.productId}>
            <img src={item.picUrl} alt={item.productName} />
            <div>{item.productName}</div>
            <footer>{item.productPrice && '¥' + item.productPrice}<ShoppingCart size={14}/></footer>
          </article>)}</div>
        </div>}
      </div>}
    </div>
    {!recommend ? <p className="personal-off">{t('商品推荐已关闭')}</p> : !products.length &&
      <p className="personal-off">{rows ? <button type="button" onClick={() => { setRows(undefined); retry(n => n + 1); }}>{t('暂无可预览的商品，点击重试')}</button> : t('正在加载商品…')}</p>}
  </>;
}

export default function PersonalizedSettings({ values, changed, update }: Props) {
  const { t } = useI18n();
  const [scene, setScene] = useState<Scene>('member');
  const [store, setStore] = useState(false);
  const enabled = (key: string) => Number(values[key]) === 1;
  const avatar = String(values.defaultAvatar ?? '');
  const name = String(values.guestLikeGoodsName ?? '');
  const recommend = enabled('isGuestLikeGoods');
  const shopSearch = enabled('indexSearchShop');
  const localSearch = enabled('searchSelfStore');
  const showRecommendations = () => { if (scene === 'search') setScene('member'); };
  function field(key: string, title: string, hint: string, control: ReactNode, preview: () => void) {
    return <div className="personal-field" data-search-target={'config:' + key} data-changed={changed.has(key)}
      onFocusCapture={preview} onClick={preview}>
      <div><strong>{t(title)}</strong><p>{t(hint)}</p></div>
      {control}
    </div>;
  }
  function toggle(key: string, title: string, hint: string, preview: () => void) {
    return field(key, title, hint, <Switch aria-label={t(title)} checked={enabled(key)}
      onChange={on => { update(key, on ? 1 : 0); preview(); if (key === 'indexSearchShop') setStore(false); }} />, preview);
  }
  return <div className="personal-layout">
    <div className="personal-sections">
      <section>
        <h3><Heart />{t('猜你喜欢')}</h3>
        {toggle('isGuestLikeGoods', '显示商品推荐', '在移动端个人中心和购物车下方展示推荐商品。', showRecommendations)}
        {field('guestLikeGoodsName', '推荐标题', recommend ? 'H5 购物车默认显示「精选好物」，自定义标题会同步到两个页面。' : '已保留标题，重新开启后显示。',
          <Input aria-label={t('推荐标题')} value={name} placeholder={t('猜你喜欢')} showClear disabled={!recommend}
            onChange={value => update('guestLikeGoodsName', value)} />, showRecommendations)}
      </section>
      <section>
        <h3><CircleUserRound />{t('会员头像')}</h3>
        {field('defaultAvatar', '会员默认头像', '用于未设置头像的会员。建议上传 200 × 200 像素以内的方形图片。',
          <ImageUploader single value={avatar ? [avatar] : []} onChange={urls => { update('defaultAvatar', urls[0] || ''); setScene('member'); }} />,
          () => setScene('member'))}
      </section>
      <section>
        <h3><Search />{t('店铺搜索')}</h3>
        {toggle('indexSearchShop', '首页搜索店铺', '允许顾客在 PC 首页切换商品和店铺搜索。', () => setScene('search'))}
        {toggle('searchSelfStore', '搜本店', '在店铺页提供仅搜索店内商品的入口。', () => setScene('search'))}
      </section>
    </div>
    <aside className="personal-preview">
      <h3><Eye />{t('实时预览')}</h3>
      <div className="personal-tabs">
        {([['member', '个人中心'], ['cart', '购物车'], ['search', '搜索']] as const).map(([id, label]) =>
          <button key={id} type="button" aria-pressed={id === scene} onClick={() => setScene(id)}>{t(label)}</button>)}
      </div>
      <div className="personal-stage">
        {scene === 'search' && <>
          <h4>{t('PC 首页')}</h4>
          <div className="personal-query">
            {shopSearch && <button type="button" onClick={() => setStore(!store)}>{t(store ? '店铺' : '商品')}<ChevronDown size={13}/></button>}
            <span>{t('请输入关键词')}</span>{!(shopSearch && store) && <Camera size={15}/>}<b><Search size={16}/></b>
          </div>
          <h4>{t('店铺页')}</h4>
          <div className="personal-query"><span>{t('搜索宝贝')}</span><b>{t('搜索')}</b>{localSearch && <b>{t('搜本店')}</b>}</div>
        </>}
        <div hidden={scene === 'search'}>
          <MobilePreview scene={scene === 'cart' ? 'cart' : 'member'} avatar={avatar} name={name} recommend={recommend} />
        </div>
      </div>
    </aside>
  </div>;
}
