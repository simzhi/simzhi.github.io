/* 打包 3D Logo：src/logo3d/ → static/logo3d/
   · logo3d.js：入口，很小，所有页面都会加载
   · scene-<hash>.js：three.js + 渲染代码，只在需要时按需加载
   three.js 打包进网站自己的文件里，不从 CDN 加载（访客的 IP 不会发给第三方）。
   只有修改了 src/logo3d/ 才需要运行：npm install && npm run logo3d，然后提交 static/logo3d/。 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'static/logo3d');

fs.rmSync(OUT, { recursive: true, force: true });
const result = await build({
  entryPoints: { logo3d: path.join(ROOT, 'src/logo3d/loader.js') },
  outdir: OUT,
  bundle: true,
  splitting: true,
  format: 'esm',
  minify: true,
  target: ['es2020'],
  chunkNames: 'scene-[hash]',
  legalComments: 'none',
  metafile: true
});

for (const [file, info] of Object.entries(result.metafile.outputs)) {
  console.log(`  ${path.relative(ROOT, file).replace(/\\/g, '/')}  ${(info.bytes / 1024).toFixed(1)} KB`);
}
console.log('✓ 已生成 static/logo3d/');
