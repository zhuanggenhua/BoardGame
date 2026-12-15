// Run with node artifacts/betrayal-start-house/build.mjs
import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const result=await build({absWorkingDir:process.cwd(),entryPoints:['preview.js'],bundle:true,minify:true,write:false,loader:{'.glb':'binary'}});
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小黑屋 · 初始宅邸</title>
<style>
*{box-sizing:border-box}body{margin:0;overflow:hidden;background:radial-gradient(ellipse at 46% 45%, #273139 0%, #10171c 53%, #06080b 92%);color:#ebe0c9;font:14px Georgia,"SimSun",serif}
[hidden]{display:none}canvas{display:block;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}
nav{position:absolute;bottom:3.1%;left:50%;transform:translateX(-50%);display:flex;align-items:center;white-space:nowrap;max-width:96vw;overflow:auto;border:1px solid #ae89504d;background:#130f0df0;box-shadow:0 4px 20px #0007;border-radius:3px;padding:0 6px}
button{background:none;color:#d0bd99;border:0;position:relative;font:inherit;letter-spacing:.11em;padding:0 clamp(8px,1.26vw,26px);height:46px;cursor:pointer}
button:hover,button[aria-current=true]{color:#ffdf98;background:linear-gradient(transparent,#c6995024);box-shadow:inset 0 -2px #d6a65e}
button:nth-child(2),button:last-child{border-left:1px solid #b992543b}
small{font:12px system-ui;color:#b2a891;letter-spacing:.075em;position:absolute;top:23px;right:25px;pointer-events:none}
output{position:absolute;top:20px;left:24px;font-size:16px;letter-spacing:.18em;text-shadow:0 2px 3px #000}
@media(max-width:750px){button{font-size:12px;padding:0 7px;letter-spacing:0}small{display:none}}
</style><output>正在搭建宅邸…</output><small>拖动环视　滚轮缩放　右键平移　H 隐藏界面</small><nav></nav>
<script>${result.outputFiles[0].text.replaceAll('</script','<\\/script')}</script></html>`;
await writeFile('index.html',html);
