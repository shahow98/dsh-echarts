/**
 * dsh-echarts — Host 端
 *
 * 职责（二合一）：
 * 1. 向 LLM 注册 render_chart 工具：模型提交完整 ECharts option（纯 JSON），
 *    宿主做基本校验后返回确认文本；Client 端负责把 option 渲染成对话内图表卡片。
 * 2. 通过 webServer 静态提供 ECharts runtime（按需打包的 ESM，非 CDN），
 *    Client 用 <script type="module"> 动态 import 加载。
 *
 * 参考实现：dsh-mermaid（runtime 静态服务 + import() 按需加载的同款模式）。
 */
import { readFile } from 'node:fs/promises';
import { defineTool } from '@deepseek-ai/dsh-tools';

export const inject = ['tools', 'webServer'];

/** Runtime 静态路径（Client 端以 ?rev= 做缓存破击）。 */
export const RUNTIME_PATH = '/dsh-echarts/echarts-runtime.js';
const runtimeFile = new URL('./echarts-runtime.js', import.meta.url);

/**
 * render_chart 工具定义。
 *
 * 设计约束（写入 description，模型会读）：
 * - option 必须是**纯 JSON 可序列化**对象（ECharts formatter 等函数无法跨进程传输）；
 * - series 数组必填，每项 type 决定图表类型；
 * - 简单二次校验在 execute 内完成，无效输入直接抛错（含给模型的反馈文本）。
 */
const renderChart = defineTool({
  name: 'render_chart',
  description:
    '在对话流中渲染一张 ECharts 图表卡片。option 必须是完整的 ECharts option 对象（纯 JSON 数据：' +
    '不能包含函数，如 formatter / axisLabel.formatter / tooltip.formatter 等回调都无法传递；' +
    '如需定制文本请用 ECharts 支持的数据字段）。' +
    '特别注意 tooltip.valueFormatter 只接受函数，无法传字符串——' +
    '若想给数值加单位/百分号，请改用 tooltip.formatter 字符串模板（如 "{b}: {c}%"，' +
    '或按系列手写 "{a0}: {c0}%"），不要用 valueFormatter 传模板。' +
    '必须包含非空 series 数组，每项 series.type 决定图表类型，' +
    '支持 line / bar / pie / scatter / radar / funnel / gauge / sankey / treemap / graph / heatmap / candlestick / boxplot / effectScatter 等常用类型。' +
    '高度默认按内容自动估算（类目数、漏斗层数、图例条目数等），一般不要传 height；' +
    '仅在需要特意放大/缩小时传 height（像素，180-1600），卡片高度会被固定为该值。' +
    '渲染完成后图表会作为独立卡片插入对话，用户可拖动卡片底边调整高度。',
  parameters: {
    option: { type: 'json', description: '完整的 ECharts option 对象（纯 JSON 数据，禁止函数）' },
    height: {
      type: 'integer',
      description:
        '可选。图表固定高度（像素，180-1600）。不传则按内容自动估算，推荐不传。',
    },
  },
  output: {
    schema: { type: 'string' },
    render: (args, value) => [{ type: 'text', text: value }],
  },
  async execute(args) {
    const option = args.option;
    if (!option || typeof option !== 'object' || Array.isArray(option)) {
      throw new Error('render_chart: option 必须是 ECharts option 对象（纯 JSON）。');
    }
    const series = option.series;
    if (!Array.isArray(series)) {
      throw new Error('render_chart: option.series 必须是数组。');
    }
    if (series.length === 0) {
      throw new Error('render_chart: option.series 不能为空——至少提供一个 series 才会渲染图表。');
    }
    const types = [];
    for (const s of series) {
      if (!s || typeof s !== 'object' || Array.isArray(s) || typeof s.type !== 'string') {
        throw new Error('render_chart: 每个 series 项必须是对象且包含字符串 type 字段。');
      }
      if (!types.includes(s.type)) types.push(s.type);
    }
    const raw = args.height;
    const explicitHeight =
      typeof raw === 'number' && Number.isFinite(raw)
        ? Math.min(1600, Math.max(180, Math.round(raw)))
        : null;
    const kind = types.length > 1 ? `${types.join('、')}（${series.length} 个系列）` : types[0];
    const heightText =
      explicitHeight === null ? '高度按内容自适应' : `固定高度 ${explicitHeight}px`;
    // 常见误用检测：tooltip.valueFormatter 只接受函数，字符串会在 hover 时抛错，
    // 导致 tooltip 不显示 + axisPointer 卡死。Client 端已自动补偿，这里同时提醒模型改正。
    const hints = [];
    const tooltips = [];
    if (option.tooltip) tooltips.push(...(Array.isArray(option.tooltip) ? option.tooltip : [option.tooltip]));
    for (const s of series) if (s.tooltip) tooltips.push(s.tooltip);
    if (
      tooltips.some(
        (t) => t && typeof t === 'object' && t.valueFormatter !== undefined && typeof t.valueFormatter !== 'function',
      )
    ) {
      hints.push(
        '注意：tooltip.valueFormatter 只接受函数（JSON 传不了函数），本次已自动转换；建议改用 tooltip.formatter 字符串模板（如 "{b}: {c}%"）。',
      );
    }
    const hintText = hints.length ? ` ${hints.join(' ')}` : '';
    return `图表已渲染：${kind}，${heightText}。${hintText}`;
  },
});

function apply(ctx) {
  // 1) 静态提供 ECharts runtime（方式与 dsh-mermaid 一致：GET/HEAD + 不可变缓存）。
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: RUNTIME_PATH,
        async handler(req, res) {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405);
            res.end();
            return;
          }
          try {
            const body = await readFile(runtimeFile);
            res.writeHead(200, {
              'content-type': 'text/javascript; charset=utf-8',
              'cache-control': 'public, max-age=31536000, immutable',
            });
            res.end(req.method === 'HEAD' ? undefined : body);
          } catch {
            res.writeHead(404);
            res.end();
          }
        },
      }),
    'dsh-echarts: runtime route',
  );

  // 2) 注册 render_chart 工具。
  ctx.effect(() => ctx.tools.register(renderChart), 'dsh-echarts: render_chart');
}

export { apply };