/**
 * 校验 dsh-echarts 构建产物
 *
 * 检查：
 * - lib/echarts-runtime.js 存在且非空
 * - lib/client.js 中 __RUNTIME_REV__ 已被实际哈希替换（不含占位符）
 * - lib/echarts-runtime.js.LEGAL.txt 存在
 *
 * 用法：node scripts/check-runtime.mjs
 */
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const checks = [
  ['lib/echarts-runtime.js', (c) => c.length > 1000 && c.includes('echarts'), 'runtime 产物缺失或为空'],
  ['lib/client.js', (c) => !c.includes('__RUNTIME_REV__'), 'client.js 中的 rev 占位符未被替换'],
  ['lib/echarts-runtime.js.LEGAL.txt', () => true, '第三方声明缺失'],
];

let failed = false;
for (const [rel, test, msg] of checks) {
  const p = path.join(root, rel);
  try {
    const c = await readFile(p, 'utf8');
    if (!test(c)) {
      console.error(`✗ ${rel}: ${msg}`);
      failed = true;
    } else {
      console.log(`✓ ${rel}`);
    }
  } catch {
    console.error(`✗ ${rel}: ${msg}`);
    failed = true;
  }
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log('✓ runtime 校验通过');
}