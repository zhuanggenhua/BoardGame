import test from 'node:test';
import assert from 'node:assert/strict';
import { collectReleaseAssets, missingObjects, verifyAndroidMedia } from './release-assets.mjs';

const sha256 = 'a'.repeat(64);
const meta = { bytes: 37, sha256 };
const manifest = { basePrefix:'official/haunted/', scope:'official', manifestVersion:1, files:{
    'films/mix2/story': { variants:{mp4:meta} },
    'foley/compressed/steps': { variants:{ogg:meta} },
    'models/stone': { variants:{glb:meta} },
    'art/compressed/card': { variants:{webp:meta} },
    'art/card': { variants:{png:meta} },
}};
test('游戏改动重查既有清单，遗漏和同尺寸内容变更均补传，跳过源图和相同版本', () => {
    const expected = collectReleaseAssets(manifest);
    assert.equal(expected.size, 4);
    const remote = new Map([...expected.keys()].map(key => [key,{size:37,sha256}]));
    assert.deepEqual(missingObjects(expected, remote), []);
    remote.delete('official/haunted/films/mix2/story.mp4');
    remote.get('official/haunted/foley/compressed/steps.ogg').sha256 = 'b'.repeat(64);
    assert.deepEqual(missingObjects(expected, remote), ['official/haunted/films/mix2/story.mp4','official/haunted/foley/compressed/steps.ogg']);
});
test('缺 SHA 或危险路径不能产生发布计划', () => {
    for (const path of ['../outside','missing']) {
        assert.throws(() => collectReleaseAssets({...manifest, files:{[path]:{variants:{mp4:{}}}}}));
    }
});

test('网页可用而安卓差异包缺片时仍阻止部署', async t => {
    const expected = collectReleaseAssets(manifest);
    const path = 'official/mobile-packages/android/edge/games/haunted.json';
    const index = 'https://assets.easyboardgame.top/official/mobile-packages/android/edge/file-index/haunted/v1.json';
    t.mock.method(globalThis, 'fetch', async url => Response.json(url === index
        ? { files: [] } : { assetPack: { fileIndexUrl: index } }));
    await assert.rejects(verifyAndroidMedia(expected.keys(), expected, new Map([[path, {}]])), /安卓|Android 资源索引未更新/);
});
