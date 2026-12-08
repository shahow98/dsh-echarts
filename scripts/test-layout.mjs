/**
 * dsh-echarts 自适应高度 / 防挤压逻辑单测（无浏览器、无 React 依赖）
 *
 * 验证：
 * - estimateHeight 随内容增长（类目数、漏斗层数、图例条目）；
 * - fitOption 只补默认值，不改写模型显式声明，也不修改传入对象；
 * - containLabel / 标签倾斜 / 图例滚动三条防挤压策略生效。
 *
 * 用法：node scripts/test-layout.mjs
 */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ── 加载 client.js（复用 test-buttons.mjs 的最小宿主 mock）──────────────────
globalThis.window = { __ModuleLoader__: { load: () => {} }, addEventListener() {}, removeEventListener() {} };
globalThis.document = {
  body: { hasAttribute: () => false, style: {} },
  head: { appendChild() {} },
  getElementById: () => null,
  createElement: () => ({ set textContent(_v) {}, id: '' }),
};

let registration = null;
globalThis.window.__ModuleLoader__ = {
  load({ id, factory }) {
    registration = { id, factory };
  },
};

const entry = pathToFileURL(fileURLToPath(new URL('../lib/client.js', import.meta.url))).href;
await import(entry);

const reactMock = {
  createElement: () => null,
  useState: (v) => [v, () => {}],
  useRef: () => ({ current: null }),
  useEffect: () => {},
  useMemo: (fn) => fn(),
};
const plugin = registration.factory((name) => {
  if (name === 'react') return reactMock;
  if (name === 'react-dom') return { createPortal: (n) => n };
  throw new Error(`unexpected require: ${name}`);
});
assert.ok(plugin.__test, 'client.js 未导出 __test 钩子');
const { estimateHeight, fitOption, legendItemCount, titleBandHeight, legendBox, MIN_HEIGHT } =
  plugin.__test;

const W = 720;
const barOption = (n) => ({
  title: { text: '销量' },
  xAxis: { type: 'category', data: Array.from({ length: n }, (_, i) => `类目${i + 1}`) },
  yAxis: { type: 'value' },
  series: [{ name: '销量', type: 'bar', data: Array.from({ length: n }, (_, i) => i + 1) }],
});
const hbarOption = (n) => ({
  xAxis: { type: 'value' },
  yAxis: { type: 'category', data: Array.from({ length: n }, (_, i) => `类目${i + 1}`) },
  series: [{ name: '数量', type: 'bar', data: Array.from({ length: n }, (_, i) => i + 1) }],
});

// 1) 下限保护：极小内容不会低于 MIN_HEIGHT。
assert.equal(estimateHeight({ series: [] }, W) >= MIN_HEIGHT, true, '高度低于下限');

// 2) 横向条形图：类目越多越高，且明显高于 320 的旧固定值。
const h5 = estimateHeight(hbarOption(5), W);
const h20 = estimateHeight(hbarOption(20), W);
assert.ok(h20 > h5 + 200, `20 类目应显著高于 5 类目：${h20} vs ${h5}`);
assert.ok(h20 >= 600, `20 类目横向条形图高度不足：${h20}`);

// 3) 漏斗：层数驱动高度。
const funnel = (n) => ({
  series: [
    {
      type: 'funnel',
      data: Array.from({ length: n }, (_, i) => ({ name: `层${i + 1}`, value: 100 - i * 10 })),
    },
  ],
});
assert.ok(estimateHeight(funnel(8), W) > estimateHeight(funnel(3), W) + 50, '漏斗层数未影响高度');

// 4) 图例：条目越多占用越高（会额外增高）。没有 legend 声明时不计图例。
assert.equal(legendItemCount({ series: [{ type: 'pie', data: [{ name: 'A' }] }] }), 0, '未声明 legend 不应计条目');
assert.equal(
  legendItemCount({ legend: {}, series: [{ type: 'pie', data: [{ name: 'A' }, { name: 'B' }] }] }),
  2,
);
const manyPie = {
  legend: {},
  series: [
    {
      type: 'pie',
      data: Array.from({ length: 24 }, (_, i) => ({ name: `项${i + 1}`, value: i + 1 })),
    },
  ],
};
assert.ok(estimateHeight(manyPie, W) > estimateHeight(manyPie, 1600), '窄容器下图例折行应更高');

// 5) fitOption：cartesian 图补 grid.containLabel 且不改原对象。
const original = barOption(12);
const snapshot = JSON.stringify(original);
const fitted = fitOption(original, W);
assert.equal(JSON.stringify(original), snapshot, 'fitOption 修改了传入的 option');
assert.equal(fitted.grid.containLabel, true, '缺少 containLabel');
assert.ok(fitted.grid.top > 0, 'grid.top 未留白');
assert.ok(fitted.grid.left !== undefined, 'grid 未指定 left');

