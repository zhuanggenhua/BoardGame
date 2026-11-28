# 2026-11-25 线上反馈本地截图

## 2026-11-26 重新核对

按 2026-11-25 该批 9 条真人反馈 ID 从线上真实 Mongo 只读回查：5 条 `resolved`，僵尸领主与基地临界点两条 `closed`，团队合作与预备姿势 / 摇摆舞池 2 条 `open`，不代表已检索全部线上反馈。最初回查漏掉摇摆舞池及两条关闭项，已按原始清单补查。5 条 resolvedMethod 都注明本地修复、生产待发布。本次未修改线上状态。

在 `D:\gongzuo\webgame\BoardGame` 复用同工作树 shared-single 测试服务，重新运行以下真实浏览器 E2E，均 1/1 通过；截图已逐张核看：

- 生命的循环：`npm run test:e2e:file -- e2e/smashup/feedback-circle-of-life.e2e.ts`；预置局面，出牌从页面触发，交互选择由测试桥派发；截图 `test-results/evidence-screenshots/smashup/feedback-circle-of-life.e2e/生命的循环只提供一次其他角色的额外打出机会/_runs/e2e-1795676100365-rswl1d/生命的循环-只可选择其他角色.jpg`，以及同目录 `生命的循环-额外角色打出后.jpg`。
- 娜娜 / 辛巴：`npm run test:e2e:file -- e2e/smashup/feedback-lion-king-discard-power.e2e.ts`；预置弃牌与场上状态，页面显示两人各 +2；截图 `test-results/evidence-screenshots/smashup/feedback-lion-king-discard-power.e2e/幼狮和木法沙在弃牌堆时娜娜与辛巴显示力量加成/_runs/e2e-1795676043722-ptm41f/娜娜和辛巴-弃牌条件生效.jpg`。
- 投入战斗：`npm run test:e2e:file -- e2e/smashup/to-battle-get-down.e2e.ts`；预置局面，额外随从选择由测试桥派发，随后在页面点击战术和目标；截图 `test-results/evidence-screenshots/smashup/to-battle-get-down.e2e/代表态：投入战斗后玩家可选择就在今晚并作用于额外随从/_runs/e2e-1795676139801-yutjs6/投入战斗-选择额外战术.jpg` 和同目录 `就在今晚-结算后.jpg`。
- 武僧气：`npm run test:e2e:file -- e2e/dicethrone/dicethrone-token-response-window.e2e.ts '武僧攻击增伤只能使用旧气，当回合新气保留'`；预置新旧气并在页面点击，截图 `test-results/evidence-screenshots/dicethrone/dicethrone-token-response-window.e2e/武僧攻击增伤只能使用旧气，当回合新气保留/_runs/e2e-1795676191141-l7fxu2/武僧气-新气保留不能继续增伤.jpg` 和同目录 `武僧气-旧气可用于增伤.jpg`。未从自然对局打出获得气的手牌。

上述结果不证明实时多人联机或生产已生效；行动牌结算中牌区与空牌库回归仍未修复，不能因上述代表路径通过而宣称整个行动结算重构完成。E2E 重跑更新了本地资源 manifest；未提交或部署。

以下均为本地预置代表局，不代表已部署生产或真实多人联机；各图已逐张人工核看。

- “这个生命的循环可以打出很多很多随从”：真实打出鬣狗并选择附着生命的循环的角色，离场后仅提供其他合格幼狮，打出后没有第二次选择。截图 `test-results/evidence-screenshots/smashup/feedback-circle-of-life.e2e/生命的循环只提供一次其他角色的额外打出机会/_runs/e2e-1795614218842-c2btxh/生命的循环-只可选择其他角色.jpg` 和同目录 `生命的循环-额外角色打出后.jpg`。
- “幼狮在弃牌堆，娜娜没加 2 力”“木法沙进入弃牌堆后辛巴没加 2 力”：预置两张弃牌和两只随从，真实页面显示各 +2、基地合计 12，并由浏览器断言加力徽标。截图 `test-results/evidence-screenshots/smashup/feedback-lion-king-discard-power.e2e/幼狮和木法沙在弃牌堆时娜娜与辛巴显示力量加成/_runs/e2e-1795614283281-hf8dy3/娜娜和辛巴-弃牌条件生效.jpg`。
- “奋斗后无法显示、选择战术”：真实打出投入战斗、选择额外随从，然后出现可选战术就在今晚。截图 `test-results/evidence-screenshots/smashup/to-battle-get-down.e2e/代表态：投入战斗后玩家可选择就在今晚并作用于额外随从/_runs/e2e-1795613427719-1rbq9i/投入战斗-选择额外战术.jpg`。
- 美丽城堡报错：见 `2026-11-25-smashup-castle-recursion.md`；团队合作：见 `2026-11-25-teamwork-feedback.md`；摇摆仙境：见 `../smashup/smashup-zhongguo-faction-audit-2026-06-23.md`。
- 武僧新获得的气不能用于增伤：预置攻击响应时总计 2 气，其中 1 气本回合获得；真实页面点击消耗旧气后伤害从 5 到 6、剩余 1 气，再次点击不消耗气且出现规则提示。截图 `test-results/evidence-screenshots/dicethrone/dicethrone-token-response-window.e2e/武僧攻击增伤只能使用旧气，当回合新气保留/_runs/e2e-1795615018791-8d91qq/武僧气-新气保留不能继续增伤.jpg`。牌局和新旧气为状态预置，该 E2E 未从自然对局打出获得气的手牌；手牌获得及回合切换由领域测试覆盖。
