/**
 * dsh-echarts 卡片按钮结构冒烟测试（无浏览器、无 React 依赖）
 *
 * 用最小 React mock 渲染 ChartCard，验证：
 * - 顶部栏右侧的「图形 / 代码 / 全屏」按钮；
 * - 代码视图渲染 option JSON 的 pre；
 * - 全屏按钮打开 portal 覆盖层（dialog）；
 * - 非 result 阶段不渲染视图按钮。
 *
 * 用法：node scripts/test-buttons.mjs
 */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ── 最小 React mock ─────────────────────────────────────────────────────────
let hooks = [];
let cursor = 0;
let currentTree = null;
let currentComponent = null;
let currentProps = null;

function renderNode(node) {
  if (node === null || node === undefined || node === false) return null;
  if (Array.isArray(node)) return node.map(renderNode).filter(Boolean);
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (typeof node.type === 'function') {
    cursor = 0;
    return renderNode(node.type(node.props));
  }
  return { type: node.type, props: node.props };
}

function rerender() {
  if (!currentComponent) return;
  cursor = 0;
  currentTree = renderNode(currentComponent(currentProps));
}

const ReactMock = {
  createElement(type, props, ...children) {
    return {
      type,
      props: { ...(props || {}), children: children.flat(Infinity).filter((c) => c != null && c !== false) },
    };
  },
  useState(initial) {
    const i = cursor++;
    if (!(i in hooks)) hooks[i] = { value: typeof initial === 'function' ? initial() : initial };
    const set = (next) => {
      hooks[i].value = typeof next === 'function' ? next(hooks[i].value) : next;
      rerender();
    };
    return [hooks[i].value, set];
  },
  useRef(initial) {
    const i = cursor++;
    if (!(i in hooks)) hooks[i] = { value: { current: initial } };
    return hooks[i].value;
  },
  useEffect() {},
  useMemo(fn) {
    return fn();
  },
};

const reactDomMock = {
  createPortal(node) {
    return { type: '__portal', props: { children: [node] } };
  },
};

function requireMock(name) {
  if (name === 'react') return ReactMock;
  if (name === 'react-dom') return reactDomMock;
  throw new Error(`unexpected require: ${name}`);
}

// ── 宿主环境 mock ───────────────────────────────────────────────────────────
globalThis.document = {
  body: { hasAttribute: () => false, style: {} },
  head: { appendChild() {} },
  getElementById: () => null,
  createElement: () => ({ set textContent(_v) {}, id: '' }),
};
globalThis.window = {
  __ModuleLoader__: { load: () => {} },
  addEventListener() {},
  removeEventListener() {},
};
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};

let registration = null;
globalThis.window.__ModuleLoader__ = {
  load({ id, factory }) {
    registration = { id, factory };
  },
};

const entry = pathToFileURL(fileURLToPath(new URL('../lib/client.js', import.meta.url))).href;
await import(entry);
assert.ok(registration, 'client.js 未调用 __ModuleLoader__.load');

const plugin = registration.factory(requireMock);
assert.deepEqual(plugin.inject, ['slots', 'locale']);

// ── ctx.locale mock ─────────────────────────────────────────────────────────
// The card resolves every visible string through the Client locale service.
// This mock mirrors the real contract closely enough to render: register()
// stores dictionaries, bind() returns a translate that reads `zh` (the copy the
// assertions below use as anchors), and subscribe() hands back an unsubscribe.
const localeRegistrations = new Map();
const localeListeners = new Set();
// Which language the bound translate resolves against. The anchors below use
// Chinese; the final switch check flips this to prove no copy is baked in.
let activeLocale = 'zh';

function interpolate(template, params) {
  return String(template).replace(/\{(\w+)\}/g, (whole, name) =>
    params && Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
  );
}

const localeMock = {
  register(ns, dicts) {
    assert.ok(dicts.zh, `locale namespace ${ns} 缺少 zh 字典`);
    assert.ok(dicts.en, `locale namespace ${ns} 缺少 en 字典`);
    // The real service rejects a duplicate (ns, locale) pair; catching it here
    // keeps a double registration from silently masking a bug.
    assert.ok(!localeRegistrations.has(ns), `locale namespace ${ns} 重复注册`);
    localeRegistrations.set(ns, dicts);
    return () => localeRegistrations.delete(ns);
  },
  bind(ns) {
    return (key, params) => {
      const dicts = localeRegistrations.get(ns);
      const text = dicts?.[activeLocale]?.[key] ?? dicts?.en?.[key] ?? key;
      return interpolate(text, params);
    };
  },
  subscribe(fn) {
    localeListeners.add(fn);
    return () => localeListeners.delete(fn);
  },
};

