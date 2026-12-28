import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'vite';
import { webPublicFilesPlugin } from './web-public-files.mjs';

test('标准网页构建直接生成原裁剪合同保留的公共文件', async t => {
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'boardgame-web-public-'));
 t.after(()=>fs.rmSync(root,{recursive:true}));
 const retained=['robots.txt','locales/zh-CN/common.json','logos/logo_1_grid.svg','assets/i18n/assets-manifest.json','assets/i18n/zh-CN/smashup/assets-manifest.json','assets/common/assets-manifest.json','assets/common/images/home-v2/book-catalog-wide/compressed/1.webp','assets/atlas-configs/deck.json','assets/qidahen/small.svg'];
 const excluded=['logos/raw.png','assets/i18n/zh-CN/dicethrone/images/source.png','assets/common/images/source.png','assets/common/audio/source.wav','assets/betrayal/model.glb','assets/smashup/source.png'];
 fs.writeFileSync(path.join(root,'index.html'),'<main>Build</main>');
 for(const name of [...retained,...excluded]){const file=path.join(root,'public',name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,name);}
 const huge=path.join(root,'public/assets/qidahen/too-big.png');fs.writeFileSync(huge,'');fs.truncateSync(huge,26*1024*1024);
 await build({root,configFile:false,logLevel:'silent',plugins:[webPublicFilesPlugin(root)]});
 for(const name of retained)assert.equal(fs.readFileSync(path.join(root,'dist',name),'utf8'),name);
 for(const name of [...excluded,'assets/qidahen/too-big.png'])assert.equal(fs.existsSync(path.join(root,'dist',name)),false,name);
});

test('自定义预览目录与原生构建保留 Vite 的完整公共文件复制',async t=>{
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'boardgame-web-preview-'));
 t.after(()=>fs.rmSync(root,{recursive:true}));fs.mkdirSync(path.join(root,'public/assets/smashup'),{recursive:true});fs.writeFileSync(path.join(root,'index.html'),'<main>Preview</main>');fs.writeFileSync(path.join(root,'public/assets/smashup/source.png'),'source');
 for(const options of [{build:{outDir:'preview'}},{mode:'android'},{mode:'ios'}]){
  await build({root,configFile:false,logLevel:'silent',plugins:[webPublicFilesPlugin(root)],...options});
  assert.equal(fs.readFileSync(path.join(root,options.build?.outDir??'dist','assets/smashup/source.png'),'utf8'),'source');
 }
});
