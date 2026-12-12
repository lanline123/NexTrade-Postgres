<template>
    <view class="tig-chart-container">
        <view class="tig-chart" :style="{ height: addUnit(height) }">
            <canvas :id="canvasId" :canvas-id="canvasId" class="tig-chart__canvas" @touchstart="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd"></canvas>
        </view>
        <view v-if="(chartData?.series?.length || 0) > 1" class="chart-legend">
            <view v-for="(item, index) in chartData.series" :key="index" class="legend-item">
                <view class="legend-line-box">
                    <view class="legend-line" :style="{ backgroundColor: legendColor(index) }"></view>
                    <view class="legend-dot" :style="{ borderColor: legendColor(index) }"></view>
                </view>
                <text class="legend-text">{{ item.name }}</text>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { getCurrentInstance, onMounted, onUnmounted, watch } from "vue";
import uCharts from "@qiun/ucharts";

// 原产物内嵌 uCharts v2.5.0-20230101，本组件为其 tig-chart 封装（配置数值照原 chunk）
const props = withDefaults(
    defineProps<{ canvasId?: string; type?: string; chartData?: any; opts?: any; height?: number }>(),
    {
        canvasId: () => (uni as any).$u.guid(16),
        type: "mix",
        opts: () => ({}),
        height: 240
    }
);

const instance = getCurrentInstance();
let chart: any = null;
let creating = false;

const colors = ["#5B8FF9", "#3FC8BE", "#FAC858", "#EE6666"];
const legendColor = (index: number) => colors[index % colors.length];
const addUnit = (value: any) => (uni as any).$u.addUnit(value);

const withLegendShape = (series: any[] = []) => series.map((item: any) => ({ legendShape: "circle", ...item }));

const trimSeries = (categories: any[] = [], series: any[] = []) => {
    const count = categories.length;
    if (count <= 0) return series;
    return series.map((item: any) => {
        const data = Array.isArray(item.data) ? item.data : [];
        return data.length > count ? { ...item, data: data.slice(0, count) } : item;
    });
};

const buildChartOptions = (width: number, height: number, context: any, pixelRatio: number, canvas2d: boolean) => {
    const categories = props.chartData?.categories || [];
    const series = props.chartData?.series || [];
    const enableScroll = categories.length > 7;
    return {
        type: props.type,
        context,
        canvas2d,
        pixelRatio,
        width,
        height,
        categories,
        series: withLegendShape(trimSeries(categories, series)),
        animation: true,
        background: "#FFFFFF",
        color: colors,
        padding: [15, 12, 0, 4],
        dataLabel: true,
        dataPointShape: true,
        dataPointShapeType: "hollow",
        enableScroll,
        legend: {
            show: false
        },
        xAxis: {
            disableGrid: true,
            fontSize: 11,
            fontColor: "#86909C",
            axisLine: false,
            axisLineColor: "transparent",
            scrollShow: false,
            itemCount: 7,
            scrollAlign: "left"
        },
        yAxis: {
            disabled: false,
            disableGrid: false,
            gridType: "dash",
            dashLength: 4,
            gridColor: "#F2F3F5",
            fontColor: "#86909C",
            splitNumber: 5,
            axisLine: false,
            axisLineColor: "transparent",
            data: [
                {
                    min: 0
                }
            ]
        },
        extra: {
            mix: {
                column: {
                    width: 20
                },
                area: {
                    gradient: true,
                    opacity: 0.08
                },
                line: {
                    width: 2
                }
            },
            line: {
                type: "curve",
                width: 2,
                activeType: "hollow"
            },
            area: {
                type: "curve",
                opacity: 0.08,
                gradient: true,
                activeType: "hollow"
            },
            tooltip: {
                showBox: true,
                fontSize: 12
            }
        },
        ...props.opts
    };
};

const createChart = async (retry = 0) => {
    if (creating || chart) return;
    if (!props.chartData?.categories?.length || !props.chartData?.series?.length) return;
    creating = true;
    const rect: any = await new Promise((resolve) => {
        uni.createSelectorQuery()
            .in(instance?.proxy as any)
            .select(`#${props.canvasId}`)
            .boundingClientRect()
            .exec((res: any) => {
                resolve(res && res[0] ? res[0] : { width: 0, height: 0 });
            });
    });
    if (!rect.width || !rect.height) {
        creating = false;
        if (retry < 10) setTimeout(() => createChart(retry + 1), 60);
        return;
    }
    try {
        const context = uni.createCanvasContext(props.canvasId, instance?.proxy as any);
        chart = new uCharts(buildChartOptions(rect.width, rect.height, context, 1, false));
    } catch {}
    creating = false;
};

const updateChart = () => {
    if (props.chartData?.categories?.length && props.chartData?.series?.length) {
        if (chart) {
            const categories = props.chartData?.categories || [];
            const enableScroll = categories.length > 7;
            chart.updateData({
                categories,
                series: withLegendShape(trimSeries(categories, props.chartData?.series || [])),
                enableScroll,
                xAxis: {
                    ...chart.opts.xAxis,
                    itemCount: 7
                }
            });
        } else if (!creating) {
            createChart();
        }
    }
};

const onTouchStart = (event: any) => {
    if (chart) chart.scrollStart(event);
};
const onTouchMove = (event: any) => {
    if (chart) chart.scroll(event);
};
const onTouchEnd = (event: any) => {
    if (chart) {
        chart.scrollEnd(event);
        chart.touchLegend(event);
        chart.showToolTip(event);
    }
};

watch(() => props.chartData, updateChart, { deep: true });

onMounted(() => {
    createChart();
});
onUnmounted(() => {
    chart = null;
});
</script>

<style scoped>
.tig-chart-container {
    width:100%;
}
.tig-chart {
    position:relative;
    width:100%;
}
.tig-chart__canvas {
    width:100%;
    height:100%;
    border-radius:16rpx;
    overflow:hidden;
}
.chart-legend {
    display:flex;
    align-items:center;
    justify-content:center;
    gap:40rpx;
    margin-top:24rpx;
    padding-bottom:10rpx;
}
.legend-item {
    display:flex;
    align-items:center;
    gap:12rpx;
}
.legend-line-box {
    position:relative;
    width:36rpx;
    height:16rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.legend-line {
    width:100%;
    height:3rpx;
    border-radius:2rpx;
}
.legend-dot {
    position:absolute;
    width:10rpx;
    height:10rpx;
    border-radius:50%;
    background-color:#fff;
    border-width:3rpx;
    border-style:solid;
}
.legend-text {
    font-size:24rpx;
    color:#86909c;
}
</style>