let captured = null;
plugin.apply({
  effect(fn) {
    const dispose = fn();
    return typeof dispose === 'function' ? dispose : () => {};
  },
  locale: localeMock,
  slots: {
    inject(_name, run) {
      run();
    },
    register(def, component) {
      captured = { def, component };
      return () => {};
    },
  },
});
assert.ok(captured, 'tool.call.toolview 未注册');
assert.equal(captured.def.key, 'render_chart');
assert.ok(localeRegistrations.size > 0, '未向 locale 服务注册文案字典');

// ── 渲染与断言 ──────────────────────────────────────────────────────────────
function renderBlock(block) {
  hooks = [];
  cursor = 0;
  currentComponent = captured.component;
  currentProps = { block };
  currentTree = renderNode(currentComponent(currentProps));
  return currentTree;
}

function walk(node, visit) {
  if (!node) return;
  visit(node);
  const children = node.props?.children;
  if (Array.isArray(children)) for (const child of children) walk(child, visit);
  else if (children) walk(children, visit);
}

function collect(node, predicate) {
  const out = [];
  walk(node, (n) => {
    if (n && predicate(n)) out.push(n);
  });
  return out;
}

function textOf(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  const children = node.props?.children;
  if (Array.isArray(children)) return children.map(textOf).join('');
  return textOf(children);
}

function buttonByText(tree, label) {
  return collect(tree, (n) => n.type === 'button' && textOf(n).includes(label))[0];
}

const option = {
  title: { text: '测试图表' },
  xAxis: { type: 'category', data: ['A', 'B', 'C'] },
  series: [{ name: '销量', type: 'bar', data: [1, 2, 3] }],
};
// 不传 height：走「按内容自适应」，此时不应出现「自适应」按钮。
const autoBlock = { kind: 'tool-result', args: { value: (key) => (key === 'option' ? option : undefined) } };
// 传 height：进入手动高度模式，「自适应」按钮出现。
const resultBlock = {
  kind: 'tool-result',
  args: { value: (key) => (key === 'option' ? option : 320) },
};

// 1) 自适应模式：图形 / 数据 / 全屏，共 3 个按钮，且带底部拖拽条。
let tree = renderBlock(autoBlock);
let buttons = collect(tree, (n) => n.type === 'button');
assert.deepEqual(
  buttons.map((b) => textOf(b)),
  ['图形', '数据', '全屏'],
  '自适应模式按钮不正确',
);
const resizer = collect(tree, (n) => n.props?.['data-testid'] === 'dsh-echarts-resizer')[0];
assert.ok(resizer, '缺少底部高度拖拽条');
const autoBody = collect(tree, (n) => n.props?.className === 'dsh-echarts-body')[0];
const autoHeight = parseInt(autoBody.props.style.height, 10);
assert.ok(autoHeight >= 180, `自适应高度过小：${autoHeight}`);
assert.equal(collect(tree, (n) => n.type === 'pre').length, 0, '图形视图不应有数据 pre');

// 1b) 拖拽条键盘 ArrowDown：进入手动高度并出现「自适应」按钮。
resizer.props.onKeyDown({ key: 'ArrowDown', preventDefault() {} });
tree = currentTree;
buttons = collect(tree, (n) => n.type === 'button');
assert.deepEqual(buttons.map((b) => textOf(b)), ['图形', '数据', '自适应', '全屏']);
const draggedBody = collect(tree, (n) => n.props?.className === 'dsh-echarts-body')[0];
assert.equal(parseInt(draggedBody.props.style.height, 10), autoHeight + 24, 'ArrowDown 未增大高度');

// 1c) 点「自适应」：回到自动高度，「自适应」按钮消失。
buttonByText(tree, '自适应').props.onClick();
tree = currentTree;
assert.deepEqual(
  collect(tree, (n) => n.type === 'button').map((b) => textOf(b)),
  ['图形', '数据', '全屏'],
);
assert.equal(
  parseInt(collect(tree, (n) => n.props?.className === 'dsh-echarts-body')[0].props.style.height, 10),
  autoHeight,
  '未恢复自适应高度',
);

// 1d) 显式 height：手动模式，高度等于传入值。
tree = renderBlock(resultBlock);
buttons = collect(tree, (n) => n.type === 'button');
assert.deepEqual(buttons.map((b) => textOf(b)), ['图形', '数据', '自适应', '全屏']);
assert.equal(
  parseInt(collect(tree, (n) => n.props?.className === 'dsh-echarts-body')[0].props.style.height, 10),
  320,
  '显式 height 未生效',
);

