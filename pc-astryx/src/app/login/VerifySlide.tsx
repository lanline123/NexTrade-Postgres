'use client';

/**
 * 行为验证码（滑块拼图，原版有）：移植 pc-semi src/components/VerifySlide.tsx，
 * 去 Semi Toast / i18n，样式改内联（不碰 globals.css，避免与其他线撞文件）。
 *
 * 协议（与后端 crates/services/src/system/captcha.rs 对齐，同 pc-semi）：
 * - GET  /api/common/verification/captcha → { originalImageBase64, jigsawImageBase64,
 *                                            token, secretKey, captchaType }
 * - POST /api/common/verification/check    → { captchaType, pointJson, token }
 *   pointJson = AES-ECB(secretKey, JSON.stringify({x, y:5.0}))，Base64
 * - 校验成功后 captchaVerification = AES-ECB(secretKey, `${token}---${JSON}`)，
 *   登录/发短信时随 verifyToken 提交（后端 signin 字段 captchaVerification 的别名）。
 * 由父组件受控打开：密码登录提交前 / 短信发码前主动弹，登录回 code=1002 时兜底重弹。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { aesEncrypt } from './crypto';

interface CaptchaData {
  originalImageBase64?: string;
  jigsawImageBase64?: string;
  token?: string;
  secretKey?: string;
  captchaType?: string;
}

interface VerifySlideProps {
  /** 成功回调，参数为 captchaVerification（提交时作 verifyToken，一次性） */
  onSuccess: (verifyToken: string) => void;
  onError?: () => void;
  open: boolean;
  onClose: () => void;
}

const IMG_WIDTH = 310;
const IMG_HEIGHT = 155;

