/**
 * ECharts runtime 源码（esbuild 输入）—— 由 scripts/build.mjs 打包为独立 ESM。
 *
 * 仅引入本次所需的 ECharts 模块（tree-shaking 后体积最小化），
 * 并导出 `render(el, option, options)` 供 Client 端调用。
 *
 * 构建产物 lib/echarts-runtime.js 由 Host 端通过 webServer 静态服务，
 * Client 端以 import(`${RUNTIME_PATH}?rev=${RUNTIME_REV}`) 惰性加载。
 */
import * as echarts from 'echarts/core';
import {
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  RadarChart,
  FunnelChart,
  GaugeChart,
  SankeyChart,
  TreemapChart,
  GraphChart,
  HeatmapChart,
  CandlestickChart,
  BoxplotChart,
  EffectScatterChart,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  DatasetComponent,
  TransformComponent,
  MarkLineComponent,
  MarkPointComponent,
  DataZoomComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { sanitizeOption } from './sanitize-option.js';

export { sanitizeOption };

echarts.use([
  // 图表类型
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  RadarChart,
  FunnelChart,
  GaugeChart,
  SankeyChart,
  TreemapChart,
  GraphChart,
  HeatmapChart,
  CandlestickChart,
  BoxplotChart,
  EffectScatterChart,
  // 组件
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  DatasetComponent,
  TransformComponent,
  MarkLineComponent,
  MarkPointComponent,
  DataZoomComponent,
  VisualMapComponent,
  // 渲染器
  CanvasRenderer,
]);

/**
 * 精简暗色主题（替代 echarts/theme/dark.js：其为 UMD 且会 require 全量包）。
 * 与内置 dark 主题配色一致，体积约 1KB。
 */
echarts.registerTheme('dark', {
  color: [
    '#4992ff', '#7cffb2', '#fddd60', '#ff6e76', '#58d9f9', '#05c091', '#ff8a45',
    '#8d48e3', '#dd79ff', '#b061ff', '#a944ff', '#293c55', '#1f293d',
    '#101425', '#adb6be',
  ],
  backgroundColor: 'transparent',
  textStyle: { color: '#afb3ba' },
  title: { textStyle: { color: '#aeb4c0' }, subtextStyle: { color: '#878e99' } },
  line: { itemStyle: { borderWidth: 1 }, lineStyle: { width: 2 } },
  categoryAxis: {
    axisLine: { lineStyle: { color: '#3a3f4a' } },
    axisTick: { show: false },
    axisLabel: { color: '#878e99' },
    splitLine: { lineStyle: { color: ['#2f3340'], width: 1 } },
  },
  valueAxis: {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: '#878e99' },
    splitLine: { lineStyle: { color: ['#2f3340'], width: 1 } },
  },
  tooltip: {
    backgroundColor: 'rgba(30, 34, 45, 0.95)',
    borderColor: '#3a3f4a',
    textStyle: { color: '#e0e2e8' },
  },
  legend: { textStyle: { color: '#afb3ba' } },
  dataZoom: {
    backgroundColor: 'rgba(47, 51, 64, 0.5)',
    dataBackgroundColor: 'rgba(135, 142, 153, 0.3)',
    fillerColor: 'rgba(73, 146, 255, 0.25)',
    handleStyle: { color: '#4992ff' },
  },
  grid: {
    borderColor: '#3a3f4a', // 占位：grid 无 borderColor，保留以兼容
  },
});

/**
 * 渲染一张 ECharts 图表到指定容器。
 * @param el - 容器 DOM 元素。
 * @param option - 完整 ECharts option（纯 JSON）。
 * @param options - { dark?: boolean } 暗色主题。
 * @returns ECharts 实例（调用方负责 dispose）。
 */
export default function render(el, option, options = {}) {
  const theme = options.dark ? 'dark' : 'light';
  const instance = echarts.init(el, theme);
  instance.setOption(sanitizeOption(option));
  return instance;
}