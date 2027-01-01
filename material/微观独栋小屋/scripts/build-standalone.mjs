#!/usr/bin/env node
/**
 * 构建并内联为单个可直接双击打开的 HTML 文件。
 * 先在 dist/ 输出常规 Vite 构建产物，再把 JS / CSS 内联进一份 HTML：
 *   1. dist/微观独栋小屋.html   —— 构建目录里的单文件版
 *   2. 项目根目录/微观独栋小屋.html —— 最终交付的单文件
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

await build({ configFile: path.join(root, "vite.config.js"), logLevel: "info" });

const distDir = path.join(root, "dist");
let html = await fs.readFile(path.join(distDir, "index.html"), "utf8");

const scriptMatch = html.match(/<script[^>]*\bsrc="\.?\/?(assets\/[^"]+\.js)"[^>]*><\/script>/);
const styleMatch = html.match(/<link[^>]*rel="stylesheet"[^>]*href="\.?\/?(assets\/[^"]+\.css)"[^>]*>/);

if (!scriptMatch) throw new Error("dist/index.html 中未找到入口脚本引用");
const jsPath = path.join(distDir, scriptMatch[1]);
const js = await fs.readFile(jsPath, "utf8");
const inlinedJs = js.replace(/<\/script/gi, "<\\/script");

// 注意：必须使用函数替换，否则压缩后的 JS 里出现的 $&、$' 等会被 String.replace 当作特殊模式
let out = html.replace(scriptMatch[0], () => `<script type="module">\n${inlinedJs}\n</script>`);

if (styleMatch) {
  const css = await fs.readFile(path.join(distDir, styleMatch[1]), "utf8");
  out = out.replace(styleMatch[0], () => `<style>\n${css}\n</style>`);
} else {
  throw new Error("dist/index.html 中未找到样式表引用");
}

// 清理 modulepreload 等已内联后不需要的外链
out = out.replace(/<link[^>]*rel="modulepreload"[^>]*>\s*/g, "");

if (/\.\/assets\//.test(out) || !out.includes("</script>") || !out.includes("<style>")) {
  throw new Error("单文件内联失败：仍存在外部资源引用或标签不完整");
}

const singleName = "微观独栋小屋.html";
const distTarget = path.join(distDir, singleName);
const rootTarget = path.join(root, singleName);
await fs.writeFile(distTarget, out, "utf8");
await fs.writeFile(rootTarget, out, "utf8");

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`\n单文件 HTML 已生成：`);
console.log(`  ${path.relative(root, distTarget)}  (${kb(Buffer.byteLength(out))})`);
console.log(`  ${path.relative(root, rootTarget)}  (${kb(Buffer.byteLength(out))})`);
