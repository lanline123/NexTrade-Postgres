import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isUnavailableStatus, onServiceUnavailable } from '../serviceUnavailable';

/**
 * 全屏「服务暂时不可用」提示页（我方新增，2026-12-15）。
 *
 * 后台接口不可达（网络失败/502/503/504/超时）时由请求层通知接管整页；
 * 10 秒自动重试倒计时 + 立即重试按钮，探活成功刷新回原页面。
 * 本页不依赖任何接口数据渲染，样式全部内联、图标为内联 SVG。
 */

const RETRY_SECONDS = 10;
const PROBE_PATH = '/adminapi/common/csrf/create';

async function probeService(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(PROBE_PATH, {
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });
      return !isUnavailableStatus(res.status);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export default function ServiceUnavailableGate() {
  const [visible, setVisible] = useState(false);
  const [countdown, setCountdown] = useState(RETRY_SECONDS);
  const [probing, setProbing] = useState(false);
  const probingRef = useRef(false);

  useEffect(() => onServiceUnavailable(() => setVisible(true)), []);

  const retry = useCallback(async () => {
    if (probingRef.current) return;
    probingRef.current = true;
    setProbing(true);
    const ok = await probeService();
    if (ok) {
      window.location.reload();
      return;
    }
    probingRef.current = false;
    setProbing(false);
    setCountdown(RETRY_SECONDS);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setCountdown(RETRY_SECONDS);
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void retry();
          return RETRY_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [visible, retry]);

  if (!visible) return null;

  return (
    <div
      role="alertdialog"
      aria-label="服务暂时不可用"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        background:
          'radial-gradient(720px 480px at 18% 8%, rgba(99, 140, 255, 0.22), transparent 62%),' +
          'radial-gradient(680px 520px at 86% 92%, rgba(56, 189, 248, 0.18), transparent 62%),' +
          'linear-gradient(160deg, #f4f7ff 0%, #eef3fb 46%, #e8eef8 100%)',
      }}
    >
      <style>{`
        @keyframes su-breathe {
          0%, 100% { transform: scale(1); opacity: 1; box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.45); }
          50% { transform: scale(1.18); opacity: 0.82; box-shadow: 0 0 0 7px rgba(245, 158, 11, 0); }
        }
        @keyframes su-rise {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes su-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          boxSizing: 'border-box',
          textAlign: 'center',
          background: 'rgba(255, 255, 255, 0.82)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          border: '1px solid rgba(148, 170, 220, 0.35)',
          borderRadius: 24,
          boxShadow: '0 24px 64px rgba(51, 78, 140, 0.16), 0 4px 16px rgba(51, 78, 140, 0.08)',
          padding: '44px 40px 40px',
          animation: 'su-rise 0.45s ease both',
        }}
      >
        <div
          style={{
            width: 76,
            height: 76,
            margin: '0 auto 22px',
            borderRadius: 22,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(145deg, #5b8cff 0%, #3d6df5 58%, #2f5be0 100%)',
            boxShadow: '0 14px 30px rgba(61, 109, 245, 0.35)',
          }}
        >
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M7 18.5h9.2a4.3 4.3 0 0 0 .9-8.5A6 6 0 0 0 5.6 8.6 4.6 4.6 0 0 0 7 18.5Z"
              stroke="#fff"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M12 11.2v3.1"
              stroke="#fff"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle cx="12" cy="16.9" r="1.05" fill="#fff" />
          </svg>
        </div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 14,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'rgba(245, 158, 11, 0.12)',
            color: '#b45309',
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '0.04em',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: '#f59e0b',
              animation: 'su-breathe 1.8s ease-in-out infinite',
            }}
          />
          正在恢复连接
        </div>
        <h1
          style={{
            margin: '0 0 12px',
            fontSize: 27,
            lineHeight: 1.3,
            fontWeight: 700,
            color: '#16233f',
            letterSpacing: '0.01em',
          }}
        >
          服务暂时不可用
        </h1>
        <p
          style={{
            margin: '0 0 30px',
            fontSize: 15,
            lineHeight: 1.75,
            color: '#5a6a8a',
          }}
        >
          后台服务正在恢复中，请稍后再试。
          <br />
          您的数据不会受影响。
        </p>
        <button
          type="button"
          onClick={() => void retry()}
          disabled={probing}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 9,
            minWidth: 168,
            height: 46,
            padding: '0 26px',
            border: 'none',
            borderRadius: 999,
            background: probing
              ? 'linear-gradient(145deg, #8fb0ff 0%, #6d93f7 100%)'
              : 'linear-gradient(145deg, #5b8cff 0%, #3d6df5 58%, #2f5be0 100%)',
            color: '#fff',
            fontSize: 15,
            fontWeight: 600,
            letterSpacing: '0.03em',
            cursor: probing ? 'default' : 'pointer',
            boxShadow: '0 12px 26px rgba(61, 109, 245, 0.32)',
            transition: 'transform 0.15s ease, box-shadow 0.15s ease',
          }}
        >
          {probing ? (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              style={{ animation: 'su-spin 0.8s linear infinite' }}
            >
              <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.35)" strokeWidth="2.6" />
              <path
                d="M21 12a9 9 0 0 0-9-9"
                stroke="#fff"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
          ) : null}
          {probing ? '正在重试…' : '立即重试'}
        </button>
        <div style={{ marginTop: 18, fontSize: 13, color: '#8a99b8' }}>
          {probing ? '正在确认服务状态' : `${countdown} 秒后自动重试`}
        </div>
      </div>
    </div>
  );
}
