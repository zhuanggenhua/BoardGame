# Change: 木叶忍者 DIY 派系接入

## Why
- 用户提供了新派系的完整单卡牌面和数量裁定，要求在现有大杀四方项目中实现可玩的自定义派系。
- 用户确认手里剑由起爆符替换，不进入牌组；20 张实体牌另加 2 张基地。

## What Changes
- 新增独立 DIY 派系，暂用中文名「木叶忍者」、标识 `diy_konoha`；中文界面 DIY 开关控制可见性。
- 14 个唯一卡面（20 张实体），另有 2 个基地；八忍犬采用已有 fusion 模式，而非重复占两张物理牌。
- 先锁本轮用户上传素材和规则合同，再接入资源、定义、交互、AI 合法动作和牌组能力；仅扩展现有机制无法承接的部分。
- 生命周期按 hidden → in_progress → 人工批准完成态推进。

## Impact
- Affected specs: `smashup-konoha-faction`。
- Affected code: `src/games/smashup/` 的 faction registry、atlas、card/base 定义、能力和既有规则机制、测试、中文 locale 及新增资源索引。
- 范围：当前 `main` 工作树的本地实现；不改变其他派系规则、通用 UI、其他游戏或远端部署，除非确认存在本派系直接依赖的必要机制缺口。
- 需在既有 `refactor-smashup-action-resolution` 工作范围内核对共享结算所有权，避免并行实现。
- 参考基线：现有 DIY 葫芦娃入口与已有 fusion 卡牌；交互沿已有决斗、交换、附着、检索、响应窗口和 AI outcome 合同。
- 验收：逐卡及基地的真实命令结算、负向路径、生命周期、AI 合法性、资源映射和中文 DIY 选派系入口；未完成的对象不开放为完成态。
