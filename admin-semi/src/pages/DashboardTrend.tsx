import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { resolvePrimaryColor } from '../theme';

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

interface DashboardTrendProps {
  labels: string[];
  values: number[];
  days: number;
  compare: boolean;
  currency: boolean;
  name: string;
}

// 使用同一批连续日期，按位置对齐相邻两个周期，提示框保留各自的真实日期。
export default function DashboardTrend({ labels, values, days, compare, currency, name }: DashboardTrendProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const chart = echarts.init(node);
    const start = Math.max(0, labels.length - days);
    const current = values.slice(start);
    const previous = compare && start >= days ? values.slice(start - days, start) : [];
    const style = getComputedStyle(node);
    const dark = document.body.getAttribute('theme-mode') === 'dark';
    const primary = resolvePrimaryColor();
    const color = dark ? echarts.color.lift(primary, 0.4) : primary;
    const muted = style.getPropertyValue('--muted').trim();
    const border = style.getPropertyValue('--border').trim();
    const amount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: currency ? 2 : 0, maximumFractionDigits: currency ? 2 : 0 });
    const row = (index: number) => labels[index] + '    ' + (values[index] == null ? '—' : (currency ? '¥' : '') + amount.format(values[index]));
    chart.setOption({
      animationDuration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380,
      grid: { left: 0, right: 18, top: 14, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'axis', confine: true, renderMode: 'richText', backgroundColor: '#182237',
        borderWidth: 0, padding: [10, 14], textStyle: { color: '#fff', fontSize: 12, lineHeight: 22 },
        axisPointer: { lineStyle: { color, type: 'dashed', opacity: 0.5 } },
        formatter: (items: { dataIndex: number }[]) => {
          const index = start + items[0].dataIndex;
          return [name, row(index), ...(previous.length ? [row(index - days)] : [])].join('\n');
        },
      },
      xAxis: {
        type: 'category', data: labels.slice(start), boundaryGap: false,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: muted, margin: 14, hideOverlap: true, formatter: (s: string) => s.slice(-5).replace('-', '/') },
      },
      yAxis: {
        type: 'value', splitNumber: 4, minInterval: currency ? undefined : 1,
        splitLine: { lineStyle: { color: border, type: 'dashed' } },
        axisLabel: { color: muted, formatter: (n: number) => (currency ? '¥' : '') + n.toLocaleString('zh-CN') },
      },
      series: [
        { type: 'line', data: current, smooth: 0.28, showSymbol: current.length === 1, symbol: 'circle', symbolSize: 8,
          lineStyle: { color, width: 3 }, itemStyle: { color, borderWidth: 2, borderColor: style.getPropertyValue('--surface').trim() },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: echarts.color.modifyAlpha(color, 0.28) },
            { offset: 1, color: echarts.color.modifyAlpha(color, 0.01) },
          ]) },
        },
        ...(previous.length ? [{ type: 'line', data: previous, smooth: 0.28, showSymbol: false, symbol: 'circle',
          lineStyle: { width: 2, type: 'dashed', color: '#97a4bc' }, itemStyle: { color: '#97a4bc' } }] : []),
      ],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(node);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [labels, values, days, compare, currency, name]);
  return <div className="wb-chart" ref={host} role="img" aria-label={name} />;
}
