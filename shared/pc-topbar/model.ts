type Header = Record<string, unknown>;
export function palette(name: string, background: string, menu: string, accent: string, detail: string, hover: string) {
  return { name, colors: {
    benefitBarBackgroundColor: background, topMenuTextColor: menu, benefitTitleColor: accent,
    benefitDescColor: detail, topMenuTextHoverColor: hover,
  } };
}

export const palettes = [
  palette('雾岩灰', '#f4f4f5', '#414146', '#323238', '#57575e', '#111113'),
  palette('云雾蓝', '#f1f5fc', '#35445e', '#235aca', '#475e80', '#1449bc'),
  palette('松石绿', '#edf8f4', '#234a42', '#00755e', '#3e665e', '#005e4c'),
  palette('杏仁橙', '#fff5e9', '#553c2f', '#ac480b', '#795741', '#993802'),
  palette('黛青夜', '#112e35', '#d6e9e9', '#78ead1', '#c2dbdc', '#91ffe3'),
  palette('午夜蓝', '#17223e', '#dce6ff', '#a6c5ff', '#c7d5f2', '#ffffff'),
  palette('曜石金', '#242325', '#eee9e2', '#f5cf8f', '#e0d3c1', '#ffe2ae'),
];

export function barColors(header: Header) {
  const menu = String(header.topMenuTextColor || '');
  return {
    benefitBarBackgroundColor: String(header.benefitBarBackgroundColor || '#1a1a1a'),
    topMenuTextColor: menu || '#ffffffd6',
    topMenuTextHoverColor: String(header.topMenuTextHoverColor || '#ffffff'),
    benefitTitleColor: String(header.benefitTitleColor || menu || '#ffffff'),
    benefitDescColor: String(header.benefitDescColor || menu || '#ffffffcc'),
  };
}

export function barStyle(header: Header) {
  const c = barColors(header);
  return {
    backgroundColor: c.benefitBarBackgroundColor,
    color: c.topMenuTextColor,
    '--pc-header-top-menu-hover-color': c.topMenuTextHoverColor,
    '--nt-accent': c.benefitTitleColor,
    '--nt-detail': c.benefitDescColor,
  };
}

export interface TopNotice { pic: string; title: string; desc: string; href: string }
export function topNotices(groups: unknown): TopNotice[] {
  if (!Array.isArray(groups)) return [];
  return groups.flatMap(group => Array.isArray(group?.notices) ? group.notices : [])
    .map(item => ({
      pic: String(item?.picUrl || item?.picThumb || ''),
      title: String(item?.picTitle || '').trim(),
      desc: String(item?.picDesc || '').trim(),
      href: String(item?.picLink?.link || item?.picLink?.appLink || ''),
    }))
    .filter(item => item.pic || item.title || item.desc);
}

export function rotationDelay(value: unknown) {
  const seconds = Number(value ?? 5);
  return [3, 5, 8].includes(seconds) ? seconds * 1000 : 5000;
}

// Shared by the editor and storefront. A manual choice gets a full reading interval.
export function playNotices(root: HTMLElement, count: number, delay: number, step: (delta: number) => void) {
  if (count < 2) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer: number | undefined;
  let disposed = false;
  function schedule() {
    window.clearTimeout(timer);
    if (disposed || !delay || motion.matches || document.hidden || (root.matches(':hover') || root.querySelector(':focus-visible'))) return;
    timer = window.setTimeout(() => { step(1); schedule(); }, delay);
  }
  function blur() { queueMicrotask(() => { if (root.isConnected) schedule(); }); }
  function key(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  }
  root.addEventListener('keydown', key);
  root.addEventListener('mouseenter', schedule);
  root.addEventListener('mouseleave', schedule);
  root.addEventListener('focusin', schedule);
  root.addEventListener('focusout', blur);
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', schedule);
  schedule();
  return () => {
    disposed = true;
    window.clearTimeout(timer);
    root.removeEventListener('keydown', key);
    root.removeEventListener('mouseenter', schedule);
    root.removeEventListener('mouseleave', schedule);
    root.removeEventListener('focusin', schedule);
    root.removeEventListener('focusout', blur);
    document.removeEventListener('visibilitychange', schedule);
    motion.removeEventListener('change', schedule);
  };
}

/** Standard destinations come first. Keep custom entries without duplicating legacy URLs. */
export function memberLinks(configured: unknown, orders: boolean, t: (key: string) => string) {
  const items = [
    { title: t('我的订单'), link: '/member/order/list' },
    { title: t('商品收藏'), link: '/member/collectproduct/list' },
    { title: t('浏览记录'), link: '/member/browsinghistory/list' },
    { title: t('我的优惠券'), link: '/member/coupon/list' },
  ];
  const seen = new Set(items.map(item => item.link));
  if (!orders) items.shift();
  if (Array.isArray(configured)) {
    for (const item of configured) {
      const link = String(item?.picLink?.link || item?.picLink?.appLink || item?.link || '').trim();
      const title = String(item?.picTitle || item?.title || '').trim();
      const key = link.replace(/\/$/, '').toLowerCase();
      if (!link || !title || seen.has(key)) continue;
      seen.add(key);
      items.push({ title, link });
    }
  }
  return items;
}
