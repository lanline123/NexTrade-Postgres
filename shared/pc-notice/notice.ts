// Shared by the editor and both PC storefronts. Keep this module independent of React versions.
type Data = Record<string, any>;
export interface NoticeItem {
  text: string;
  link?: Data | string;
}

export const themes = {
  classic: { itemBackgroundColor: '#fff8e6', textColor: '#71420e', fontWeight: 400 },
  simple: { itemBackgroundColor: '#ffffff', textColor: '#344054', fontWeight: 400 },
  marketing: { itemBackgroundColor: '', textColor: '#ffffff', fontWeight: 600 },
};

export const spacing = { boxPadding: 0, boxPaddingTop: 0, boxPaddingBottom: 0, contentPadding: 14 };
export const defaultFrame = {
  ...themes.classic, ...spacing, itemHeight: 40, itemRadius: 6, boxRadius: 0,
  fontSize: 14, iconSize: 18, backgroundColor: '#ffffff', innerPadding: 0,
};

export function noticeItems(data: Data): NoticeItem[] {
  if (!Array.isArray(data.noticeList) || (!data.noticeList.length && data.text)) return [{ text: String(data.text ?? ''), link: data.link }];
  return data.noticeList.filter(Boolean).map(item => ({
    ...item, text: String(item.text ?? item.picTitle ?? ''), link: item.link ?? item.picLink,
  }));
}

export function noticeData(data: Data) {
  const frame = data.frame || {};
  const template: keyof typeof themes = data.template === 'marketing' || data.template === 'simple' ? data.template : 'classic';
  // Saved single announcements used different defaults. Preserve explicit zeros and old top-level margins.
  const legacy = !data.template;
  const style: Data = {
    ...defaultFrame,
    ...(legacy ? {
      textColor: '#555555', itemBackgroundColor: '#f3f7ff', itemHeight: 35, itemRadius: 4,
      iconSize: 16, fontWeight: 500, boxPadding: data.boxPadding ?? 10, boxPaddingTop: data.boxPaddingTop ?? 5,
      boxPaddingBottom: data.boxPaddingBottom ?? 5, boxRadius: data.boxRadius ?? 0, backgroundColor: data.backgroundColor || '#ffffff',
    } : themes[template]),
    ...frame,
  };
  const items = noticeItems(data).filter(item => item.text.trim());
  const mode = data.playMode === 'horizontal' ? 'horizontal'
    : data.playMode === 'vertical' && items.length > 1 ? 'vertical' : 'static';
  const size = (key: string) => Math.max(0, Number(style[key]) || 0);
  const icon = typeof data.icoPic === 'string' ? data.icoPic : data.icoPic?.picUrl || data.icoPic?.picThumb;
  const showIcon = Number(data.showIcon ?? (legacy && !icon ? 0 : 1)) === 1;
  return {
    style, mode, items: mode === 'static' ? items.slice(0, 1) : items,
    interval: Math.max(1, Math.min(30, Number(data.interval) || 4)),
    speed: Math.max(20, Math.min(200, Number(data.speed) || 60)),
    pause: Number(data.pauseOnHover ?? 1) === 1,
    showIcon, icon: showIcon ? icon : '',
    builtInIcon: showIcon && !icon,
    more: Number(data.showMore) === 1 && data.moreLink && Object.keys(data.moreLink).length ? data.moreLink : null,
    outer: {
      padding: `${size('boxPaddingTop')}px ${size('boxPadding')}px ${size('boxPaddingBottom')}px`,
      backgroundColor: style.backgroundColor, borderRadius: size('boxRadius'),
    },
    bar: {
      color: style.textColor, backgroundColor: style.itemBackgroundColor || (template === 'marketing' ? 'var(--main-bg, #1456f0)' : 'transparent'),
      fontSize: size('fontSize'), fontWeight: Number(style.fontWeight), height: size('itemHeight'),
      borderRadius: size('itemRadius'), padding: `0 ${size('contentPadding')}px`,
      boxShadow: template === 'simple' ? 'inset 0 0 0 1px #e4e7ec' : undefined,
    },
    iconSize: Math.min(size('iconSize'), size('itemHeight')),
  };
}

export function noticeHref(link: Data | string | undefined, format: (target: Data | string) => string) {
  if (!link || !Object.keys(link).length) return '';
  if (typeof link === 'string') return format(link);
  if (link.path === 'decorate') return Number(link.id) > 0 ? '/activity?id=' + Number(link.id) : '';
  return format(link.path ? link : link.link || '');
}

// A second copy follows the first so the last frame joins the first without a jump.
export function playNotice(track: HTMLElement | null, mode: string, pause: boolean, interval: number, speed: number) {
  if (!track || mode === 'static' || !track.animate) return;
  const group = track.firstElementChild as HTMLElement;
  const measured = mode === 'horizontal' ? group : track;
  const bar = track.closest('.nt-notice__bar')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let animation: Animation | undefined;
  function updatePause() {
    if (!animation) return;
    if (bar.querySelector(':focus-visible') || (pause && bar.matches(':hover'))) animation.pause();
    else {
      track!.parentElement!.scrollTo(0, 0);
      animation.play();
    }
  }
  function start() {
    animation?.cancel();
    animation = undefined;
    if (reduced.matches || !measured.offsetWidth || !measured.offsetHeight) return;
    if (mode === 'horizontal') {
      animation = track!.animate([{ transform: 'translateX(0)' }, { transform: `translateX(-${group.offsetWidth}px)` }],
        { duration: group.offsetWidth * 1000 / speed, iterations: Infinity });
    } else {
      const count = group.childElementCount;
      const frames: Keyframe[] = [];
      for (let i = 0; i < count; i++) {
        const transform = `translateY(-${i * 100}%)`;
        frames.push({ transform, offset: i / count }, { transform, offset: (i + 1 - 0.35 / interval) / count, easing: 'ease-in-out' });
      }
      frames.push({ transform: `translateY(-${count * 100}%)`, offset: 1 });
      animation = track!.animate(frames, { duration: interval * count * 1000, iterations: Infinity });
    }
    updatePause();
  }
  const observer = new ResizeObserver(start);
  observer.observe(measured);
  reduced.addEventListener('change', start);
  const events = ['mouseenter', 'mouseleave', 'focusin', 'focusout'];
  events.forEach(event => bar.addEventListener(event, updatePause));
  return () => {
    observer.disconnect();
    animation?.cancel();
    reduced.removeEventListener('change', start);
    events.forEach(event => bar.removeEventListener(event, updatePause));
  };
}
