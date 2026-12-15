'use client';

import { useEffect, useState} from 'react';

/**
* API 不可用独立提示页。
* 触发：服务端取数确认接口不可达（网络失败 / 502 / 503 / 504 / 超时）。
* 不依赖任何接口数据，SSR 可直接渲染；10 秒自动刷新重试，恢复后整页回到正常首页。
*/
export default function ApiUnavailablePage() {
const [seconds, setSeconds] = useState(10);

useEffect(() => {
if (seconds <= 0) {
window.location.reload();
return;
}
const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
return () => window.clearTimeout(timer);
}, [seconds]);

return (
<main className="api-down">
<style>{`
.api-down {
min-height: 100vh;
display: flex;
align-items: center;
justify-content: center;
padding: 32px 20px;
box-sizing: border-box;
font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
"Hiragino Sans GB", "Microsoft YaHei", sans-serif;
color: #1c2333;
background:
radial-gradient(720px 420px at 18% 8%, rgba(99, 132, 255, 0.20), transparent 62%),
radial-gradient(760px 460px at 86% 92%, rgba(64, 201, 184, 0.16), transparent 62%),
linear-gradient(160deg, #f6f8ff 0%, #eef2fb 52%, #f7f5ff 100%);
}
.api-down__card {
width: 100%;
max-width: 460px;
text-align: center;
padding: 48px 40px 40px;
border-radius: 24px;
background: rgba(255, 255, 255, 0.78);
border: 1px solid rgba(255, 255, 255, 0.9);
box-shadow: 0 24px 60px rgba(43, 64, 140, 0.14), 0 2px 10px rgba(43, 64, 140, 0.06);
backdrop-filter: blur(14px);
}
.api-down__icon {
width: 76px;
height: 76px;
margin: 0 auto 22px;
border-radius: 22px;
display: flex;
align-items: center;
justify-content: center;
color: #4a6cf7;
background: linear-gradient(150deg, rgba(99, 132, 255, 0.16), rgba(64, 201, 184, 0.14));
}
.api-down__status {
display: inline-flex;
align-items: center;
gap: 8px;
margin-bottom: 16px;
padding: 6px 14px;
border-radius: 999px;
font-size: 13px;
color: #8a5a12;
background: rgba(245, 176, 65, 0.16);
}
.api-down__dot {
width: 8px;
height: 8px;
border-radius: 50%;
background: #f0a832;
animation: api-down-pulse 1.6s ease-in-out infinite;
}
@keyframes api-down-pulse {
0%, 100% { opacity: 1; transform: scale(1);}
50% { opacity: 0.45; transform: scale(0.78);}
}
.api-down__title {
margin: 0 0 12px;
font-size: 28px;
font-weight: 650;
letter-spacing: 0.01em;
}
.api-down__desc {
margin: 0 0 30px;
font-size: 15px;
line-height: 1.7;
color: #5b657d;
}
.api-down__btn {
appearance: none;
border: 0;
cursor: pointer;
padding: 13px 34px;
border-radius: 999px;
font-size: 15px;
font-weight: 600;
color: #fff;
background: linear-gradient(135deg, #5b7fff, #4a6cf7 55%, #3f8fe0);
box-shadow: 0 10px 24px rgba(74, 108, 247, 0.34);
transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.api-down__btn:hover {
transform: translateY(-1px);
box-shadow: 0 14px 30px rgba(74, 108, 247, 0.40);
}
.api-down__countdown {
margin-top: 18px;
font-size: 13px;
color: #8b94ab;
}
.api-down__countdown b { color: #4a6cf7; font-weight: 650;}
@media (prefers-color-scheme: dark) {
.api-down {
color: #e8ecf7;
background:
radial-gradient(720px 420px at 18% 8%, rgba(99, 132, 255, 0.22), transparent 62%),
radial-gradient(760px 460px at 86% 92%, rgba(64, 201, 184, 0.14), transparent 62%),
linear-gradient(160deg, #11162a 0%, #141b33 52%, #191430 100%);
}
.api-down__card {
background: rgba(26, 33, 58, 0.72);
border-color: rgba(255, 255, 255, 0.08);
box-shadow: 0 24px 60px rgba(0, 0, 0, 0.42);
}
.api-down__desc { color: #a7b0c8;}
.api-down__status { color: #f3c46b; background: rgba(245, 176, 65, 0.14);}
.api-down__countdown { color: #7e89a6;}
}
`}</style>
<section className="api-down__card" role="alert" aria-live="polite">
<div className="api-down__icon" aria-hidden="true">
<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
<path d="M12 3.2 3.6 7.4v4.1c0 5 3.5 7.9 8.4 9.3 4.9-1.4 8.4-4.3 8.4-9.3V7.4L12 3.2Z" />
<path d="M12 8.2v4.4" />
<circle cx="12" cy="15.7" r="0.4" fill="currentColor" strokeWidth="2.2" />
</svg>
</div>
<div>
<span className="api-down__status">
<span className="api-down__dot" aria-hidden="true" />
正在恢复连接
</span>
</div>
<h1 className="api-down__title">服务暂时不可用</h1>
<p className="api-down__desc">商城服务正在恢复中，请稍后再试。</p>
<button className="api-down__btn" type="button" onClick={() => window.location.reload()}>
立即重试
</button>
<div className="api-down__countdown">
<b>{seconds}</b> 秒后自动重试
</div>
</section>
</main>
);
}
