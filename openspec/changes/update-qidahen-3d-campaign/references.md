# 地图实证
purpose: user-requested-source-review
productAcceptance: not-claimed

Game UI Database 检索被 robots 拒绝，复核工作区 temp/commercial-map-reference-20261027 缓存的官方原图。
- [CK3 势力总览](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1158310/ba7f77f7eb96d48f267e970583ddaa32b3b5eb98/ss_ba7f77f7eb96d48f267e970583ddaa32b3b5eb98.1920x1080.jpg?t=1797612368) 与下方近景图对照。总览的视觉中心是疆域、接壤和大地名，近景用窄边、建筑和小字号补细节。七大恨用玩家提供的 qidahen-main-map.png、规则第 137 至 156 行、实际 region-mask.png 和 runtime-region-mask-regions.json 逐一核对。32 块地域与 3 个朝鲜点位是读图主体，四个独立城镇按 markerBounds 放置。赫图阿拉、北京、白城仅作红边地标，无新点击目标。
- [CK3 男爵领](https://forumcontent.paradoxplaza.com/public/510962/dd_02_baronies.png) dd_02_baronies.png。地域边线沿地貌，聚落在内部。实机版图以玩家提供的 Workshop 2228142777 的 TableURL 原图为准。原图按 1265 × 893 记录，边线见 src/games/qidahen/ui/printedProvinces.ts。地形连续，领地按共边折线分别填充。原轮盘和表格遮住的线段按两端延伸，属于补绘。旧 region-mask.png 仅用作历史对照，已退出开局和对局的领地着色、落子与点选路径。
- [CK3 帝国](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1158310/0ed600e9f23f5fd9eebaa4bc16e883b5fbc12d46/ss_0ed600e9f23f5fd9eebaa4bc16e883b5fbc12d46.1920x1080.jpg) ck3-store-4.jpg。近景有立体群山、聚落、不同归属的边界和地图模式控件。沿用边缘切换与地形层级，舍弃角色大面板。
- [文明 VI 手册第 70 页](https://downloads.2kgames.com/civilization/vi/manuals/eu/CIV_VI_25TH_ONLINE_MANUAL_ENG.pdf#page=70) civ6-movement-screenshot.jpeg。单位、分段路线和目标区分，保留七大恨区域轮廓，不套六角格。
- [CK3 开局](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1158310/32cf2ae765069af12ccffe18ae7a7d2b03999472/ss_32cf2ae765069af12ccffe18ae7a7d2b03999472.1920x1080.jpg) ck3-store-12.jpg。横向比较开局对象。七大恨用现有阵营章和剧本可用性，确认操作固定在底部。
- 战斗阶段对照工作区 temp/qidahen-references-20261207/03-ck3-active-combat-phases.png。两阵兵力与阶段同屏。项目 e2e/qidahen/battleRecording.ts 要求守上攻下，按此保留两行，各列对齐参战棋子、实际掷骰和对手所受损伤。
- [装甲军团 2 战役地图](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1072040/ss_3866fd07e1ebb55bddf73e45f9a51bf0a919f30b.1920x1080.jpg) 复看商店第 5、8、9 张图。连续的山地分隔平原，河口与海岸可读，单位轮廓在山前仍有辨识度。保留本作地区制和暗兵旗。
- [全面战争 三国战场](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/779340/ss_82b431d0e99eff54583fb4abe17bf805d1fa1a03.1920x1080.jpg) 复看商店第 8、11、12 张图。取分层山林、关城和低视角体量关系，场内建筑、地表、兵模均在本地生成。未搬用游戏素材。
- 以上只用于 PC 界面对照。未找到同规格共享轮盘加手牌支付，亦未从静帧推断拖动、取消或移动端行为。这些沿用本游戏既有合同。

## 操作动态实证
- [UI Juice Animator](https://asago.itch.io/ui-juice-animator) 演示一按每秒 8 帧读取。前两秒静止，约 2.25 秒悬停增亮，3.125 秒按下压缩变暗，3.25 至 3.5 秒弹回。演示二约 2.4 至 3.1 秒菜单错峰出现。采用短压缩回弹与三席错峰，保持命中区域稳定。
- [Hitfeel Kit](https://inkharbor.itch.io/hitfeel-kit) 演示按每秒 16 帧读取。约 1.25 秒起亮，1.31 至 1.5 秒受击方位移，数值升起，约 1.8 秒回稳。只采纳受击侧短位移和数值出现，取消镜头晃动和满屏碎片。时点取自示范动图，产品以物理骰回调为准。
- 兵俑参考上列文明 VI 的长兵器轮廓、明暗底座和局部投影，阵营沿用本项目明、蒙、金印记与兵种，几何与材质独立制作。

## 战役地图的阅读顺序

- [震旦长垣常规战役视角](https://steamcommunity.com/sharedfiles/filedetails/?id=2940459225) 为玩家创意工坊截图，远端群山偏冷，前景平原留空，沿城墙出现少量城名与军事目标。采用分层地名和周边功能区，避免把所有权、人口、等级同时铺满地图。
- [长垣近景](https://alcasthq.com/warhammer3-campaign-map-flyover-details/) 与 [带界面的战役图](https://www.gamepressure.com/total-war-warhammer-3/total-war-warhammer-3-grand-cathay-unique-mechanics/z2f750) 分别用于检查主关楼、沿线附属台和战略聚焦区。仅借用主次关系，路线取七大恨的内外墙坐标。
- [金山岭实景](https://english.www.gov.cn/news/202508/26/content_WS68aceb94c6d0868f4e8f510a.html) 中，树木覆盖墙下的阴坡，墙垛受光，敌台沿山脊间隔出现。用连续墙道、双侧垛口、错缝砖和成组树林表现这些关系。
- [全面战争三国官渡战役地图](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1493250/ss_51ed2d5d94a27f6e0ec8ae38e500c12e2eb95bdc.1920x1080.jpg) 以浅滩、大片田地和集中山林托住双方主将。沿用现有的兵种、密兵可见性和派系划分，留出驿路与田间空地。

## 地图交战

- 参考项目现存的 CK3 战斗阶段实机图（03-ck3-active-combat-phases.png）和[同类战局记录](https://ameblo.jp/rhyoumam/entry-12864747083.html)，保留双方阵营关系、战斗阶段和站位。七大恨让数字靠边，交战线占主要视野。
- [文明 VI 官方手册的远程和攻城画面](https://downloads.2kgames.com/civilization/vi/manuals/eu/CIV_VI_25TH_ONLINE_MANUAL_ENG.pdf#page=87)用于核对战斗的位置和地图对象关系。近景仍沿用本局河岸、山脊和城池。以上参考没有提供七大恨的物理骰与逐段士气组合，读数与出手时机按本项目的规则和录像核对。

## 外交与事件的左右对照

- 左侧参考《十字军之王 III》官方[外交提案](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1158310/de2949093722f29adf0a273e99bccdf19106bb68/ss_de2949093722f29adf0a273e99bccdf19106bb68.1920x1080.jpg)和[领地选择](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1158310/6c9ef07c79ecb5253d81c75fa846faff3eec0970/ss_6c9ef07c79ecb5253d81c75fa846faff3eec0970.1920x1080.jpg)。参考对象、影响和最终决定的阅读顺序。七大恨需要连续选择多个地区，地图仍可操作，名录、关系变化和派遣命令置于一侧。
- [朋友与敌人事件实图](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2114760/ss_9b32a81a5228862cc089e10cc258cd8f7bb36dfc.1920x1080.jpg)将人物和事件选项放在同一画面中。七大恨的非空间事件保留原牌，左边选效果，右边核对牌面。进入具体弃兵时让出地图，选中部队和对应名单同步反馈。
- 右侧来自本地 campaign-decisions.e2e.ts 的实际操作。规则依据为外交轮盘候选和结算、权斗与政变事件阶段与选兵上限。外交章沿用 mapTokens 的双面素材映射，事件牌使用普通手牌 atlas05 与事件定义对应的原图帧。参考图只用于对照，不进入游戏资源。

## 人物与交接的实图对照

- 《十字军之王 III》[开局选人](https://store.steampowered.com/app/1158310/)把开局位置与人物联系起来。七大恨选择阵营仍展示原兵块、部队数和剧本位置，代表人物跟随选择，进入布兵或查阅剧本时让位。
- [《全面战争》社区实机](https://community.creative-assembly.com/total-war/total-war-warhammer/bugs/11220-endless-turn-taken-by-wulfric-ai)可见中央上沿阵营顺序及播放控制。只参考操作组织，不参考帖子报告的故障。[玩家的操作说明](https://www.reddit.com/r/totalwar/comments/k3fu8j/)区分相机跟随与加速。本作按逐步收到的公开行动播放，显示当前步进度，不用预估的对手总行动数。
- 三方使者、交涉代表与背景为内置 ImageGen 生成的原创美术，转为 WebP 收入 src/assets/qidahen。使者不对应具体历史人物。原兵牌、人口与卡牌的图像仍从既有素材加载。

## 势力检视、手牌和应战

- [《十字军之王 III》商店第 4 张截图](https://store.steampowered.com/app/1158310/)把人物和领地详情放在左侧，右侧保留地图。七大恨的阵营切换留在顶栏，点已公开的军备或人物才展开原卡。
- [《杀戮尖塔》社区实机](https://steamcommunity.com/app/646570)展示满手时的重叠扇面与抬起的单张牌。七大恨按可用宽度分配牌间距，超过容量后保留可点击的牌边。
- [《全面战争：战锤 III》战前实机](https://wikiwiki.jp/tw-warhammer/%E6%88%A6%E9%97%98%E3%81%AE%E6%B5%81%E3%82%8C)在指令旁并列双方兵力。暗棋只对照公开数量，守城和出城尚未决定时不推测兵力。
