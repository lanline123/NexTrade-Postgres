import { useEffect, useRef, useState } from 'react';
import Local from '@icon-park/react/es/icons/Local';
import ShoppingCart from '@icon-park/react/es/icons/ShoppingCart';
import Bill from '@icon-park/react/es/icons/Bill';
import Remind from '@icon-park/react/es/icons/Remind';
import Earth from '@icon-park/react/es/icons/Earth';
import Down from '@icon-park/react/es/icons/Down';
import { barColors, barStyle, memberLinks, palettes, playNotices, rotationDelay, topNotices } from '../../../shared/pc-topbar/model';
import '../../../shared/pc-topbar/bar.css';
import './pc-topbar.css';

type Header = Record<string, any>;
type Translate = (text: string) => string;

export function TopBarPalettes({ header, onChange, t }: { header: Header; onChange: (value: Header) => void; t: Translate }) {
  const current = barColors(header);
  return <div className="nt-palettes">
    {palettes.map(({ name, colors }) => {
      const active = Object.entries(colors).every(([key, value]) => current[key as keyof typeof current].toLowerCase() === value);
      return <button type="button" key={name} aria-pressed={active} onClick={() => onChange({ ...header, ...colors })}>
        <span className="nt-sample" style={barStyle(colors)}>
          <i /><i /><i /><i />
        </span>
        <span>{t(name)}{active && <b aria-hidden="true">✓</b>}</span>
      </button>;
    })}
  </div>;
}

export function TopBarPreview({ header, region, t }: { header: Header; region: string; t: Translate }) {
  const enabled = (key: string) => Number(header[key] ?? 1) !== 0;
  const notices = topNotices(header.benefitNoticeGroups);
  const count = notices.length;
  const delay = rotationDelay(header.benefitInterval);
  const root = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const step = (delta: number) => setIndex(i => (i + count + delta) % count);
  useEffect(() => {
    if (root.current) return playNotices(root.current, count, delay, step);
  }, [count, delay]);
  const item = notices[index % count];
  const user = enabled('showTopMenuBar') && enabled('showTopUserMenu');
  const left = enabled('showTopRegion') || enabled('showTopMemberName');
  const cart = !enabled('rightCartShow') && enabled('topMenuCartShow');
  const member = user && enabled('showTopMemberCenter');
  const right = cart || enabled('showTopMenuBar') || enabled('showTopSiteNav');
  if (!item && !left && !right) return null;
  return <div className="nt-bar nt-preview" style={barStyle(header)}>
    <div className="nt-row">
      {left && <div className="nt-side nt-start">
        {enabled('showTopRegion') && <span><Local size={14} />{region || t('全国')}</span>}
        {enabled('showTopMemberName') && <span>{t('你好,请登录')}<i />{t('注册')}</span>}
      </div>}
      {item && <div className="nt-slot"><div className="nt-news" ref={root} tabIndex={count > 1 ? 0 : undefined}>
        <div key={index} className="nt-copy" title={[item.title, item.desc].filter(Boolean).join(' · ')}>
          <span>
            <span className="nt-tag">
              {item.pic ? <img src={item.pic} alt="" /> : <svg viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
                <path d="M3 7h3l9-4v13l-9-4H3zM6 12l1.5 5h-3L3 12M17 8v3" />
              </svg>}
              {item.title && <b>{item.title}</b>}
            </span>
            {item.desc && <span className="nt-desc">{item.desc}</span>}
          </span>
        </div>
      </div></div>}
      {right && <div className="nt-side nt-end">
        {cart && <span><ShoppingCart size={16} />{t('购物车')}</span>}
        {member && <span className="nt-popup" tabIndex={0}>{t('会员中心')}<Down size={12} />
          <span className="nt-menu">{memberLinks(header.memberCenterItems, enabled('showTopOrders'), t).map(entry =>
            <span key={entry.link}>{entry.title}</span>)}</span>
        </span>}
        {user && enabled('showTopMessage') && <span className="nt-inbox" title={t('站内消息')} aria-label={t('站内消息')}>
          <Remind size={17} />{header.msgUnread > 0 && <i className="nt-unread" />}
        </span>}
        {user && !member && enabled('showTopOrders') && <span><Bill size={15} />{t('我的订单')}</span>}
        {enabled('showTopSiteNav') && <span>{t('站点导航')}<Down size={12} /></span>}
        <span className="nt-popup" tabIndex={0}><Earth size={14} />中文 / CNY<Down size={12} />
          <span className="nt-menu"><span>{t('语言')}　中文</span><span>{t('货币')}　CNY</span></span>
        </span>
      </div>}
    </div>
  </div>;
}
