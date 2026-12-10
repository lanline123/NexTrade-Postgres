import { cache } from 'react';

/**
 * 首页链路服务端分段计时（HP-10）。
 *
 * 三段口径（与阶段一审计报告第五节的观测点对齐，阶段六同法对比）：
 * - `layout`：RootLayout 数据段总耗时（头部预取 + 主题 + 运营代码 + 地区种子 + 语言包）；
 * - `decorate`：首页 getHomeDecorate 取数耗时；
 * - `prefetch`：首页关键模块服务端预取耗时（非关键模块已改为非阻塞，不计入）。
 *
 * 响应头与内联双通道（会员中心性能专项阶段 0 补齐）：
 * - middleware 能观测的段（middleware 自身耗时 + 路由类 member/public）
 *   经标准 Server-Timing 响应头透传（见 middleware.ts）；
 * - React 渲染分段（layout/region/footer 等）Next 14 无设置响应头 API，
 *   沿用内联通道：首页与会员页 HTML 内嵌 `<script id="pc-server-timing">`
 *   JSON（curl 可采集），页脚段另打一行结构化服务端日志。
 * 只含段名与毫秒，不含用户/业务数据。决策依据见
 * docs/performance/rendering-strategy-decision.md 决策七。
 */

export interface ServerTimingEntry {
  name: string;
  /** 毫秒，保留一位小数 */
  dur: number;
}

class ServerTimingCollector {
  private entries: ServerTimingEntry[] = [];

  mark(name: string, durMs: number): void {
    this.entries.push({ name, dur: Math.round(durMs * 10) / 10 });
  }

  list(): ServerTimingEntry[] {
    return [...this.entries];
  }

  /** Server-Timing 头值形态（`name;dur=ms` 逗号拼接），日志与对比口径统一用它。 */
  serialize(): string {
    return this.entries.map((entry) => `${entry.name};dur=${entry.dur}`).join(', ');
  }
}

/** 请求级收集器：React cache 保证同一次请求内 layout 与 page 拿到同一实例。 */
export const getServerTiming = cache(() => new ServerTimingCollector());

/** 首页内联计时脚本的 id（阶段六采集脚本按此定位）。 */
export const SERVER_TIMING_SCRIPT_ID = 'pc-server-timing';