// 6) 模型显式声明的字段不被覆盖。
const explicit = fitOption(
  {
    grid: { left: 120, top: 80, containLabel: false },
    xAxis: { type: 'category', data: ['A', 'B'] },
    yAxis: { type: 'value' },
    legend: { type: 'plain', itemGap: 24 },
    series: [{ type: 'bar', data: [1, 2] }],
  },
  W,
);
assert.equal(explicit.grid.left, 120, '显式 grid.left 被改写');
assert.equal(explicit.grid.top, 80, '显式 grid.top 被改写');
assert.equal(explicit.grid.containLabel, false, '显式 containLabel 被改写');
assert.equal(explicit.legend.itemGap, 24, '显式 legend.itemGap 被改写');

// 7) 类目过密自动倾斜 x 轴标签。
const dense = fitOption(barOption(40), 480);
const allX = Array.isArray(dense.xAxis) ? dense.xAxis : [dense.xAxis];
assert.ok(allX[0].axisLabel && allX[0].axisLabel.rotate > 0, '密集类目未倾斜标签');
assert.equal(allX[0].axisLabel.hideOverlap, true, '倾斜时未启用 hideOverlap');

// 8) 类目稀疏时不倾斜。
const sparse = fitOption(barOption(4), 900);
const sparseX = Array.isArray(sparse.xAxis) ? sparse.xAxis : [sparse.xAxis];
assert.ok(!sparseX[0].axisLabel || !sparseX[0].axisLabel.rotate, '稀疏类目不应倾斜标签');

// 9) 图例过多改滚动。
const scrollLegend = fitOption(
  {
    legend: {},
    xAxis: { type: 'category', data: ['A'] },
    yAxis: { type: 'value' },
    series: Array.from({ length: 12 }, (_, i) => ({ name: `系列${i + 1}`, type: 'bar', data: [i] })),
  },
  600,
);
assert.equal(scrollLegend.legend.type, 'scroll', '图例过多未改滚动');

// 10) 非 cartesian 图不塞 grid。
const pieFitted = fitOption({ series: [{ type: 'pie', data: [{ name: 'A', value: 1 }] }] }, W);
assert.equal(pieFitted.grid, undefined, '饼图不应产生 grid');

// 11) 标题 + 副标题必须占两行高度（副标题不能被当成空气）。
const titled = {
  title: { text: '同比收窄但环比未转正', subtext: '数据来源：国家统计局70城指数' },
  xAxis: { type: 'category', data: ['A', 'B'] },
  yAxis: { type: 'value' },
  series: [{ name: '销量', type: 'line', data: [1, 2] }],
};
const titleOnly = { ...titled, title: { text: '同比收窄但环比未转正' } };
const bandFull = titleBandHeight(titled, W);
const bandText = titleBandHeight(titleOnly, W);
assert.ok(bandFull > bandText, `副标题未计入标题带高：${bandFull} vs ${bandText}`);
assert.ok(
  estimateHeight(titled, W) > estimateHeight(titleOnly, W),
  'estimateHeight 未为副标题增高',
);
assert.ok(
  fitOption(titled, W).grid.top >= bandFull,
  `grid.top 低于标题带高：${fitOption(titled, W).grid.top} < ${bandFull}`,
);

// 12) 模型把 legend.top 写在副标题上时自动下移（只增不减），grid 跟着让位。
const crammed = {
  title: { text: '福州房价指数（70城口径）：同比连续收窄，但环比6个月未转正', subtext: '数据来源：国家统计局70城指数' },
  legend: { top: 28 },
  xAxis: { type: 'category', data: ['A', 'B'] },
  yAxis: { type: 'value' },
  series: [{ name: '新房', type: 'line', data: [1, 2] }],
};
const fixedCramped = fitOption(crammed, W);
const box = legendBox(crammed, W, titleBandHeight(crammed, W));
assert.equal(box.moved, true, '压住副标题的 legend.top 未下移');
assert.ok(box.top >= titleBandHeight(crammed, W), 'legend 未让出标题带');
assert.equal(fixedCramped.legend.top, box.top, 'fitOption 未同步下移 legend.top');
assert.ok(
  fixedCramped.grid.top >= box.top + box.height,
  `grid.top 未让出图例：${fixedCramped.grid.top} < ${box.top + box.height}`,
);
assert.equal(crammed.legend.top, 28, 'fitOption 修改了传入的 option');

// 13) legend.top 已经足够大时不改动（只增不减）。
const loose = { ...crammed, legend: { top: 200 } };
assert.equal(fitOption(loose, W).legend.top, 200, '足够大的 legend.top 被改写');

