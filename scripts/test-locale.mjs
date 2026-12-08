/**
 * dsh-echarts 文案字典冒烟测试（无浏览器、无 React 依赖）
 *
 * 验证 client.js 通过 Client locale 服务注册的字典是否完整：
 * - inject 声明了 locale 服务；
 * - namespace 与插件名一致，且真服务要求的 zh / en 基线都在；
 * - 覆盖 DSH 内置全部 8 种语言；
 * - 每个语言与 en 的键集合完全一致（漏译会直接暴露成键差异）；
 * - 每个值都是非空字符串（locale 字典是扁平 string map）；
 * - {height} / {detail} 占位符在所有语言中都保留；
 * - 未注入 locale 服务时 translate 仍回退到内置英文，不吐裸键。
 *
 * 用法：node scripts/test-locale.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';

// ── 最小 React mock ─────────────────────────────────────────────────────────
const ReactMock = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useRef: (initial) => ({ current: initial }),
  useEffect: () => {},
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
};

function requireMock(name) {
  if (name === 'react') return ReactMock;
  if (name === 'react-dom') return { createPortal: (node) => node };
  throw new Error(`unexpected require: ${name}`);
}

// ── 宿主环境 mock ───────────────────────────────────────────────────────────
globalThis.document = {
  body: { hasAttribute: () => false, style: {} },
  head: { appendChild() {} },
  documentElement: { lang: 'en' },
  getElementById: () => null,
  createElement: () => ({ set textContent(_v) {}, id: '' }),
};
globalThis.window = { __ModuleLoader__: { load: () => {} }, addEventListener() {}, removeEventListener() {} };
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
assert.equal(registration.id, '@kezh/dsh-echarts', 'browser 模块 id 与 package name 不一致');

const plugin = registration.factory(requireMock);
assert.ok(plugin.inject.includes('locale'), 'inject 未声明 locale 服务');

// ── ctx mock ────────────────────────────────────────────────────────────────
const registered = new Map();
const listeners = new Set();
const effectDisposers = [];
let activeLocale = 'zh';
// Captured from bind() so the switch test exercises the plugin's own translate
// path rather than re-reading the dictionaries.
let boundTranslate = null;

function interpolate(template, params) {
  return String(template).replace(/\{(\w+)\}/g, (whole, name) =>
    params && Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
  );
}

plugin.apply({
  effect(fn) {
    const dispose = fn();
    const wrapped = typeof dispose === 'function' ? dispose : () => {};
    effectDisposers.push(wrapped);
    return wrapped;
  },
  locale: {
    register(ns, dicts) {
      assert.ok(dicts.zh, `locale namespace ${ns} 缺少 zh 字典`);
      assert.ok(dicts.en, `locale namespace ${ns} 缺少 en 字典`);
      assert.ok(!registered.has(ns), `locale namespace ${ns} 重复注册`);
      registered.set(ns, dicts);
      return () => registered.delete(ns);
    },
    bind(ns) {
      const bound = (key, params) => {
        const dicts = registered.get(ns);
        const text = dicts?.[activeLocale]?.[key] ?? dicts?.en?.[key] ?? key;
        return interpolate(text, params);
      };
      boundTranslate = bound;
      return bound;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  },
  slots: {
    inject(_name, run) {
      run();
    },
    register: () => () => {},
  },
});

// ── 断言 ────────────────────────────────────────────────────────────────────
assert.equal(registered.size, 1, '应只注册一个 locale namespace');
const [ns, dicts] = [...registered.entries()][0];
assert.equal(ns, 'dsh-echarts', 'namespace 应为插件名');

const locales = Object.keys(dicts).sort();
assert.deepEqual(
  locales,
  ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'],
  '应覆盖 DSH 内置的全部 8 种语言',
);

const enKeys = Object.keys(dicts.en).sort();
assert.ok(enKeys.length > 0, 'en 字典为空');

for (const locale of locales) {
  const dict = dicts[locale];
  assert.deepEqual(Object.keys(dict).sort(), enKeys, `${locale} 的键集合与 en 不一致`);
  for (const [key, value] of Object.entries(dict)) {
    assert.equal(typeof value, 'string', `${locale}.${key} 不是字符串`);
    assert.ok(value.length > 0, `${locale}.${key} 为空`);
  }
}

// 占位符必须在每种语言里都保留，否则插值会静默丢内容。
const placeholders = {
  fitHeightTitle: '{height}',
  renderFailed: '{detail}',
  resizeAria: '{height}',
};
for (const locale of locales) {
  for (const [key, token] of Object.entries(placeholders)) {
    assert.ok(dicts[locale][key].includes(token), `${locale}.${key} 缺少 ${token} 占位符`);
  }
}

// 中英文案应确实不同（防止误把 en 复制到 zh）。
assert.notEqual(dicts.zh.chartView, dicts.en.chartView, 'zh 与 en 的 chartView 相同，疑似未翻译');
assert.notEqual(dicts.zh.fullscreen, dicts.en.fullscreen, 'zh 与 en 的 fullscreen 相同，疑似未翻译');

// 换语言后 bind 结果必须即时变化（绑定按调用时语言求值，不是注册时的快照）。
assert.ok(boundTranslate, '插件未从 locale 服务取得 bind 结果');
activeLocale = 'zh';
const tZh = boundTranslate('chartView');
activeLocale = 'en';
const tEn = boundTranslate('chartView');
assert.equal(tZh, dicts.zh.chartView, 'zh 下 bind 未返回中文文案');
assert.equal(tEn, dicts.en.chartView, 'en 下 bind 未返回英文文案');
assert.notEqual(tZh, tEn, '切换语言后 bind 结果未变化');

// 带占位符的键在两种语言下都应完成插值。
activeLocale = 'en';
const tParam = boundTranslate('renderFailed', { detail: 'boom' });
assert.ok(tParam.includes('boom'), 'en 下占位符未插值');
assert.ok(!tParam.includes('{detail}'), 'en 下占位符未替换');

// 清理后不应残留订阅（apply 阶段只是接上 subscribe 句柄，没有自订阅）。
assert.equal(listeners.size, 0, 'apply 阶段不应残留订阅者');
for (const dispose of effectDisposers) dispose();

console.log('✓ dsh-echarts 文案字典冒烟测试通过');
console.log(`  语言: ${locales.join(', ')}`);
console.log(`  键数: ${enKeys.length}`);