export default function VerifySlide({ onSuccess, onError, open, onClose }: VerifySlideProps) {
  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [moveLeft, setMoveLeft] = useState(0);
  const [status, setStatus] = useState<'idle' | 'moving' | 'success' | 'fail'>('idle');
  const [error, setError] = useState('');
  const trackRef = useRef<HTMLDivElement | null>(null);

  // 拖动位置同时存 state（渲染）与 ref（校验读最新值，避免 mouseup 时闭包旧值，理由同 pc-semi）。
  const moveLeftRef = useRef(0);
  const startXRef = useRef(0);
  const draggingRef = useRef(false);
  const statusRef = useRef<'idle' | 'moving' | 'success' | 'fail'>('idle');
  const trackWidthRef = useRef(0);
  const pendingLeftRef = useRef<number | null>(null);
  const rafRef = useRef(0);

  const setMove = (value: number) => {
    moveLeftRef.current = value;
    setMoveLeft(value);
  };

  const setStatusBoth = (next: 'idle' | 'moving' | 'success' | 'fail') => {
    statusRef.current = next;
    setStatus(next);
  };

  const loadCaptcha = useCallback(async () => {
    setLoading(true);
    setStatusBoth('idle');
    setMove(0);
    setError('');
    try {
      const response = await fetch('/api/common/verification/captcha', { credentials: 'include' });
      const json = await response.json().catch(() => ({}));
      const data = (json?.data ?? json) as CaptchaData;
      if (!data?.token) throw new Error(json?.msg || '验证码加载失败');
      setCaptcha(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : '验证码加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadCaptcha();
  }, [open, loadCaptcha]);

  const startDrag = (clientX: number) => {
    if (statusRef.current === 'success' || statusRef.current === 'fail' || checking) return;
    draggingRef.current = true;
    startXRef.current = clientX - moveLeftRef.current;
    trackWidthRef.current = trackRef.current?.clientWidth || IMG_WIDTH;
  };

  // mousemove 合帧：位置入队、每动画帧最多应用一次（同 pc-semi，避免强制同步布局卡顿）。
  const moveDrag = (clientX: number) => {
    if (!draggingRef.current) return;
    const max = Math.max(0, (trackWidthRef.current || IMG_WIDTH) - 48);
    const next = Math.max(0, Math.min(max, clientX - startXRef.current));
    pendingLeftRef.current = next;
    if (statusRef.current !== 'moving') setStatusBoth('moving');
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        if (pendingLeftRef.current !== null) {
          setMove(pendingLeftRef.current);
          pendingLeftRef.current = null;
        }
      });
    }
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (pendingLeftRef.current !== null) {
      setMove(pendingLeftRef.current);
      pendingLeftRef.current = null;
    }
    if (statusRef.current !== 'moving') return;
    void verify(moveLeftRef.current);
  };

  // window 级拖动监听（拖出轨道仍可拖、松开必校验），经 handlersRef 转发最新处理器（同 pc-semi）。
  const handlersRef = useRef({ moveDrag, endDrag });
  useEffect(() => {
    handlersRef.current = { moveDrag, endDrag };
  });

  useEffect(() => {
    if (!open) return undefined;
    const onWinMove = (event: MouseEvent) => handlersRef.current.moveDrag(event.clientX);
    const onWinUp = () => handlersRef.current.endDrag();
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touch) handlersRef.current.moveDrag(touch.clientX);
    };
    const onTouchEnd = () => handlersRef.current.endDrag();
    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      pendingLeftRef.current = null;
    };
  }, [open]);

  const verify = useCallback(
    async (left: number) => {
      const token = captcha?.token;
      const secretKey = captcha?.secretKey;
      if (!token) return;
      setChecking(true);
      const imgWidth = trackWidthRef.current || trackRef.current?.clientWidth || IMG_WIDTH;
      const x = (left * IMG_WIDTH) / imgWidth;
      const point = JSON.stringify({ x, y: 5.0 });
      const pointJson = secretKey ? aesEncrypt(point, secretKey) : point;
      try {
        const response = await fetch('/api/common/verification/check', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ captchaType: captcha?.captchaType || 'blockPuzzle', pointJson, token }),
        });
        const json = await response.json().catch(() => ({}));
        if (json?.code !== undefined && json.code !== 0) {
          throw new Error(json?.msg || json?.message || '验证失败');
        }
        setStatusBoth('success');
        const verification = secretKey ? aesEncrypt(`${token}---${point}`, secretKey) : `${token}---${point}`;
        setTimeout(() => {
          onSuccess(verification);
          onClose();
        }, 400);
      } catch (e) {
        setStatusBoth('fail');
        setError(e instanceof Error ? e.message : '验证失败，请拖动滑块对齐拼图');
        onError?.();
        setTimeout(() => {
          void loadCaptcha();
        }, 1000);
      } finally {
        setChecking(false);
        draggingRef.current = false;
      }
    },
    [captcha, loadCaptcha, onClose, onError, onSuccess],
  );

  if (!open) return null;

  const sliderBg = status === 'success' ? '#d2f4ef' : status === 'fail' ? '#fce1e1' : '#fff';
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1200, display: 'flex',
        alignItems: 'center', justifyContent: 'center', background: 'rgba(16,24,40,.45)',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 360, maxWidth: '94vw', padding: 20, borderRadius: 12,
          background: '#fff', boxShadow: '0 12px 40px rgba(16,24,40,.2)', boxSizing: 'border-box',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <span style={{ color: '#101828', fontSize: 15, fontWeight: 600 }}>请完成安全验证</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            style={{ width: 26, height: 26, border: 0, borderRadius: 6, background: 'transparent', color: '#667085', fontSize: 19, lineHeight: 1, cursor: 'pointer' }}
          >
            ×
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '60px 0', color: '#98a2b3', fontSize: 13, textAlign: 'center' }}>加载中...</div>
        ) : (
          <>
            <div
              style={{
                position: 'relative', overflow: 'hidden', borderRadius: 8, background: '#f2f3f5',
                boxShadow: 'inset 0 0 0 1px rgba(16,24,40,.08)', cursor: 'grab',
                userSelect: 'none', touchAction: 'none', width: IMG_WIDTH, height: IMG_HEIGHT, margin: '0 auto',
              }}
              ref={trackRef}
              onMouseDown={(event) => startDrag(event.clientX)}
              onMouseMove={(event) => moveDrag(event.clientX)}
              onMouseUp={endDrag}
              onMouseLeave={endDrag}
              onTouchStart={(event) => startDrag(event.touches[0]?.clientX ?? 0)}
              onTouchMove={(event) => {
                const touch = event.touches[0];
                if (touch) moveDrag(touch.clientX);
              }}
              onTouchEnd={endDrag}
            >
              {captcha?.originalImageBase64 ? (
                <img
                  src={`data:image/png;base64,${captcha.originalImageBase64}`}
                  alt=""
                  draggable={false}
                  style={{ display: 'block', width: '100%', height: '100%' }}
                />
              ) : null}
              {captcha?.jigsawImageBase64 ? (
                <img
                  src={`data:image/png;base64,${captcha.jigsawImageBase64}`}
                  alt=""
                  draggable={false}
                  style={{
                    position: 'absolute', top: 0, left: 0, height: IMG_HEIGHT, cursor: 'grab',
                    willChange: 'transform', transform: `translateX(${moveLeft}px)`,
                    filter:
                      status === 'success'
                        ? 'drop-shadow(0 0 4px #52ccba)'
                        : status === 'fail'
                          ? 'drop-shadow(0 0 4px #d9534f)'
                          : 'drop-shadow(0 2px 6px rgba(16,24,40,.35))',
                  }}
                />
              ) : null}
              <button
                type="button"
                onClick={() => void loadCaptcha()}
                aria-label="刷新"
                style={{
                  position: 'absolute', top: 8, right: 8, width: 28, height: 28, border: 0,
                  borderRadius: '50%', background: 'rgba(255,255,255,.85)', color: '#344054',
                  fontSize: 16, cursor: 'pointer',
                }}
              >
                ↻
              </button>
            </div>

            <div
              style={{
                position: 'relative', height: 40, margin: '14px auto 0', width: IMG_WIDTH,
                border: '1px solid #e4e7ec', borderRadius: 8, background: '#f7f8fa',
                cursor: 'grab', touchAction: 'none',
              }}
            >
              <div
                style={{
                  position: 'absolute', top: 0, left: 0, bottom: 0,
                  borderRadius: '8px 0 0 8px', background: '#d2f4ef', width: moveLeft + 48,
                }}
              />
              <div
                style={{
                  position: 'absolute', top: -1, left: moveLeft, width: 46, height: 40,
                  border: '1px solid #e4e7ec', borderRadius: 8, background: sliderBg,
                  color: status === 'idle' || status === 'moving' ? '#344054' : '#fff',
                  fontSize: 17, lineHeight: '38px', textAlign: 'center', cursor: 'grab',
                  userSelect: 'none', touchAction: 'none', boxShadow: '0 2px 8px rgba(16,24,40,.16)',
                }}
                onMouseDown={(event) => startDrag(event.clientX)}
                onMouseMove={(event) => moveDrag(event.clientX)}
                onMouseUp={endDrag}
                onTouchStart={(event) => startDrag(event.touches[0]?.clientX ?? 0)}
                onTouchEnd={endDrag}
              >
                {status === 'success' ? '✓' : status === 'fail' ? '✕' : '⇢'}
              </div>
              <span
                style={{
                  position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)',
                  color: '#98a2b3', fontSize: 13, textAlign: 'center', pointerEvents: 'none',
                }}
              >
                {status === 'success' ? '验证成功' : status === 'fail' ? '验证失败，请重试' : '拖动滑块完成拼图'}
              </span>
            </div>
            {error ? (
              <div role="alert" style={{ color: '#e1251b', fontSize: 13, marginTop: 10, textAlign: 'center' }}>
                {error}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
