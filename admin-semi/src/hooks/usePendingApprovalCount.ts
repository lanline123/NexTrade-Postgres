import { useEffect, useState } from 'react';
import { apiGet } from '../api';

interface PendingApprovalsResponse {
  records?: unknown[];
  total?: number;
}

/**
 * AI 审批中心待审批计数（供左侧菜单角标 / 顶栏消息红点 / 消息中心入口条共用）。
 *
 * 计数口径与审批中心页面（pages/AiMcpApprovals）完全一致：同一个接口
 * `GET /ai/mcp/approvals`、同一个 `status=pending` 过滤；后端返回的 `total`
 * 就是该状态下的总数，这里只取 size=1，避免把整页审批参数明细拉回来。
 *
 * 行为：挂载立即拉一次，之后每 60 秒轮询。2026-12-10 首屏治理：去掉 refreshKey
 * 的切页重拉（此前每次路由切换两个角标各重拉一次）；新鲜度上限即轮询周期 60 秒。
 * refreshKey 参数保留仅为兼容既有调用签名，不再产生任何效果。
 * 拉取失败静默处理——保留上一次的计数（首次失败即 0，角标不显示），
 * 绝不向上抛错影响后台主流程。本 hook 只在登录后的 AdminLayout 内使用，登录页不会请求。
 */
export function usePendingApprovalCount(_refreshKey?: unknown): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void apiGet<PendingApprovalsResponse>('/ai/mcp/approvals', { status: 'pending', size: 1 })
        .then((res) => {
          if (!alive) return;
          const total =
            typeof res?.total === 'number'
              ? res.total
              : Array.isArray(res?.records)
                ? res.records.length
                : 0;
          setCount(Math.max(0, total));
        })
        .catch(() => {
          // 静默：审批接口异常时不动角标
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return count;
}
