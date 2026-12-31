import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedControls, compareEvidence } from './interaction-closeout.mjs';

const scope = {required:['出牌','对手应答'], views:['桌面'], sources:{'Board.tsx':'原版本'}};
const entry = name => [name,'点击','检查状态','截图','[桌面](evidence/missing.png)','passed','无'];
const check = (rows, changes=scope.sources) => compareEvidence(scope,rows,changes).join('\n');
test('删行、重复、假豁免和未验收不能冒充完成',()=>{
  const row = entry('出牌');
  assert.match(check([row,row]),/重复记录/);
  assert.match(check([row]),/缺少交互 对手应答/);
  row[5]='not-applicable';
  row[6]='已有其他链路';
  assert.match(check([row]),/不可豁免/);
  row[5]='current-scope-gap';
  assert.match(check([row]),/未验收/);
});
test('附件与范围漂移阻止最终交付',()=>{
  const row = entry('出牌');
  assert.match(check([row]),/证据不可读/);
  row[4]='[触屏](evidence/missing.png)';
  assert.match(check([row]),/缺少 桌面/);
  for(const changes of [{},{'Board.tsx':'改变'},{...scope.sources,'input.ts':'新增'}])
    assert.match(check([row],changes),/交互候选变更/);
});

test('新增和删除的控件、命令均提示复核，忽略上下文和文件头',()=>{
  const diff = ['+++ b/form.tsx','--- a/form.tsx','-<button data-testid="cancel"/>','+<button onClick={apply}/>','+dispatch(MOVE, payload)',' case unchanged:'].join('\n');
  assert.deepEqual(changedControls(diff),['-data-testid="cancel','+onClick={apply','+dispatch(MOVE']);
});
