/**
 * 构建 dsh-echarts runtime
 *
 * 1. 用 esbuild 把 runtime/echarts-runtime.js（按需引入 ECharts 模块）
 *    打包为独立 ESM → lib/echarts-runtime.js。
 * 2. 计算产物内容哈希（12 位），把 lib/client.js 里的 __RUNTIME_REV__
 *    替换为该哈希（Cache-Busting，配合 webServer 的 immutable 缓存头）。
 * 3. 生成 lib/echarts-runtime.js.LEGAL.txt（第三方声明，dsh-mermaid 同款惯例）。
 *
 * 用法：node scripts/build.mjs
 */
import { readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const runtimeSrc = path.join(root, 'runtime', 'echarts-runtime.js');
const runtimeOut = path.join(root, 'lib', 'echarts-runtime.js');
const clientSrc = path.join(root, 'lib', 'client.js');

async function main() {
  // 1) 打包 runtime。
  await build({
    entryPoints: [runtimeSrc],
    outfile: runtimeOut,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2020'],
    sourcemap: false,
    minify: true,
    legalComments: 'none',
    logLevel: 'info',
  });

  // 2) 计算哈希并注入 client.js。
  const code = await readFile(runtimeOut, 'utf8');
  const rev = createHash('sha256').update(code).digest('hex').slice(0, 12);
  let client = await readFile(clientSrc, 'utf8');
  // 兼容两种状态：占位符 __RUNTIME_REV__，或上一次构建写入的 12 位 hash。
  // 早期版本只认占位符，二次构建会直接抛错——改为「要么占位符，要么既有 hash」。
  const placeholder = /__RUNTIME_REV__/g;
  const existing = /(const RUNTIME_REV = ')([0-9a-f]{12})(')/g;
  let before = 0;
  if (placeholder.test(client)) {
    before = 1;
    client = client.replace(placeholder, rev);
  } else {
    before = (client.match(existing) || []).length;
    client = client.replace(existing, `$1${rev}$3`);
  }
  if (before !== 1) {
    throw new Error(`预期替换 runtime rev 恰好 1 次，实际 ${before} 次（client.js 结构已变？）`);
  }
  await writeFile(clientSrc, client, 'utf8');

  // 3) 生成第三方声明。
  const legal = [
    'dsh-echarts-runtime',
    '',
    'This file bundles Apache ECharts (echarts), distributed under the Apache License 2.0.',
    '',
    'ECharts: https://echarts.apache.org/',
    'Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0',
    '',
    'Build tooling: esbuild (MIT License). See package dependencies.',
    '',
  ].join('\n');
  await writeFile(`${runtimeOut}.LEGAL.txt`, legal, 'utf8');

  console.log(`[dsh-echarts] runtime built -> ${path.relative(root, runtimeOut)} (rev=${rev})`);
  console.log(`[dsh-echarts] client.js rev placeholder updated (${before} -> 1)`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});