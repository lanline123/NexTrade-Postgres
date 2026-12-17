'use client';

// 手机版 /pcmobile：口径同 pc-semi —— 读 common/config/base 的 h5Domain，
// 桌面端 iframe 内嵌 H5（宽 458px、无手机壳阴影，对齐现 PC 视觉裁定），
// 移动设备直接跳转 H5。src 仅允许同源/h5Domain 源，path 透传其余 query。
// 注：现 layout 恒带 Header/Footer+pc2-wrap，本页在壳内居中呈现；全屏壳需改 layout（见报告建议）。
import { useEffect, useMemo, useState } from 'react';

function isMobileDevice(): boolean {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

export default function PcMobilePage() {
  const [h5Domain, setH5Domain] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch('/api/common/config/base')
      .then((r) => r.json())
      .then((json) => setH5Domain(String(json?.data?.h5Domain || '')))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);
  const h5Url = useMemo(() => {
    if (!ready) return '';
    const params = new URLSearchParams(window.location.search);
    const src = params.get('src') || '';
    const path = params.get('path') || '';
    params.delete('src');
    params.delete('path');
    const query = params.toString();
    if (src) {
      try {
        const allow = [window.location.origin];
        if (h5Domain) allow.push(new URL(h5Domain).origin);
        if (allow.includes(new URL(src).origin)) return src;
      } catch { /* fall through */ }
    }
    const base = h5Domain ? `${h5Domain.replace(/\/$/, '')}${path}` : `${window.location.origin}/mobile${path}`;
    return query ? `${base}?${query}` : base;
  }, [ready, h5Domain]);
  useEffect(() => {
    if (h5Url && isMobileDevice()) window.location.replace(h5Url);
  }, [h5Url]);
  if (!ready || !h5Url) return <div className="pc2-empty">加载中…</div>;
  return (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
      <iframe src={h5Url} title="移动端预览" allowFullScreen
        style={{ width: 458, maxWidth: '100%', height: 'calc(100vh - 180px)', minHeight: 560, border: '1px solid #eee', borderRadius: 12, background: '#fff' }} />
    </div>
  );
}
