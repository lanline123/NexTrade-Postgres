'use client';

import { useEffect, useRef } from 'react';
import { imageFormat } from '@/lib/image';
import { urlFormat } from '@/lib/link';
import type { ModuleProps } from './shared';
import { useTranslation } from 'react-i18next';
import { noticeData, noticeHref, playNotice } from '../../../../../shared/pc-notice/notice';
import '../../../../../shared/pc-notice/notice.css';

export function Notice({ module }: ModuleProps) {
  const { t } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const { mode, items, interval, speed, pause, icon, iconSize, builtInIcon, outer, bar, more } = noticeData(module);
  useEffect(() => playNotice(track.current, mode, pause, interval, speed), [mode, items.length, pause, interval, speed]);
  if (!items.length) return null;
  const moreUrl = noticeHref(more, urlFormat);
  return (
    <div className="nt-notice" style={outer}>
      <div className="nt-notice__bar" style={bar}>
        {icon ? <img className="nt-notice__icon" style={{ width: iconSize, height: iconSize }} alt="" src={imageFormat(icon)} />
          : builtInIcon && <i className="nt-notice__icon" style={{ width: iconSize, height: iconSize }} aria-hidden="true" />}
        <div className="nt-notice__window">
          <div className="nt-notice__track" data-mode={mode} ref={track}>
            {(mode === 'static' ? [false] : [false, true]).map(copy => (
              <div className="nt-notice__group" key={Number(copy)} aria-hidden={copy || undefined}>
                {items.map(({ text, link }, index) => {
                  const href = noticeHref(link, urlFormat);
                  return href
                    ? <a className="nt-notice__entry" key={index} href={href} tabIndex={copy ? -1 : undefined} title={text}><span>{text}</span></a>
                    : <div className="nt-notice__entry" key={index} title={text}><span>{text}</span></div>;
                })}
              </div>
            ))}
          </div>
        </div>
        {moreUrl && <a className="nt-notice__more" href={moreUrl}>{t('更多')} ›</a>}
      </div>
    </div>
  );
}