// 1e) 内容多时自适应高度应显著变高（横向条形图 20 个类目）。
const bigOption = {
  title: { text: '横向条形' },
  xAxis: { type: 'value' },
  yAxis: { type: 'category', data: Array.from({ length: 20 }, (_, i) => `类目 ${i + 1}`) },
  series: [{ name: '数量', type: 'bar', data: Array.from({ length: 20 }, (_, i) => i + 1) }],
};
tree = renderBlock({ kind: 'tool-result', args: { value: (k) => (k === 'option' ? bigOption : undefined) } });
const bigHeight = parseInt(
  collect(tree, (n) => n.props?.className === 'dsh-echarts-body')[0].props.style.height,
  10,
);
assert.ok(bigHeight > autoHeight + 200, `20 类目横向条形图高度不足：${bigHeight} vs ${autoHeight}`);

// 回到默认图表场景继续检查视图按钮。
tree = renderBlock(autoBlock);
const chartBtn = buttonByText(tree, '图形');
const dataBtn = buttonByText(tree, '数据');
assert.equal(chartBtn.props['aria-pressed'], true);
assert.equal(dataBtn.props['aria-pressed'], false);
assert.ok(collect(tree, (n) => n.props?.['data-testid'] === 'dsh-echarts-canvas').length, '缺少图表容器');

// 2) 点击「数据」：出现只包含源数据的 JSON pre，且按钮状态翻转。
dataBtn.props.onClick();
tree = currentTree;
const pre = collect(tree, (n) => n.type === 'pre')[0];
assert.ok(pre, '数据视图缺少 pre');
const dataText = textOf(pre);
assert.ok(dataText.includes('"series"'), '数据 pre 缺少 series');
assert.ok(dataText.includes('"data"'), '数据 pre 缺少 data 字段');
assert.ok(dataText.includes('"xAxis"'), '数据 pre 缺少 xAxis');
assert.ok(!dataText.includes('"title"'), '数据视图不应输出完整 option');
assert.equal(buttonByText(tree, '数据').props['aria-pressed'], true);
assert.equal(buttonByText(tree, '图形').props['aria-pressed'], false);

// 3) 点击「图形」：回到图表视图，pre 消失。
buttonByText(tree, '图形').props.onClick();
tree = currentTree;
assert.equal(collect(tree, (n) => n.type === 'pre').length, 0, '切回图形后 pre 未移除');
assert.equal(buttonByText(tree, '图形').props['aria-pressed'], true);

// 4) 点击「全屏」：打开 portal dialog，含关闭按钮与独立图表容器。
buttonByText(tree, '全屏').props.onClick();
tree = currentTree;
const portal = collect(tree, (n) => n.type === '__portal')[0];
assert.ok(portal, '全屏未通过 createPortal 挂载');
const dialog = collect(portal, (n) => n.props?.role === 'dialog')[0];
assert.ok(dialog, '全屏缺少 dialog 语义');
assert.equal(dialog.props['aria-modal'], 'true');
assert.ok(buttonByText(dialog, '关闭全屏查看器') || buttonByText(dialog, '✕'), '全屏缺少关闭按钮');
assert.ok(collect(dialog, (n) => n.props?.className === 'dsh-echarts-viewer-chart').length, '全屏缺少图表容器');

// 5) 全屏内切数据：viewer 标记 data-view=data。
buttonByText(dialog, '数据').props.onClick();
tree = currentTree;
const portal2 = collect(tree, (n) => n.type === '__portal')[0];
const dialog2 = collect(portal2, (n) => n.props?.role === 'dialog')[0];
assert.equal(dialog2.props['data-view'], 'data');

// 6) 关闭全屏：portal 消失。
buttonByText(dialog2, '✕').props.onClick();
tree = currentTree;
assert.equal(collect(tree, (n) => n.type === '__portal').length, 0, '关闭后 portal 未移除');

// 7) 非 result 阶段（preparing）：无按钮，仅有加载提示。
tree = renderBlock({ phase: 'preparing', args: { value: () => undefined } });
assert.equal(collect(tree, (n) => n.type === 'button').length, 0, 'preparing 阶段不应有按钮');
assert.ok(textOf(tree).includes('图表渲染中'), 'preparing 阶段缺少加载提示');

// 8) 语言切换：把当前语言切到 en 后重新渲染，按钮文案必须整体变英文。
// 这一步保证没有任何中文被硬编码在组件里——若某处漏用 translate，这里会
// 仍然出现中文而失败。两次渲染都不重新注册字典，验证的是 bind 的即时性。
activeLocale = 'en';
tree = renderBlock(autoBlock);
const enButtons = collect(tree, (n) => n.type === 'button').map((b) => textOf(b));
assert.deepEqual(enButtons, ['Chart', 'Data', 'Fullscreen'], `切到英文后按钮文案不正确：${enButtons.join('/')}`);
assert.ok(!enButtons.some((t) => /[\u4e00-\u9fa5]/.test(t)), '切到英文后仍残留中文文案');
activeLocale = 'zh';

console.log('✓ dsh-echarts 卡片按钮冒烟测试通过');
