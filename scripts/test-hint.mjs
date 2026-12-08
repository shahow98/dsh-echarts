import fs from 'node:fs';

const src = fs.readFileSync('lib/index.js', 'utf8');
const start = src.indexOf('const hints = [];');
const end = src.indexOf('return `图表已渲染', start);
if (start < 0 || end < 0) throw new Error('hint 块未找到');
const block = src.slice(start, end);
const fn = new Function('option', 'series', block + 'return hintText;');

const cases = {
  'string valueFormatter': { tooltip: { trigger: 'axis', valueFormatter: '{value}%' } },
  'no tooltip': {},
  'function-free object tooltip': { tooltip: { trigger: 'axis' } },
  'tooltip array with string': { tooltip: [{ trigger: 'axis' }, { valueFormatter: '{value}%' }] },
  'series-level string': { tooltip: { trigger: 'item' }, __seriesTooltip: { valueFormatter: '{value}%' } },
  'non-string valueFormatter': { tooltip: { valueFormatter: 42 } },
  'illegal object valueFormatter': { tooltip: { valueFormatter: { a: 1 } } },
};

const SHOULD_WARN = new Set([
  'string valueFormatter',
  'tooltip array with string',
  'series-level string',
  'non-string valueFormatter',
  'illegal object valueFormatter',
]);

let failed = 0;
for (const [name, option] of Object.entries(cases)) {
  const seriesTooltip = option.__seriesTooltip;
  delete option.__seriesTooltip;
  const series = [{ type: 'line', ...(seriesTooltip ? { tooltip: seriesTooltip } : {}) }];
  const out = fn(option, series);
  const warned = out.trim().length > 0;
  const ok = SHOULD_WARN.has(name) === warned;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(30)} warn=${warned}`);
  if (warned) console.log(`    ${out.trim()}`);
}
if (failed) {
  console.error(`\n${failed} 个用例失败`);
  process.exit(1);
}
console.log('\n✓ valueFormatter 提示逻辑单测通过');
