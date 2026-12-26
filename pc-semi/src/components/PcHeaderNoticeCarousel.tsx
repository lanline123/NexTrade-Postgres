'use client';

import { useEffect, useRef, useState } from 'react';
import PcSmartLink from '@/components/PcSmartLink';
import { playNotices, type TopNotice } from '../../../shared/pc-topbar/model';

export default function NoticeRail({ notices, delay }: {
  notices: TopNotice[]; delay: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = notices.length;
  const step = (delta: number) => setIndex(i => (i + count + delta) % count);
  useEffect(() => {
    if (root.current) return playNotices(root.current, count, delay, step);
  }, [count, delay]);
  const notice = notices[index % count];
  if (!notice) return null;
  const content = <>
    <span className="nt-tag">
      {notice.pic ? <img src={notice.pic} alt={notice.title || notice.desc ? '' : '公告'} /> :
        <svg viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
          <path d="M3 7h3l9-4v13l-9-4H3zM6 12l1.5 5h-3L3 12M17 8v3" />
        </svg>}
      {notice.title && <b>{notice.title}</b>}
    </span>
    {notice.desc && <span className="nt-desc">{notice.desc}</span>}
  </>;
  return (
    <div className="nt-slot">
      <div className="nt-news" ref={root} tabIndex={count > 1 ? 0 : undefined}>
        <div className="nt-copy" key={index} title={[notice.title, notice.desc].filter(Boolean).join(' · ')}>
          {notice.href ? <PcSmartLink href={notice.href}>{content}</PcSmartLink> : <span>{content}</span>}
        </div>
      </div>
    </div>
  );
}