// 14) 竖向图例吃横向空间：grid 右侧必须让出图例宽度，纵向留白不受影响。
const vert = {
  title: { text: '各渠道转化量' },
  legend: { orient: 'vertical', right: 8, top: 'middle' },
  xAxis: { type: 'category', data: ['A', 'B'] },
  yAxis: { type: 'value' },
  series: [{ name: '自然流量', type: 'line', data: [1, 2] }],
};
const vbox = legendBox(vert, W, titleBandHeight(vert, W));
assert.equal(vbox.place, 'right', '竖向图例未按右侧占位处理');
assert.ok(vbox.width > 0, '竖向图例宽度未估算');
const vfitted = fitOption(vert, W);
assert.ok(vfitted.grid.right >= vbox.width, `grid.right 未让出竖向图例：${vfitted.grid.right}`);
assert.equal(vfitted.grid.bottom, 8, '竖向图例不应额外占纵向留白');
// 显式 right 更大时保持模型声明（只增不减方向相反：取较大值）。
const vertWide = fitOption({ ...vert, grid: { right: 200 } }, W);
assert.equal(vertWide.grid.right, 200, '足够的 grid.right 被改小');

// 15) option 消毒：字符串 valueFormatter 必须被编译成函数。
//     回归 bug：模型写 tooltip.valueFormatter='{value}%'，ECharts 直接当函数调用抛
//     TypeError，导致 hover 无 tooltip、axisPointer 竖线卡在第一次滑入的位置。
const { sanitizeOption, compileValueFormatter } = await import(
  pathToFileURL(fileURLToPath(new URL('../runtime/sanitize-option.js', import.meta.url))).href
);

const broken = {
  tooltip: { trigger: 'axis', valueFormatter: '{value}%' },
  xAxis: { type: 'category', data: ['A', 'B'] },
  yAxis: { type: 'value' },
  series: [{ name: 'S', type: 'line', data: [1.2, 3.4] }],
};
const brokenSnapshot = JSON.stringify(broken);
const fixed = sanitizeOption(broken);
assert.equal(typeof fixed.tooltip.valueFormatter, 'function', 'valueFormatter 未编译成函数');
const formatted = fixed.tooltip.valueFormatter([1.2, 3.4]);
assert.deepEqual(formatted, ['1.2%', '3.4%'], 'valueFormatter 模板替换结果不符合预期');
// 与 ECharts 默认实现一致：一律返回数组（tooltipMarkup 再自行 join）。
assert.deepEqual(fixed.tooltip.valueFormatter(7), ['7%'], '标量模板替换错误');
assert.deepEqual(fixed.tooltip.valueFormatter(null), ['-'], 'null 值应回退为 -');
assert.deepEqual(fixed.tooltip.valueFormatter([null, 5]), ['-', '5%'], '数组内混入 null 处理错误');
assert.equal(JSON.stringify(broken), brokenSnapshot, 'sanitizeOption 修改了传入的 option');
assert.equal(fixed.tooltip.trigger, 'axis', 'sanitizeOption 丢失了其它 tooltip 字段');

// 非法形态（数字/对象）直接删除，避免 hover 抛错。
assert.equal(sanitizeOption({ tooltip: { valueFormatter: 123 } }).tooltip.valueFormatter, undefined);
// 合法形态保持原样。
const okFn = () => 'x';
assert.equal(sanitizeOption({ tooltip: { valueFormatter: okFn } }).tooltip.valueFormatter, okFn);
assert.equal(sanitizeOption({ tooltip: { formatter: '{b}: {c}' } }).tooltip.formatter, '{b}: {c}');
// 数组形式 tooltip + series 级 tooltip + 数据项级 tooltip 都要覆盖。
const nested = sanitizeOption({
  tooltip: [{ valueFormatter: '{value}%' }],
  series: [
    { type: 'line', tooltip: { valueFormatter: '{value}%' }, data: [{ value: 1, tooltip: { valueFormatter: '{value}%' } }] },
  ],
});
assert.equal(typeof nested.tooltip[0].valueFormatter, 'function', '数组 tooltip 未处理');
assert.equal(typeof nested.series[0].tooltip.valueFormatter, 'function', 'series.tooltip 未处理');
assert.equal(
  typeof nested.series[0].data[0].tooltip.valueFormatter,
  'function',
  '数据项 tooltip 未处理',
);
// 没有 tooltip 时不产生多余字段。
assert.equal(sanitizeOption({ series: [{ type: 'bar', data: [1] }] }).tooltip, undefined);
assert.deepEqual(compileValueFormatter('{value} 元')(2), ['2 元'], 'compileValueFormatter 模板错误');

console.log('✓ dsh-echarts 自适应高度 / 防挤压单测通过');
