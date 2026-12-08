/**
 * option 消毒（sanitize）—— 纯函数模块，不依赖 echarts，方便 node 单测。
 *
 * 背景：render_chart 的 option 只能跨进程序列化为纯 JSON，函数一律传不过来。
 * 但 ECharts 里有几个字段**只接受函数**：
 *   - tooltip.valueFormatter（tooltipMarkup.js 直接 `valueFormatter(...)` 调用）
 *   - 各类回调（axisLabel.formatter、label.formatter 等另当别论，它们支持字符串）
 *
 * 模型常把 valueFormatter 写成 `'{value}%'`。ECharts 用 `if (valueFormatter)` 判断
 * 存在性后**直接调用**，于是每次 hover 抛 `TypeError: ... is not a function`。
 * 异常发生在 updateAxisPointer 链路中间（axisTrigger.js: showPointer → showTooltip），
 * 一旦 tooltip 阶段抛错，整条链中断 —— 表现就是：
 *   - tooltip 永不出现；
 *   - axisPointer 竖线卡在第一次滑入的位置，后续鼠标移动不再跟随。
 * 图形本身渲染正常，极易误判为尺寸/CSS 问题。
 *
 * 这里把字符串模板编译成等价函数，既修 bug 又保留模型写的表达意图。
 */

/** 把 `'{value}%'` 这类模板编译为 ECharts 期望的回调。 */
export function compileValueFormatter(tpl) {
  const template = String(tpl);
  return (value) => {
    const list = Array.isArray(value) ? value : [value];
    return list.map((v) =>
      v === null || v === undefined ? '-' : template.replace(/\{value\}/g, String(v)),
    );
  };
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/**
 * 返回消毒后的旧对象副本（不原地修改入参，避免污染 React state / 调用方数据）。
 * 只克隆被改动的层级，未改动的子树保持引用共享，开销可忽略。
 */
function sanitizeTooltip(tooltip) {
  if (!isPlainObject(tooltip)) return { value: tooltip, changed: false };
  let changed = false;
  let next = tooltip;

  const vf = tooltip.valueFormatter;
  if (typeof vf === 'string') {
    next = { ...next, valueFormatter: compileValueFormatter(vf) };
    changed = true;
  } else if (vf !== undefined && typeof vf !== 'function') {
    // 数字 / 布尔 / 对象等其它非法形态：删掉，回退到默认数值渲染。
    next = { ...next };
    delete next.valueFormatter;
    changed = true;
  }

  const fm = next.formatter;
  // formatter 合法类型是 string 模板或 function；其它类型会被当 HTML 直接塞进
  // tooltip（甚至调用报错），删掉更安全。
  if (fm !== undefined && typeof fm !== 'string' && typeof fm !== 'function') {
    if (!changed) next = { ...next };
    delete next.formatter;
    changed = true;
  }

  return { value: next, changed };
}

/**
 * 递归修正 option 中「只接受函数却喂了字符串」的字段。
 * @param option 完整 ECharts option（纯 JSON）。
 * @returns 消毒后的 option（可能是新对象）。
 */
export function sanitizeOption(option) {
  if (!isPlainObject(option)) return option;
  let out = option;

  const assign = (key, value) => {
    if (value === out[key]) return;
    if (out === option) out = { ...option };
    out[key] = value;
  };

  // tooltip 可能是对象或数组（多 tooltip 配置）。
  if (Array.isArray(option.tooltip)) {
    let listChanged = false;
    const list = option.tooltip.map((t) => {
      const r = sanitizeTooltip(t);
      if (r.changed) listChanged = true;
      return r.value;
    });
    if (listChanged) assign('tooltip', list);
  } else {
    const r = sanitizeTooltip(option.tooltip);
    if (r.changed) assign('tooltip', r.value);
  }

  if (Array.isArray(option.series)) {
    let seriesChanged = false;
    const series = option.series.map((s) => {
      if (!isPlainObject(s)) return s;
      let sNext = s;

      const st = sanitizeTooltip(s.tooltip);
      if (st.changed) {
        sNext = { ...sNext, tooltip: st.value };
        seriesChanged = true;
      }

      // 数据项级别也可能带 tooltip（`data: [{ value, tooltip: {...} }]`）。
      if (Array.isArray(sNext.data)) {
        let dataChanged = false;
        const data = sNext.data.map((item) => {
          if (!isPlainObject(item) || item.tooltip === undefined) return item;
          const it = sanitizeTooltip(item.tooltip);
          if (!it.changed) return item;
          dataChanged = true;
          return { ...item, tooltip: it.value };
        });
        if (dataChanged) {
          sNext = { ...sNext, data };
          seriesChanged = true;
        }
      }

      return sNext;
    });
    if (seriesChanged) assign('series', series);
  }

  return out;
}
