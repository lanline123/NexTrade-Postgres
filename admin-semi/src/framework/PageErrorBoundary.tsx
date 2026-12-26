import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * 页面级错误边界（2026-12-18 后厨出单白屏修复，我方新增）。
 *
 * 根因：admin 部署整包替换后，已打开的旧入口仍引用旧 hash 的懒加载
 * chunk；旧 chunk 已删，服务器 SPA 回退把 index.html 以 text/html
 * 返回，动态 import 因 MIME 不符失败。React.lazy 抛错且全站无错误
 * 边界，整棵树卸载 = 整页白屏（任何未访问过的懒加载页首访都会中，
 * 后厨出单只是恰好在部署窗口被点开）。
 *
 * 口径：chunk 加载类错误自动刷新一次拿新入口（sessionStorage 时间
 * 守卫防刷新死循环，60 秒内只刷一次）；其它渲染错误显示可读兜底
 * 与手动刷新按钮，不再白屏。兜底不依赖 Semi（失败的可能正是 Semi
 * 所在 chunk），纯内联样式。
 */

const RELOAD_GUARD_KEY = 'admin_chunk_reload_at';
const RELOAD_GUARD_WINDOW_MS = 60_000;

export function isChunkLoadError(error: unknown): boolean {
  const text =
    error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|dynamically imported module|ChunkLoadError|Loading chunk|MIME type/i.test(
    text,
  );
}

/** chunk 失效时刷新一次拿新入口；守卫窗口内已刷过则返回 false 不再刷。 */
export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (Date.now() - last < RELOAD_GUARD_WINDOW_MS) return false;
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // sessionStorage 不可用时仍刷新一次，靠浏览器自身缓存口径兜底。
  }
  window.location.reload();
  return true;
}

interface PageErrorBoundaryState {
  error: Error | null;
}

export class PageErrorBoundary extends Component<
  { children: ReactNode },
  PageErrorBoundaryState
> {
  state: PageErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PageErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    if (isChunkLoadError(error)) {
      reloadOnceForChunkError();
    }
  }

  private handleManualReload = () => {
    try {
      window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
    } catch {
      // 忽略：手动刷新不受守卫限制。
    }
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    const chunkError = isChunkLoadError(this.state.error);
    return (
      <div
        style={{
          minHeight: '60vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          textAlign: 'center',
          color: '#344054',
          fontSize: 14,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 'var(--font-weight-heading)', color: '#101828' }}>
          {chunkError ? '页面已更新，正在重新加载' : '页面加载失败'}
        </div>
        <div>
          {chunkError
            ? '后台刚发布新版本，旧页面资源已失效。若未自动刷新，请点下方按钮。'
            : '页面渲染出现异常，刷新后通常可恢复。'}
        </div>
        <button
          type="button"
          onClick={this.handleManualReload}
          style={{
            padding: '6px 18px',
            border: '1px solid #d0d5dd',
            borderRadius: 6,
            background: '#fff',
            cursor: 'pointer',
            fontSize: 14,
          }}
        >
          刷新页面
        </button>
      </div>
    );
  }
}
