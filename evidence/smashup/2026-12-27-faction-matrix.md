# 2026-12-27 大杀四方实施中派系逐项核对表

[返回补审报告](2026-12-27-faction-audit.md)

每行以 getAllCardDefs / getAllBaseDefs 的实体 ID 对齐。静态列检查双语名称与描述字段、运行图集、网格边界、根与游戏清单及本地 WebP 哈希。最后一列是供比对的现行中文文案，规则依据见主报告。测试位置是通过的能力测试或木叶录入测试中首个 ID 引用，木叶允许匹配辅助方法的短 ID。引用可能是夹具或旁证，不能证明对象每个子句均通过。

## 对象全集

| 派系 | ID | 名称 | 类型与数量或爆点及分值 | 图集与槽位 | 静态 | 测试引用（文件简称及行） | 现行文案 |
|---|---|---|---|---|---|---|---|
| diy_konoha | diy_konoha_kakashi | 旗木卡卡西 | minion ×1 | cards/diy_konoha_cards #0 | 通过 | konohaIntake#42、konoha-copy-duel#9 | 天赋：选择一个随从，复制其效果直到回合结束（打出即发效果会于复制时触发）。 |
| diy_konoha | diy_konoha_naruto | 漩涡鸣人 | minion ×4 | cards/diy_konoha_cards #1 | 通过 | konohaIntake#16、konoha-scoring#18 | 从你的牌库中搜寻一张与此随从同名的牌在此基地额外打出（其的打出即发效果不会触发），然后洗切你的牌库。 |
| diy_konoha | diy_konoha_sasuke | 宇智波佐助 | minion ×2 | cards/diy_konoha_cards #2 | 通过 | konohaIntake#16、konoha-copy-duel#54 | 天赋：选择你的一个随从，与此随从交换。 |
| diy_konoha | diy_konoha_sakura | 春野樱 | minion ×2 | cards/diy_konoha_cards #3 | 通过 | konohaIntake#16、konoha-copy-duel#99 | 持续：当此随从力量变化时，抽一张牌。 |
| diy_konoha | diy_konoha_ninken | 八忍犬 | fusion ×1 | cards/diy_konoha_cards #4 | 通过 | konohaIntake#42、konoha-copy-duel#87 | 随从：将你弃牌堆中的一张行动牌洗切入你的牌库。行动：附着在随从上。持续：此随从力量-3且能力无效。 |
| diy_konoha | diy_konoha_substitution | 替身术 | action ×1 | cards/diy_konoha_cards #5 | 通过 | konoha-scoring#21、diy_konoha#81 | 交换你的两个随从。特殊：在一个基地计分前，你可以打出此牌。 |
| diy_konoha | diy_konoha_final_valley_battle | 终末谷之战 | action ×1 | cards/diy_konoha_cards #6 | 通过 | konoha-copy-duel#10 | 选择你的一个基地的两个随从决斗。落败的随从返回你的手牌。 |
| diy_konoha | diy_konoha_fireball | 豪火球术 | action ×1 | cards/diy_konoha_cards #7 | 通过 | konoha-copy-duel#78、diy_konoha#43 | 消灭一个力量不大于你场上随从数的随从。 |
| diy_konoha | diy_konoha_sakura_resolve | 小樱的决心 | action ×1 | cards/diy_konoha_cards #8 | 通过 | diy_konoha#38 | 选择一个随从，与其同名的所有随从力量+2直到你的回合结束。 |
| diy_konoha | diy_konoha_graffiti | 鸣人的涂鸦 | action ×1 | cards/diy_konoha_cards #9 | 通过 | konohaIntake#53 | 附着在基地上。持续：此基地的能力无效且爆点-3。 |
| diy_konoha | diy_konoha_nine_tails | 九尾之力 | action ×1 | cards/diy_konoha_cards #10 | 通过 | konoha-copy-duel#100、diy_konoha#34 | 在一个随从上放置2个+1力量指示物。 |
| diy_konoha | diy_konoha_ninja_way | 这就是我的忍道 | action ×1 | cards/diy_konoha_cards #11 | 通过 | diy_konoha#122 | 特殊：当你的手牌于出牌阶段内达到上限时，你可以打出此牌，本回合你可以打出一个额外行动与随从。 |
| diy_konoha | diy_konoha_kunai | 苦无 | action ×2 | cards/diy_konoha_cards #12 | 通过 | konohaIntake#16、konoha-copy-duel#75 | 附着在随从上。持续：此随从力量-2。天赋：将此牌移动至另一个随从上。 |
| diy_konoha | diy_konoha_explosive_tag | 起爆符 | action ×1 | cards/diy_konoha_cards #13 | 通过 | konohaIntake#13、diy_konoha#64 | 附着在随从上。持续：此随从力量-2。回合结束时，若此随从力量为0，消灭此随从。 |
| diy_konoha | base_diy_konoha_final_valley | 终末谷 | 20 / 3-1-1 | base/diy_konoha_bases #0 | 通过 | konohaIntake#28、konoha-copy-duel#20 | 在此基地计分后，除第一名外的所有玩家可以将此处的一个随从返回其拥有者的手牌，而非置入弃牌堆。 |
| diy_konoha | base_diy_konoha_village | 木叶村 | 23 / 4-2-1 | base/diy_konoha_bases #1 | 通过 | konohaIntake#28、konoha-copy-duel#11 | 每回合你首次将牌附着于此基地的一个随从后，你可以打出一张额外随从。 |
| diy_killers | diy_killers_leatherface | 人皮脸 | minion ×1 | cards/diy_killers #0 | 通过 | diy-killers#1665 | 你可以从你的牌库或弃牌堆抽取电锯。 持续：每回合一次，你放置一枚+1力量指示器到这个仆从身上后，你可以摧毁这里的一个力量3或更少的仆从。 |
| diy_killers | diy_killers_freddy_krueger | 弗莱迪·克鲁格 | minion ×1 | cards/diy_killers #1 | 通过 | diy-killers#706 | 你可以从你的牌库或弃牌堆抽取爪子手套。 天赋：直到你的下个回合开始，这里其他玩家的仆从获得-1力量。你可以摧毁这里的一个力量1或更少的仆从。 |
| diy_killers | diy_killers_jason | 杰森 | minion ×1 | cards/diy_killers #2 | 通过 | diy-killers-chacha#33、diy-killers-good-boy#27 | 你可以从你的牌库或弃牌堆抽取大砍刀。 持续：每回合一次，这个仆从移动后，你可以摧毁那里的一个力量3或更少的仆从并获得+2力量直到回合结束。 |
| diy_killers | diy_killers_michael_myers | 麦克尔·麦尔斯 | minion ×1 | cards/diy_killers #3 | 通过 | diy-killers#92 | 你可以从你的牌库或弃牌堆抽取柯克船长面具。 特殊：这个基地计分前，你可以摧毁这里的一个印刷力量3或更少的仆从。 |
| diy_killers | diy_killers_pinhead | 钉子头 | minion ×1 | cards/diy_killers #4 | 通过 | diy-killers#557 | 你可以从你的牌库或弃牌堆抽取地狱魔盒。 天赋：转移一个你的行动到另一个仆从身上，或摧毁一个身上有地狱魔盒的仆从。 |
| diy_killers | diy_killers_captain_kirk_mask | 柯克船长面具 | action ×1 | cards/diy_killers #5 | 通过 | diy-killers#93 | 打出到你的仆从身上。 持续：这里的一个或更多仆从被摧毁后，这个仆从获得被摧毁仆从的总力量直到回合结束。 |
| diy_killers | diy_killers_savage_attack | 野蛮攻击 | action ×1 | cards/diy_killers #6 | 通过 | diy-killers#53 | 你可以在一个你有仆从的基地摧毁一个印刷力量3或更少的仆从，然后你可以让那里的一个杀人狂获得+3力量直到回合结束。 |
| diy_killers | diy_killers_cha_cha_cha_ha_ha_ha | 恰-恰-恰 哈-哈-哈 | action ×1 | cards/diy_killers #7 | 通过 | diy-killers-chacha#14、diy-killers-oh-no#26 | 移动一个你的仆从。你可以放置这张牌到你的牌库顶代替进入弃牌堆，或打出一个额外的行动。 |
| diy_killers | diy_killers_chainsaw | 电锯 | action ×1 | cards/diy_killers #8 | 通过 | diy-killers#1718 | 打出到你的仆从身上。 持续：你的回合开始时，放置一枚+1力量指示器到这个仆从身上。一个仆从被摧毁后，你可以移动这个仆从到那个基地或从那个基地移动到另一个基地。 |
| diy_killers | diy_killers_clawed_glove | 爪子手套 | action ×1 | cards/diy_killers #9 | 通过 | diy-killers-puzzle-box#317、diy-killers#903 | 打出到你的仆从身上。 天赋：这里的一个仆从获得-1力量直到你的下个回合开始。 持续：这里的一个或更多仆从被摧毁后，放置一枚+1力量指示器到这个仆从身上。 |
| diy_killers | diy_killers_good_boy | 他是个好孩子! | action ×1 | cards/diy_killers #10 | 通过 | diy-killers-good-boy#25、diy-killers#205 | 从你的弃牌堆放置一个仆从到你的手上，然后打出一个额外的行动。 |
| diy_killers | diy_killers_laundry_room | 躲藏在洗衣间 | action ×1 | cards/diy_killers #11 | 通过 | diy-killers-laundry#33、diy-killers#1620 | 打出到其他玩家的仆从身上。打出一个额外的行动。 持续：一个杀人狂打出或移动到这里后，除非它的控制者丢弃一张手牌然后移动这个仆从到一个没有杀人狂的基地，否则你可以摧毁这个仆从。 |
| diy_killers | diy_killers_improvised_weapon | 简易武器 | action ×1 | cards/diy_killers #12 | 通过 | diy-killers-origin-story#59、diy-killers#313 | 从你的牌库抽一张打出在仆从身上的行动。你可以打出它作为额外的行动；在回合结束时摧毁它。 |
| diy_killers | diy_killers_machete | 大砍刀 | action ×1 | cards/diy_killers #13 | 通过 | diy-killers-origin-story#43、diy-killers-puzzle-box#318 | 打出到你的仆从身上。 天赋：移动这个仆从到一个有其他玩家仆从的基地。 持续：这里的一个或更多仆从被摧毁后，你这里的每个仆从获得+1力量直到回合结束。在回合结束时，如果这个仆从本回合摧毁过一个仆从，返回这张牌到你的手上。 |
| diy_killers | diy_killers_oh_no | 哦 不！！！ | action ×1 | cards/diy_killers #14 | 通过 | diy-killers-oh-no#27、diy-killers#245 | 一个你的仆从获得+3力量直到回合结束。 特殊：你摧毁其他玩家的仆从后，你可以打出这张牌作为额外的行动。 |
| diy_killers | diy_killers_origin_story | 起源故事 | action ×2 | cards/diy_killers #15 | 通过 | diy-killers-good-boy#29、diy-killers-origin-story#25 | 从你的牌库顶抽一个仆从，或如果你没有杀人狂在游戏中，从你的牌库顶抽一个杀人狂。打出一个额外的行动。 |
| diy_killers | diy_killers_hell_puzzle_box | 地狱魔盒 | action ×1 | cards/diy_killers #17 | 通过 | diy-killers-puzzle-box#31、diy-killers#558 | 打出到你的仆从身上。 持续：如果这个仆从不是你控制，取消它的能力。一个或更多个仆从被摧毁后，抽一张牌。 |
| diy_killers | diy_killers_is_it_over | 结束了? | action ×2 | cards/diy_killers #18 | 通过 | diy-killers#242 | 从你的弃牌堆抽一个打出在仆从身上的行动。你可以打出它作为额外的行动。 |
| diy_killers | base_diy_killers_camp_crystal_lake | 水晶湖营地 | 20 / 4-3-1 | base/diy_killers_bases #0 | 通过 | diy-killers#1131 | 你摧毁这里的一个仆从后，这里的一个仆从获得被摧毁仆从的总力量直到回合结束。每回合一次，你打出一张牌到这里后，你可以摧毁这里一个力量不大于你在这个基地的牌的数量的仆从。 |
| diy_killers | base_diy_killers_nightmare_world | 梦魇世界 | 22 / 5-3-2 | base/diy_killers_bases #1 | 通过 | diy-killers#2145 | 这个基地计分前，摧毁这里力量最小的仆从。如果有多个力量最小的仆从，摧毁所有这些仆从。 |
| diy_clowns | diy_clowns_slapstick_clown | 滑稽小丑 | minion ×1 | cards/diy_clowns #0 | 通过 | diy-clowns#99 | 持续：你可以从你的弃牌堆打出一张标准行动来代替你的通常行动打出，然后放置它到你的牌库底来代替进入你的手上或弃牌堆。 |
| diy_clowns | diy_clowns_mrs_clown | 小丑夫人 | minion ×1 | cards/diy_clowns #1 | 通过 | diy-clowns#157 | 持续：每回合一次，你打出一个行动后，你可以抽一张牌。 |
| diy_clowns | diy_clowns_dancing_clown | 跳舞小丑 | minion ×1 | cards/diy_clowns #2 | 通过 | diy-clowns#283 | 天赋：如果你的弃牌堆有至少两个标准行动，随机选择它们中的一个，你可以打出它作为额外的行动，然后放置它到你的牌库底来代替进入你的手上或弃牌堆。 |
| diy_clowns | diy_clowns_mcdonald_clown | 麦当劳小丑 | minion ×1 | cards/diy_clowns #3 | 通过 | diy-clowns#767 | 展示你牌库顶的牌直到展示出两张行动。抽取一张然后丢弃另一张。重洗剩下的进你的牌库。 |
| diy_clowns | diy_clowns_silent_clown | 沉默小丑 | minion ×2 | cards/diy_clowns #4 | 通过 | anansi-web-resolution#37、diy-clowns#31 | 如果你这回合还未打出过行动，你可以选择你弃牌堆中的一张标准行动，打出它作为额外的行动，然后放置它到你的牌库底来代替进入你的手上或弃牌堆。 |
| diy_clowns | diy_clowns_clown_girl | 小丑女 | minion ×4 | cards/diy_clowns #6 | 通过 | diy-clowns#119 | 你可以搜索你的牌库来寻找一张行动牌，然后丢弃它。 |
| diy_clowns | diy_clowns_banana_peel | 香蕉皮 | action ×1 | cards/diy_clowns #10 | 通过 | diy-clowns#275 | 移动至多两个你的仆从从一个基地到另一个基地。如果这张牌是从弃牌堆打出的，你可以打出一个额外的行动。 |
| diy_clowns | diy_clowns_clown_car | 小丑车 | action ×1 | cards/diy_clowns #11 | 通过 | diy-clowns#276 | 从你的弃牌堆重洗至多两张牌到你的牌库。如果这张牌是从弃牌堆打出的，你可以打出一个额外的行动。 |
| diy_clowns | diy_clowns_jack_in_the_box | 惊吓盒 | action ×1 | cards/diy_clowns #12 | 通过 | diy-clowns#469 | 打出一个力量3或更少的额外仆从。如果这张牌是从弃牌堆打出的，你能打出的仆从力量改为4或更少。 |
| diy_clowns | diy_clowns_clown_pyramid | 小丑金字塔 | action ×1 | cards/diy_clowns #13 | 通过 | diy-clowns#806 | 这个基地上的每个你的仆从让你这里的一个仆从获得+1力量直到回合结束。你可以打出一个额外的行动。 |
| diy_clowns | diy_clowns_colorful_scarf | 彩色围巾 | action ×2 | cards/diy_clowns #14 | 通过 | anansi-web-resolution#38、diy-clowns#32 | 抽两张牌。如果这张牌是从弃牌堆打出的，你可以丢弃一张牌来额外抽一张牌。 |
| diy_clowns | diy_clowns_confetti_bucket | 五彩纸屑桶 | action ×1 | cards/diy_clowns #16 | 通过 | diy-clowns#152 | 丢弃至多四张手牌，然后抽取等量的牌。 |
| diy_clowns | diy_clowns_juggling | 杂耍 | action ×1 | cards/diy_clowns #17 | 通过 | diy-clowns#273 | 每个玩家查看他牌库顶的三张牌，丢弃其中一张行动或展示它们证明没有行动，然后以相同的顺序返回它们。 |
| diy_clowns | diy_clowns_pie_in_the_face | 馅饼砸脸 | action ×2 | cards/diy_clowns #18 | 通过 | diy-clowns#274 | 一个你的仆从获得+2力量直到回合结束。如果这张牌是从弃牌堆打出的，改为这个仆从获得+4力量代替。 |
| diy_clowns | base_diy_clowns_clown_academy | 小丑学院 | 18 / 3-2-2 | base/diy_clowns_bases #0 | 通过 | diy-clowns#910 | 每回合你第一次打出仆从到这里后，你可以从你的弃牌堆随机放置一张标准行动到你的手上。 |
| diy_clowns | base_diy_clowns_circus_tent | 马戏篷 | 21 / 4-2-1 | base/diy_clowns_bases #1 | 通过 | diy-clowns#873 | 你打出一个仆从到这里后，展示你牌库顶的牌。如果它是行动牌你可以丢弃它，否则返回它。 |
| sumo_wrestlers | sumo_wrestlers_technique_prize | 技术奖 | action ×1 | cards/international_incident #0 | 通过 | international-incident#64 | 在你的一个随从上放置 3 个 +1 力量指示物。 |
| sumo_wrestlers | sumo_wrestlers_performance_prize | 表演奖 | action ×1 | cards/international_incident #2 | 通过 | international-incident#260、mounties-legality#46 | 抽 3 张牌。 |
| sumo_wrestlers | sumo_wrestlers_head_butt | 头槌 | action ×1 | cards/international_incident #3 | 通过 | international-incident#2181 | 选择一个你有随从的基地。摧毁另一位玩家打在该基地或打在该基地随从上的一个行动。 |
| sumo_wrestlers | sumo_wrestlers_bulking_stew | 炖肉 | action ×1 | cards/international_incident #4 | 通过 | international-incident#2205、sumo-on-play#81 | 弃任意数量的牌。每弃 1 张牌，在你的一个随从上放置 1 个 +1 力量指示物。 |
| sumo_wrestlers | sumo_wrestlers_body_slam | 身体猛击 | action ×1 | cards/international_incident #5 | 通过 | international-incident#208 | 选择另一位玩家和一个你有随从的基地。将其在那里的所有随从移动到另一个基地。 |
| sumo_wrestlers | sumo_wrestlers_chikara_mizu | 力量满溢 | action ×2 | cards/international_incident #6 | 通过 | international-incident#84、musketeers-resolution#321 | 你的一个随从直到回合结束 +2 力量，或弃 1 张牌改为 +4 力量。 |
| sumo_wrestlers | sumo_wrestlers_grasp_the_belt | 抓住腰带 | action ×2 | cards/international_incident #8 | 通过 | international-incident#85、musketeers-resolution#322 | 选择一个你有随从的基地。将那里的一个随从移动到另一个基地。 |
| sumo_wrestlers | sumo_wrestlers_fighting_spirit_prize | 斗志奖 | action ×1 | cards/international_incident #9 | 通过 | international-incident#3350、musketeers-resolution#416 | 抽 2 张牌，并在你的随从上总共放置 2 个 +1 力量指示物。 |
| sumo_wrestlers | sumo_wrestlers_yokozuna | 横纲 | minion ×1 | cards/international_incident #1 | 通过 | international-incident#65 | 持续：你的随从不能被其他玩家的卡牌移动。天赋：抽 1 张牌，或将另一位玩家在这里的一个随从移动到另一个基地。 |
| sumo_wrestlers | sumo_wrestlers_third_tier | 关胁 | minion ×3 | cards/international_incident #7 | 通过 | international-incident#200、sumo-on-play#32 | 你可以将另一位玩家在这里力量 3 或以下的一个随从移动到另一个基地，以抽 1 张牌。 |
| sumo_wrestlers | sumo_wrestlers_top_tier | 大关 | minion ×2 | cards/international_incident #10 | 通过 | international-incident#404、musketeers-resolution#326 | 持续：在你从手牌弃掉一张或多张牌后，在此随从上放置 1 个 +1 力量指示物。 |
| sumo_wrestlers | sumo_wrestlers_rookie_sumo | 相扑新人 | minion ×4 | cards/international_incident #11 | 通过 | international-incident#91、musketeers-resolution#212 | 你可以弃 1 张牌，在你的一个随从上放置 2 个 +1 力量指示物。 |
| sumo_wrestlers | base_heya_training_stable | 训练馆 | 23 / 4-2-1 | base/international_incident_bases #12 | 通过 | international-incident#199 | 在你的回合开始时，你可以弃 1 张牌，在你这里的一个随从上放置 1 个 +1 力量指示物。 |
| sumo_wrestlers | base_the_dohyo | 土俵 | 17 / 3-2-1 | base/international_incident_bases #15 | 通过 | international-incident#90、musketeers-resolution#324 | 你的回合中，第一次你在这里打出随从后，你可以将另一位玩家在这里的一个随从移动到另一个基地。 |
| musketeers | musketeers_on_a_roll | 连连获胜 | action ×1 | cards/international_incident #12 | 通过 | international-incident#662 | 将至多 2 张直接影响同一个随从的行动作为额外行动打出。 |
| musketeers | musketeers_make_way | 让路 | action ×1 | cards/international_incident #13 | 通过 | international-incident#881 | 将你的一个随从移动到另一个基地。你可以额外打出一个行动。 |
| musketeers | musketeers_en_garde | 预备姿势 | action ×2 | cards/international_incident #14 | 通过 | international-incident#66、musketeers-resolution#77 | 选择一个随从，其直到回合结束 +1 力量。抽 1 张牌。你可以额外打出一个行动。 |
| musketeers | musketeers_biding_time | 等待时机 | action ×1 | cards/international_incident #15 | 通过 | international-incident#704、muchoslam-vs-monsters#18 | 选择一个随从，其直到回合结束 +2 力量。你可以额外打出一个直接影响此随从的行动。 |
| musketeers | musketeers_to_battle | 投入战斗！ | action ×1 | cards/international_incident #16 | 通过 | international-incident#752、musketeers-resolution#347 | 额外打出一个随从。你可以额外打出一个直接影响它的行动。 |
| musketeers | musketeers_one_for_all | 一为全 | action ×2 | cards/international_incident #19 | 通过 | ancient-incas-action-counter#218、international-incident#1464 | 选择一个基地。你在那里的每个随从直到回合结束 +1 力量。你可以额外打出一个行动。 |
| musketeers | musketeers_last_stand | 最后一搏 | action ×1 | cards/international_incident #21 | 通过 | international-incident#67 | 特殊：在一个基地计分前，你在那里的一个随从直到回合结束 +2 力量。抽 1 张牌。 |
| musketeers | musketeers_all_for_one | 全为一 | action ×1 | cards/international_incident #23 | 通过 | international-incident#754、musketeers-resolution#34 | 打在一个随从上。你可以额外打出一个行动。持续：在你打出另一个直接影响此随从的行动后，此随从直到回合结束 +1 力量，并在回合结束时摧毁此卡。 |
| musketeers | musketeers_token_of_affection | 情谊信物 | action ×1 | cards/international_incident #24 | 通过 | international-incident#1595 | 从你的牌库和/或弃牌堆中搜寻一个直接影响随从的行动并置入手牌。你可以将其作为额外行动打出。 |
| musketeers | musketeers_porthos | 波尔托斯 | minion ×1 | cards/international_incident #17 | 通过 | international-incident#1458、musketeers-resolution#463 | 持续：此随从不受其他玩家行动影响。 |
| musketeers | musketeers_athos | 阿多斯 | minion ×1 | cards/international_incident #18 | 通过 | international-incident#1060 | 持续：在你打出一个直接影响这里一个或多个你的其他随从的行动后，那些随从直到回合结束各 +1 力量。 |
| musketeers | musketeers_young_musketeer | 年轻的火枪手 | minion ×5 | cards/international_incident #20 | 通过 | international-incident#92、luchadors-legality#54 | 持续：每回合第一次你打出一个直接影响此随从的行动后，此随从直到回合结束 +1 力量。 |
| musketeers | musketeers_dartagnan | 达达尼昂 | minion ×1 | cards/international_incident #22 | 通过 | international-incident#202、musketeers-resolution#91 | 持续：在你打出一个直接影响此随从的行动后，抽 1 张牌。 |
| musketeers | musketeers_aramis | 阿拉密斯 | minion ×1 | cards/international_incident #25 | 通过 | international-incident#1156 | 持续：你的回合中一次，在你打出一个直接影响此随从的行动后，你可以额外打出一个直接影响此随从的行动。 |
| musketeers | base_bastion_saint_gervais | 圣热尔韦巴斯克堡垒 | 25 / 5-4-3 | base/international_incident_bases #13 | 通过 | international-incident#656 | 每回合一次，在你打出一个直接影响你在这里一个随从的行动后，你可以额外打出一个行动。 |
| musketeers | base_the_golden_lily | 黄金百合花 | 18 / 3-2-2 | base/international_incident_bases #8 | 通过 | international-incident#759、musketeers-resolution#350 | 在你的回合结束时，如果你在这里有随从，抽 1 张牌。 |
| mounties | mounties_eh | 嗯？ | action ×1 | cards/international_incident #26 | 通过 | international-incident#68、mounties-legality#34 | 特殊：在你每回合打出第一个行动后，你可以将此卡作为额外行动打出。你的一个随从直到回合结束 +1 力量，且你可以将此卡放回手牌而不是弃牌堆。 |
| mounties | mounties_bring_em_in | 带进来 | action ×1 | cards/international_incident #27 | 通过 | anansi-tales#608、international-incident#3752 | 打在一个随从上。持续：在此随从移动到另一个基地后，在其上放置 1 个 +1 力量指示物。 |
| mounties | mounties_when_calls_the_badge | 呼叫警徽 | action ×1 | cards/international_incident #31 | 通过 | international-incident#4057 | 在你一个基地上的每个随从上各放置 1 个 +1 力量指示物。特殊：你可以在一个基地计分前打出此牌。 |
| mounties | mounties_always_get_our_man | 总是抓住我们的人 | action ×1 | cards/international_incident #33 | 通过 | international-incident#2375 | 将你的一个随从移动到一个有另一位玩家力量更低随从的基地，并在回合结束时摧毁那个随从。 |
| mounties | mounties_battle_moose | 战斗麋鹿 | action ×1 | cards/international_incident #34 | 通过 | international-incident#472 | 打在你的一个随从上。持续：你在这里的随从不能被其他玩家的卡牌摧毁。 |
| mounties | mounties_power_poutine | 力量肉汁薯条 | action ×2 | cards/international_incident #35 | 通过 | international-incident#2321 | 选择一个基地。你在那里至多两个随从直到回合结束各 +2 力量。 |
| mounties | mounties_move_aboot | 挪过去 | action ×2 | cards/international_incident #36 | 通过 | international-incident#3841 | 选择一个有另一位玩家随从的基地。将你在另一个基地的一个随从移动到那里，并使其直到回合结束 +2 力量。 |
| mounties | mounties_haich_q | Haich-Q | action ×1 | cards/international_incident #37 | 通过 | half-the-battle#570、international-incident#69 | 打在一个基地上。持续：你在这里的每个随从 +1 力量。天赋：将你的一个随从移到此基地，或从此基地移走。 |
| mounties | mounties_mountie_major | 骑警少校 | minion ×1 | cards/international_incident #28 | 通过 | international-incident#541 | 持续：此随从获得 +1 力量，数值等于这里由拥有最多这里随从的另一位玩家控制的随从数量。 |
| mounties | mounties_northern_mover | 北方搬运者 | minion ×2 | cards/international_incident #29 | 通过 | international-incident#2364 | 天赋：选择你的另一个随从。将其移动到另一个基地，或使其直到回合结束 +1 力量。 |
| mounties | mounties_war_canuck | 战争骑警 | minion ×3 | cards/international_incident #30 | 通过 | international-incident#474 | 天赋：如果这里有另一位玩家的随从，此随从直到你的下个回合开始 +2 力量。 |
| mounties | mounties_dudlee | Dudlee | minion ×4 | cards/international_incident #32 | 通过 | international-incident#471、mounties-legality#20 | 天赋：将此随从移动到一个有另一位玩家随从的基地，使此随从直到回合结束 +1 力量。 |
| mounties | base_strategic_syrup_reserve | 战略储备所 | 23 / 4-2-1 | base/international_incident_bases #9 | 通过 | international-incident#538 | 在你在这里打出一个随从后，你可以将另一位玩家在一个你有随从的基地上的一个随从移动到这里。 |
| mounties | base_great_white_north_eh | 伟大的白色北方，嗯？ | 21 / 2-3-1 | base/international_incident_bases #10 | 通过 | international-incident#470 | 在此基地计分前，每位玩家可以将其在这里的一个随从移动到另一个基地，并使其直到回合结束 +1 力量。 |
| luchadors | luchadors_quick_set_up | 快速 Set-Up | action ×1 | cards/international_incident #38 | 通过 | international-incident#576、luchadors-legality#21 | 打在另一位玩家的一个随从上。你可以额外打出一个行动。 |
| luchadors | luchadors_smart_set_up | 聪明 Set-Up | action ×1 | cards/international_incident #39 | 通过 | international-incident#1767、luchadors-legality#60 | 打在另一位玩家的一个随从上。持续：每回合第一次有随从打到这里后，抽 1 张牌。 |
| luchadors | luchadors_reversal | 逆转 | action ×1 | cards/international_incident #41 | 通过 | international-incident#2610、luchadors-legality#110 | 特殊：在一个你没有领先的基地计分前，获得那里一个带有铺垫行动的随从控制权直到回合结束。摧毁该随从上任意数量你的行动。 |
| luchadors | luchadors_pin | 压制 | action ×2 | cards/international_incident #42 | 通过 | international-incident#577、luchadors-legality#25 | 打在一个带有你的行动的随从上。持续：此随从的能力被取消，且其力量不计入其控制者在这里的总力量。 |
| luchadors | luchadors_powerful_set_up | 强力 Set-Up | action ×1 | cards/international_incident #44 | 通过 | international-incident#560 | 打在另一位玩家的一个随从上。持续：你在这里的每个随从 +1 力量。 |
| luchadors | luchadors_tag_team | 团队标记 | action ×1 | cards/international_incident #45 | 通过 | international-incident#596、luchadors-legality#55 | 在一个你有随从的基地额外打出一个随从。 |
| luchadors | luchadors_out_for_the_count | 点名出局 | action ×1 | cards/international_incident #47 | 通过 | international-incident#1810 | 选择一个其上有一个或多个你的行动的随从。将其中一个行动返回你的手牌。摧毁该随从。 |
| luchadors | luchadors_senor_muchoslam_vs_the_monsters | Muchoslam先生vs怪物 | action ×1 | cards/international_incident #48 | 通过 | international-incident#1962、muchoslam-vs-monsters#25 | 从你的弃牌堆中选择任意数量的行动。将其中一个可打在随从上的行动置入手牌，并将其余洗入你的牌库。 |
| luchadors | luchadors_cheap_pop | 廉价欢呼 | action ×1 | cards/international_incident #50 | 通过 | international-incident#1868 | 你的一个随从直到回合结束 +2 力量；如果那里有带铺垫行动的随从，改为 +4 力量。 |
| luchadors | luchadors_yellow_demon | 黄色恶魔 | minion ×4 | cards/international_incident #40 | 通过 | international-incident#70、luchadors-legality#90 | 你可以从你的牌库和/或弃牌堆中搜寻一个铺垫行动并置入手牌。 |
| luchadors | luchadors_senor_muchoslam | Muchoslam 先生 | minion ×1 | cards/international_incident #43 | 通过 | international-incident#71、luchadors-legality#131 | 将你弃牌堆中的一个行动置入手牌。天赋：将一个行动作为额外行动打在另一位玩家的随从上。 |
| luchadors | luchadors_capa_roja | Capa Roja | minion ×2 | cards/international_incident #46 | 通过 | international-incident#558、muchoslam-vs-monsters#14 | 特殊：在此基地计分前，你可以摧毁这里每位其他玩家控制的一个印制力量 3 或以下的随从。 |
| luchadors | luchadors_flor_loca | Flor Loca | minion ×3 | cards/international_incident #49 | 通过 | international-incident#557 | 持续：如果另一位玩家在这里的随从上有你的行动，此随从 +2 力量。 |
| luchadors | base_ringside | 擂台 | 21 / 4-2-1 | base/international_incident_bases #14 | 通过 | international-incident#1771、musketeers-resolution#29 | 在你打出一个直接影响这里另一位玩家随从的行动后，抽 1 张牌。 |
| luchadors | base_the_squared_circle | 拳击台 | 18 / 3-1-1 | base/international_incident_bases #11 | 通过 | international-incident#572 | 每回合第一次你在这里打出随从后，你可以随机将你弃牌堆中的一个行动置入手牌。 |
| anansi_tales | anansi_tales_anansi_the_spider | 蜘蛛阿南西 | minion ×1 | cards/culture_shock/atlas #0 | 通过 | anansi-tales#121 | 天赋：从你的牌库中搜索一张标准行动并作为额外行动打出。然后将其放入另一名玩家手中，而不是放到它通常会去的地方。本回合你不能再次打出任何同名行动。 |
| anansi_tales | anansi_tales_osebo_the_leopard | 奥塞波豹 | minion ×1 | cards/culture_shock/atlas #1 | 通过 | anansi-tales#633 | 持续：你将一张牌放入另一名玩家手中后，在此随从上放置一个 +1 力量指示物。 |
| anansi_tales | anansi_tales_onini_the_python | 奥尼尼巨蟒 | minion ×1 | cards/culture_shock/atlas #2 | 通过 | anansi-tales#1060 | 持续：另一名玩家从手牌或牌库打出或弃置一张不属于他们的牌后，你可以在你的一个随从上放置一个 +1 力量指示物。 |
| anansi_tales | anansi_tales_akye_the_turtle | 阿克耶海龟 | minion ×3 | cards/culture_shock/atlas #3 | 通过 | anansi-tales#100、anansi-web-resolution#13 | 你可以将你手中的一张牌放入另一名玩家手中，以抽两张牌。 |
| anansi_tales | anansi_tales_mboro_hornet | 马布罗大黄蜂 | minion ×4 | cards/culture_shock/atlas #4 | 通过 | anansi-tales#1119 | 特殊：另一名玩家从手牌或牌库打出或弃置一张不属于他们的牌后，你可以将此随从作为额外随从打出。 |
| anansi_tales | anansi_tales_the_perfect_gift | 完美的礼物 | action ×1 | cards/culture_shock/atlas #5 | 通过 | anansi-tales#123 | 从你的牌库中搜索一张标准行动并作为额外行动打出。然后将其放入另一名玩家手中，而不是放到它通常会去的地方。 |
| anansi_tales | anansi_tales_pot_of_beans | 一锅豆子 | action ×2 | cards/culture_shock/atlas #6 | 通过 | anansi-tales#92 | 在随从上合计放置两个 +1 力量指示物。将此牌放入另一名玩家手中。 |
| anansi_tales | anansi_tales_collecting_stories | 收集故事 | action ×2 | cards/culture_shock/atlas #7 | 通过 | anansi-tales#125、half-the-battle#1593 | 查看另一名玩家的手牌。你可以从其手牌中将一张你拥有的牌作为额外牌打出。 |
| anansi_tales | anansi_tales_ear_of_corn | 玉米穗 | action ×1 | cards/culture_shock/atlas #8 | 通过 | anansi-tales#126 | 将你的弃牌堆中至多三张行动洗回你的牌库，并打出一个额外行动。将此牌放入另一名玩家手中。 |
| anansi_tales | anansi_tales_pot_of_wisdom | 智慧之锅 | action ×1 | cards/culture_shock/atlas #9 | 通过 | anansi-tales#127 | 每有一名其他玩家便抽一张牌，然后将你手中的一张牌放入每名其他玩家手中。打出一个额外行动。 |
| anansi_tales | anansi_tales_trading_stories | 交易故事 | action ×1 | cards/culture_shock/atlas #10 | 通过 | anansi-tales#128 | 你可以将你手中的至多三张牌放入其他玩家手中。每放入一张，抽一张牌。 |
| anansi_tales | anansi_tales_let_it_be_full_and_eat | 让它吃饱 | action ×1 | cards/culture_shock/atlas #11 | 通过 | anansi-tales#129、anansi-web-first-action#37 | 抽两张牌。将此牌放入另一名玩家手中。 |
| anansi_tales | anansi_tales_feather_gifts | 羽毛礼物 | action ×1 | cards/culture_shock/atlas #12 | 通过 | anansi-tales#93 | 移动你的一个随从到另一个基地。将此牌放入另一名玩家手中。 |
| anansi_tales | base_anansis_web | 阿南西之网 | 17 / 3-2-1 | base/polynesian_voyagers/atlas #8 | 通过 | anansi-tales#81、anansi-web-first-action#20 | 若你在这里有随从，每回合第一次你打出标准行动后，你可以将其放入另一名玩家手中而不是弃牌堆，以抽两张牌。 |
| anansi_tales | base_storytellers_hut | 故事讲述者小屋 | 24 / 4-2-1 | base/polynesian_voyagers/atlas #7 | 通过 | anansi-tales#82 | 在你的回合，你可以打出一个额外行动，以在此牌上放置一个指示物。此基地的断点因每个这类指示物降低 2。 |
| grimms_fairy_tales | grimms_fairy_tales_hansel | 汉瑟 | minion ×1 | cards/culture_shock/atlas #21 | 通过 | grimms-fairy-tales#93 | 持续：如果格雷特在这里，此随从获得 +2 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_gretel | 格雷特 | minion ×1 | cards/culture_shock/atlas #22 | 通过 | grimms-fairy-tales#94 | 持续：如果汉瑟在这里，此随从获得 +2 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_the_other_snow_white | 另一个白雪公主 | minion ×1 | cards/culture_shock/atlas #23 | 通过 | grimms-fairy-tales#97 | 持续：如果红玫瑰在这里，此随从获得 +2 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_rose_red | 红玫瑰 | minion ×1 | cards/culture_shock/atlas #24 | 通过 | grimms-fairy-tales#98 | 持续：如果另一个白雪公主在这里，此随从获得 +2 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_red_riding_hood | 小红帽 | minion ×1 | cards/culture_shock/atlas #25 | 通过 | grimms-fairy-tales#101 | 持续：如果大灰狼不在场上，你在这里的每个随从获得 +1 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_big_bad_wolf | 大灰狼 | minion ×1 | cards/culture_shock/atlas #26 | 通过 | grimms-fairy-tales#63 | 如果小红帽不在场上，你可以摧毁这里一个力量 4 或更低的随从。持续：此随从被摧毁后，从你的弃牌堆将另一个随从作为额外随从打到这里。 |
| grimms_fairy_tales | grimms_fairy_tales_prince_charming | 白马王子 | minion ×1 | cards/culture_shock/atlas #27 | 通过 | grimms-fairy-tales#65 | 天赋：如果迷人的公主在这里，打出一个额外行动。 |
| grimms_fairy_tales | grimms_fairy_tales_charming_princess | 迷人的公主 | minion ×1 | cards/culture_shock/atlas #28 | 通过 | grimms-fairy-tales#66 | 天赋：如果白马王子在这里，在这里打出一个额外随从。 |
| grimms_fairy_tales | grimms_fairy_tales_the_frog_prince | 青蛙王子 | minion ×1 | cards/culture_shock/atlas #29 | 通过 | grimms-fairy-tales#81 | 持续：你在这里打出另一个随从后，你可以将此随从洗入你的牌库，从你的弃牌堆将一个随从作为额外随从打到这里。 |
| grimms_fairy_tales | grimms_fairy_tales_rumpelstiltskin | 侏儒怪 | minion ×1 | cards/culture_shock/atlas #30 | 通过 | grimms-fairy-tales#64 | 搜索你的牌库寻找一张牌并将其放在你的牌库顶。 |
| grimms_fairy_tales | grimms_fairy_tales_fairy_godmothers_blessing | 仙女教母的祝福 | action ×1 | cards/culture_shock/atlas #13 | 通过 | grimms-fairy-tales#58 | 搜索你的牌库寻找一个随从并将其放在你的牌库顶。 |
| grimms_fairy_tales | grimms_fairy_tales_the_woodsmans_axe | 樵夫的斧子 | action ×1 | cards/culture_shock/atlas #14 | 通过 | grimms-fairy-tales#509 | 摧毁一个打在基地上的行动以打出一个额外行动；或者摧毁随从大灰狼，从你的牌库中搜索一个随从并作为额外随从打在同一基地上。 |
| grimms_fairy_tales | grimms_fairy_tales_another_story | 另一个故事 | action ×1 | cards/culture_shock/atlas #15 | 通过 | grimms-fairy-tales#59 | 将你弃牌堆中的至多三张牌洗回你的牌库。 |
| grimms_fairy_tales | grimms_fairy_tales_breadcrumbs | 面包屑 | action ×1 | cards/culture_shock/atlas #16 | 通过 | grimms-fairy-tales#60 | 将你的至多两个随从从一个基地移动到另一个基地。 |
| grimms_fairy_tales | grimms_fairy_tales_mouse_bird_and_sausage | 老鼠、鸟和香肠 | action ×1 | cards/culture_shock/atlas #17 | 通过 | grimms-fairy-tales#61 | 选择一个基地至多两个相同派系的随从，他们各自直到回合结束获得 +2 力量。 |
| grimms_fairy_tales | grimms_fairy_tales_teamwork | 团队合作 | action ×2 | cards/culture_shock/atlas #18 | 通过 | grimms-fairy-tales#954 | 选择一个场上的随从。搜索你的手牌、牌库和/或弃牌堆，寻找一个名称出现在所选随从能力文字中的随从。将其置入你的手牌或作为额外随从打出。 |
| grimms_fairy_tales | grimms_fairy_tales_grimms_blessing | 格林兄弟的祝福 | action ×2 | cards/culture_shock/atlas #19 | 通过 | grimms-fairy-tales#528 | 打在一个基地上。持续：若你在这里有两个或更多随从，视此牌也具有你拥有的每个随从的名称。使用此能力不算使用任何随从的能力。 |
| grimms_fairy_tales | grimms_fairy_tales_basket_of_goodies | 一篮子好东西 | action ×1 | cards/culture_shock/atlas #20 | 通过 | grimms-fairy-tales#62 | 搜索你的牌库寻找一张行动并将其放在你的牌库顶。 |
| grimms_fairy_tales | base_gingerbread_house | 姜饼屋 | 21 / 4-2-1 | base/polynesian_voyagers/atlas #2 | 通过 | ancient-incas#496、grimms-fairy-tales#51 | 此基地计分前，每名玩家可以选择其在这里两个相同力量的随从，令它们直到回合结束各获得 +2 力量。 |
| grimms_fairy_tales | base_woodland_cottage | 林中小屋 | 19 / 3-1-1 | base/polynesian_voyagers/atlas #3 | 通过 | grimms-fairy-tales#52 | 每回合一次，你在这里打出随从后，可以搜索你的牌库寻找一个力量 3 或更低的随从并将其加入手牌。 |
| russian_fairy_tales | russian_fairy_tales_the_birch_woman | 白桦木女神 | minion ×1 | cards/culture_shock/atlas #31 | 通过 | grimms-fairy-tales#1062、russian-fairy-tales#809 | 持续：此随从从场上进入弃牌堆后，你可以搜索你的手牌、牌库和/或弃牌堆寻找白桦木，并将其加入手牌或作为额外随从打出。 |
| russian_fairy_tales | russian_fairy_tales_finist_the_falcon | 芬尼斯特猎鹰 | minion ×1 | cards/culture_shock/atlas #32 | 通过 | russian-fairy-tales#75 | 特殊：基地计分前，你可以将此随从移动到那里，或者将此随从从那里返回你的手牌并作为额外随从打到另一个基地。 |
| russian_fairy_tales | russian_fairy_tales_baba_yaga | 芭芭雅嘎 | minion ×1 | cards/culture_shock/atlas #33 | 通过 | russian-fairy-tales#85 | 天赋：将这里另一个随从放到其拥有者的牌库底，让其将其牌库顶的一张随从作为额外随从打到这里，然后洗其牌库。 |
| russian_fairy_tales | russian_fairy_tales_the_birch | 白桦木 | minion ×1 | cards/culture_shock/atlas #41 | 通过 | grimms-fairy-tales#1116、russian-fairy-tales#803 | 持续：在你的回合开始时，你可以摧毁此随从，搜索你的手牌、牌库和/或弃牌堆寻找白桦木女神，并将其加入手牌或作为额外随从打到这里。 |
| russian_fairy_tales | russian_fairy_tales_tsar_eagle | 沙皇之鹰 | minion ×2 | cards/culture_shock/atlas #42 | 通过 | russian-fairy-tales#90 | 抽一张牌；或者将另一名玩家弃牌堆中的一个随从放到其牌库顶。 |
| russian_fairy_tales | russian_fairy_tales_the_gray_wolf | 灰色之狼 | minion ×1 | cards/culture_shock/atlas #43 | 通过 | russian-fairy-tales#91 | 天赋：将此随从放到其拥有者的牌库顶，以在这里打出一个额外随从并在其上放置一个 +1 力量指示物。 |
| russian_fairy_tales | russian_fairy_tales_foolish_magician | 愚蠢的魔术师 | minion ×2 | cards/culture_shock/atlas #44 | 通过 | russian-fairy-tales#92 | 抽三张牌，然后将你手中的三张牌以任意顺序放在你的牌库顶和/或牌库底。 |
| russian_fairy_tales | russian_fairy_tales_toad | 蟾蜍 | minion ×1 | cards/culture_shock/atlas #45 | 通过 | russian-fairy-tales#93 | 你可以将此随从的控制权交给另一名玩家，以将他们在这里的另一个随从洗入其拥有者的牌库。 |
| russian_fairy_tales | russian_fairy_tales_the_frog_princess | 青蛙公主 | action ×1 | cards/culture_shock/atlas #34 | 通过 | russian-fairy-tales#86 | 打在你的一个随从上。天赋：将此随从放到其拥有者的牌库底，从你的牌库顶将一个随从作为额外随从打到这里并将此行动转移给它，然后洗你的牌库。 |
| russian_fairy_tales | russian_fairy_tales_the_water_of_life | 生命之水 | action ×2 | cards/culture_shock/atlas #35 | 通过 | russian-fairy-tales#87 | 将你弃牌堆中的一个随从放到你的牌库顶。你可以打出一个额外行动。 |
| russian_fairy_tales | russian_fairy_tales_fetch_i_know_not_what | 我不知道要拿什么 | action ×1 | cards/culture_shock/atlas #36 | 通过 | russian-fairy-tales#88 | 从你的牌库展示牌，直到展示出两张行动。你可以将其中任意数量的行动加入手牌。将其余牌洗回你的牌库。 |
| russian_fairy_tales | russian_fairy_tales_go_i_know_not_whither | 我不知道能去何处 | action ×1 | cards/culture_shock/atlas #37 | 通过 | russian-fairy-tales#89 | 选择一个基地。将那里每名其他玩家控制的随机一个随从洗入其拥有者的牌库。 |
| russian_fairy_tales | russian_fairy_tales_go_see_my_sister | 去看看我妹妹 | action ×1 | cards/culture_shock/atlas #38 | 通过 | russian-fairy-tales#606 | 打在一个基地上。持续：你将你的一个随从打出或移动到这里后，你可以抽一张牌。 |
| russian_fairy_tales | russian_fairy_tales_bewitched | 着魔 | action ×1 | cards/culture_shock/atlas #39 | 通过 | russian-fairy-tales#856 | 打在一个随从上。持续：此随从获得 +2 力量。当此随从离场时，将此行动转移给另一个随从。 |
| russian_fairy_tales | russian_fairy_tales_transformation | 变化 | action ×2 | cards/culture_shock/atlas #40 | 通过 | russian-fairy-tales#84 | 将一个随从放到其拥有者的牌库底，让其从其牌库顶将一个随从作为额外随从打到那里，然后洗其牌库。 |
| russian_fairy_tales | russian_fairy_tales_mass_transformation | 弥撒变化 | action ×1 | cards/culture_shock/atlas #46 | 通过 | russian-fairy-tales#94 | 每名玩家将其手牌放到其牌库底，然后抽同等数量的牌。 |
| russian_fairy_tales | base_transformation_spring | 变形之泉 | 19 / 4-2-1 | base/polynesian_voyagers/atlas #0 | 通过 | russian-fairy-tales#78 | 在你的回合中一次，你在这里打出随从后，可以将其放到其拥有者的牌库底，以从你的牌库顶将一个随从作为额外随从打到这里。 |
| russian_fairy_tales | base_giant_turnip | 巨型芜菁 | 30 / 5-3-3 | base/polynesian_voyagers/atlas #1 | 通过 | russian-fairy-tales#77 | 此基地上每有一个随从，其断点降低 1。 |
| ancient_incas | ancient_incas_llama | 美洲驼 | minion ×4 | cards/culture_shock/atlas #51 | 通过 | ancient-incas-action-counter#15、ancient-incas#59 | 你可以将你打在另一个基地上的一个行动返回手牌，并将其作为额外行动打在这里。 |
| ancient_incas | ancient_incas_incan_engineer | 印加工程师 | minion ×3 | cards/culture_shock/atlas #52 | 通过 | ancient-incas#60 | 从你的牌库顶展示牌，直到展示出一张可以打在基地上的行动。将其加入手牌。将其余牌洗回你的牌库。 |
| ancient_incas | ancient_incas_child_of_the_sun | 太阳之子 | minion ×2 | cards/culture_shock/atlas #53 | 通过 | ancient-incas-action-counter#182、ancient-incas#426 | 持续：每回合你第一次在此基地上打出行动后，你可以打出一个额外行动。 |
| ancient_incas | ancient_incas_sapa_inca | 萨帕·印加 | minion ×1 | cards/culture_shock/atlas #58 | 通过 | ancient-incas#61 | 搜索你的牌库和/或弃牌堆，寻找一张可以打在基地上的行动并加入手牌。持续：你在基地上打出行动后，在你那里的一个随从上放置一个 +1 力量指示物。 |
| ancient_incas | ancient_incas_ashlar_masonry | 方石砌体 | action ×1 | cards/culture_shock/atlas #47 | 通过 | ancient-incas#67、international-incident#1734 | 特殊：你可以在一个基地计分后打出此牌。你可以将该基地上你的一个行动返回手牌，并将其余行动洗入你的牌库，而不是放入弃牌堆。 |
| ancient_incas | ancient_incas_golden_condor | 金色秃鹰 | action ×1 | cards/culture_shock/atlas #48 | 通过 | ancient-incas#66 | 将基地上任意数量你的行动返回手牌。你必须将它们逐一作为额外行动打出。 |
| ancient_incas | ancient_incas_royal_highway | 皇家公路 | action ×1 | cards/culture_shock/atlas #49 | 通过 | ancient-incas#68 | 打在一个基地上。你可以将你的一个随从移到这里或从这里移走。持续：你在另一个基地上打出行动后，可以将你的一个随从从这里移到那里，或从那里移到这里。 |
| ancient_incas | ancient_incas_quipu_strings | 结绳文字 | action ×1 | cards/culture_shock/atlas #50 | 通过 | ancient-incas-action-counter#22、ancient-incas#58 | 选择你弃牌堆中一张可以打在基地上的行动，并将其作为额外行动打出。 |
| ancient_incas | ancient_incas_armory | 军械库 | action ×2 | cards/culture_shock/atlas #54 | 通过 | ancient-incas-action-counter#181、ancient-incas#491 | 打在一个基地上。持续：你在这里每有一个其他行动，就在这里获得 +2 力量。 |
| ancient_incas | ancient_incas_fortress_walls | 防护墙 | action ×2 | cards/culture_shock/atlas #55 | 通过 | ancient-incas#62 | 打在一个基地上。在你这里的一个随从上放置一个 +1 力量指示物。持续：你在此基地上打出另一个行动后，可以在你这里的一个随从上放置一个 +1 力量指示物。 |
| ancient_incas | ancient_incas_temple_of_the_sun | 太阳神庙 | action ×1 | cards/culture_shock/atlas #56 | 通过 | ancient-incas-action-counter#16、ancient-incas#63 | 打在一个基地上。抽一张牌。持续：你在此基地上打出另一个行动后，抽一张牌。 |
| ancient_incas | ancient_incas_signs_in_the_stars | 星星上的征兆 | action ×1 | cards/culture_shock/atlas #57 | 通过 | ancient-incas#64 | 打在一个基地上。持续：将基地牌库顶牌翻面朝上。只要基地牌库顶牌面朝上，此基地也具有其能力。每名玩家回合开始时，其可以将基地牌库顶牌翻面朝下直到回合结束。天赋：将基地牌库顶牌放到基地牌库底。 |
| ancient_incas | base_machu_picchu | 马丘比丘 | 20 / 4-2-1 | base/polynesian_voyagers/atlas #4 | 通过 | ancient-incas-action-counter#20、ancient-incas#52 | 你在此基地上打出行动后，抽一张牌。 |
| ancient_incas | base_cuzcu | 库斯科 | 30 / 5-3-2 | base/polynesian_voyagers/atlas #10 | 通过 | ancient-incas#51 | 此基地上每有一个行动，其断点降低 3。 |
| adolescent_epic_geckos | geckos_hokusai | 北斋 | minion ×1 | cards/half_the_battle_geckos #0 | 通过 | half-the-battle#95、nightmare-before-christmas-ghostly-presents#34 | 你可以在你的一个随从上放置 1 枚 +1 战力标记。天赋：如果你本回合已打出至少两张战术，每个基地各选择一个随从，在其上放置 1 枚 +1 战力标记。 |
| adolescent_epic_geckos | geckos_kandinsky | 康定斯基 | minion ×1 | cards/half_the_battle_geckos #1 | 通过 | half-the-battle#603 | 此随从直到回合结束 +1 战力。天赋：如果你本回合已打出至少两张战术，使此随从直到回合结束 +2 战力，或将你的另一个随从移动到这里。 |
| adolescent_epic_geckos | geckos_monet | 莫奈 | minion ×1 | cards/half_the_battle_geckos #2 | 通过 | half-the-battle#147 | 抓 1 张牌。持续：任何你可以打出战术的时候，你可以改为抓 1 张牌，并像你打出了一张战术一样触发所有能力。 |
| adolescent_epic_geckos | geckos_van_gogh | 梵高 | minion ×1 | cards/half_the_battle_geckos #3 | 通过 | geckos-van-gogh-resolution#19、half-the-battle#1429 | 你可以将你弃牌堆中的一张标准战术洗入牌库。持续：你打出标准战术后，可以将其存放在此牌下。你的回合开始时或你赢得此基地后，将此牌下所有牌洗入你的牌库。 |
| adolescent_epic_geckos | geckos_june | 爱普莉尔·奥尼尔 | minion ×4 | cards/half_the_battle_geckos #4 | 通过 | half-the-battle#94、nightmare-before-christmas-ghostly-presents#33 | 如果你有一张印刷战力为 4 的随从在场，你可以将它与你手牌或牌库中一张不同名称的随从交换；否则，你可以抓你牌库顶一张牌。 |
| adolescent_epic_geckos | geckos_breaking_news | 爆炸新闻 | action ×1 | cards/half_the_battle_geckos #8 | 通过 | geckos-van-gogh-resolution#30、half-the-battle#1798 | 查看你牌库顶 4 张牌。抓其中 1 张，并将其余牌以任意顺序放回。如果这是你本回合打出的第一张战术，额外打出一张战术。 |
| adolescent_epic_geckos | geckos_flip_kick | 回旋踢 | action ×1 | cards/half_the_battle_geckos #9 | 通过 | half-the-battle#1306 | 抓 1 张牌。如果这是你本回合打出的第一张战术，额外打出一张战术；否则，再多抓 2 张牌。 |
| adolescent_epic_geckos | geckos_gecko_blimp | 壁虎飞艇 | action ×1 | cards/half_the_battle_geckos #10 | 通过 | half-the-battle#1917 | 如果这是你本回合打出的第一张战术，移动你的一个随从并额外打出一张战术；否则，移动任意一个随从。 |
| adolescent_epic_geckos | geckos_gecko_power | 壁虎力量 | action ×1 | cards/half_the_battle_geckos #11 | 通过 | half-the-battle#1713 | 打在一个随从上。天赋：如果你本回合已打出至少两张其他战术，移动此随从，或在其上放置 1 枚 +1 战力标记，或使其直到回合结束 +2 战力。 |
| adolescent_epic_geckos | geckos_gecko_rap | 壁虎说唱 | action ×1 | cards/half_the_battle_geckos #12 | 通过 | half-the-battle#856 | 将你的一个在场随从与你手牌、牌库或弃牌堆中一张不同名称且战力等于或低于它的随从交换。如果这是你本回合打出的第一张战术，额外打出一张战术；否则，在新随从上放置 1 枚 +1 战力标记。 |
| adolescent_epic_geckos | geckos_lasagna_party | 千层饼派对 | action ×2 | cards/half_the_battle_geckos #13 | 通过 | half-the-battle#1621 | 额外打出一个战力 2 或以下的随从。如果这是你本回合打出的第一张战术，额外打出一张战术；否则，在该基地的一个随从上放置 2 枚 +1 战力标记。 |
| adolescent_epic_geckos | geckos_now_you_know_bullying | 现在你知道：校园暴力 | action ×1 | cards/half_the_battle_geckos #15 | 通过 | half-the-battle#91 | 移动你的一个随从。特殊：一个你没有获胜的基地计分后，你可以打出此牌，改为将你在那里一个随从返回手牌。 |
| adolescent_epic_geckos | geckos_masters_teachings | 大师的教学 | action ×2 | cards/half_the_battle_geckos #16 | 通过 | half-the-battle#1559 | 在你的一个随从上放置 2 枚 +1 战力标记。如果这是你本回合打出的第一张战术，额外打出一张战术；否则，你可以使该随从直到回合结束 +2 战力。 |
| adolescent_epic_geckos | geckos_kc_smith | 凯西·琼斯 | fusion ×2 | cards/half_the_battle_geckos #18 | 通过 | anansi-tales#577、half-the-battle#2020 | 随从：额外打出一张战术。／战术：额外打出一个随从。 |
| adolescent_epic_geckos | base_sewer_hideout | 下水道隐蔽处 | 21 / 4-2-1 | base/half_the_battle_bases #0 | 通过 | half-the-battle#1461 | 你一回合中的第二张战术打出后，你可以在这里一个随从上放置 1 枚 +1 战力标记。 |
| adolescent_epic_geckos | base_technoball | 科技球 | 22 / 4-2-1 | base/half_the_battle_bases #1 | 通过 | half-the-battle#2056 | 每回合你第一次在这里打出随从后，你可以额外打出一张战术。 |
| gi_gerald | gi_gerald_viscount | 子爵 | minion ×1 | cards/half_the_battle_gerald #0 | 通过 | half-the-battle#2575 | 持续：每回合一次，在你打出一张融合卡并使用其战术能力后，你可以使此随从直到回合结束 +2 战力，或在其上放置 1 枚 +1 战力标记。 |
| gi_gerald | gi_gerald_go_gerald | 出发，杰拉尔德！ | action ×1 | cards/half_the_battle_gerald #1 | 通过 | half-the-battle#2585 | 选择一个基地。使你本回合在那里打出的每个随从直到回合结束 +2 战力。 |
| gi_gerald | gi_gerald_now_you_know_home_safety | 现在你知道：家庭安全 | action ×1 | cards/half_the_battle_gerald #2 | 通过 | half-the-battle#1038 | 额外打出一个战力 2 或以下的随从。如果它是融合卡，你还可以使用它的战术能力。特殊：你可以在基地计分前打出此牌，改为复制那里你的一个融合卡的战术能力。 |
| gi_gerald | gi_gerald_mowat | 卡车式火炮 | fusion ×1 | cards/half_the_battle_gerald #3 | 通过 | half-the-battle#188、konoha-scoring#50 | 随从：你可以使另一个随从直到回合结束 +1 战力。／战术：使一个随从直到回合结束 +3 战力。 |
| gi_gerald | gi_gerald_obstruction | 路霸 | fusion ×1 | cards/half_the_battle_gerald #4 | 通过 | half-the-battle#57 | 随从：你在这里的每个随从直到回合结束 +1 战力。／战术：将一个战力 3 或以下的随从置于其拥有者牌库底。 |
| gi_gerald | gi_gerald_sawbones | 外科医生 | fusion ×1 | cards/half_the_battle_gerald #5 | 通过 | half-the-battle#2222 | 随从：将你弃牌堆中的一张战术洗入你的牌库。／战术：将你弃牌堆中的一个随从洗入你的牌库。 |
| gi_gerald | gi_gerald_ski_lift | 滑雪缆车 | fusion ×1 | cards/half_the_battle_gerald #6 | 通过 | half-the-battle#2223 | 随从：你可以将你的一个随从从另一个基地移动到这里。／战术：移动一个随从。 |
| gi_gerald | gi_gerald_can_do | 偏激者 | fusion ×2 | cards/half_the_battle_gerald #7 | 通过 | half-the-battle#2224 | 随从：你可以在这里额外打出一个战力 2 或以下的随从，或额外打出一张战术。／战术：你可以额外打出一个战力 2 或以下的随从，并额外打出一张战术。 |
| gi_gerald | gi_gerald_mabel_lean | 封面女郎 | fusion ×2 | cards/half_the_battle_gerald #9 | 通过 | half-the-battle#2225 | 随从：如果这是你在这里唯一的随从，你可以在其上放置 1 枚 +1 战力标记。／战术：额外打出一个战力 2 或以下的随从。 |
| gi_gerald | gi_gerald_shellback | 老水手 | fusion ×2 | cards/half_the_battle_gerald #11 | 通过 | grimms-fairy-tales#1089、half-the-battle#187 | 随从：你可以将你的一个非“老水手”融合卡返回手牌。／战术：复制你场上另一个融合卡的战术能力。 |
| gi_gerald | gi_gerald_dice_ninja | 骰子忍者 | fusion ×3 | cards/half_the_battle_gerald #13 | 通过 | half-the-battle#989 | 随从：抓 1 张牌。／战术：抓 2 张牌。 |
| gi_gerald | gi_gerald_rosie | 罗西 | fusion ×4 | cards/half_the_battle_gerald #16 | 通过 | half-the-battle#190 | 随从：你可以在这里另一个随从上放置 1 枚 +1 战力标记。／战术：在你的随从上合计放置 2 枚 +1 战力标记。 |
| gi_gerald | base_gi_geralds_base | 杰拉尔德基地 | 22 / 5-3-2 | base/half_the_battle_bases #2 | 通过 | half-the-battle#2580 | 每回合一次，在你在这里打出随从后，你可以抓 1 张牌，并将你手牌中的 1 张牌置于牌库底。 |
| gi_gerald | base_uss_banner | 美国海军旗帜号 | 20 / 4-2-1 | base/half_the_battle_bases #3 | 通过 | half-the-battle#2581 | 在你的回合，你可以在这里额外打出一个战力 2 或以下的随从。如果回合结束时你控制它，将其置于你的牌库顶。 |
| rulers_of_the_cosmos | rulers_cosmos_gal_woman | 希瑞 | minion ×1 | cards/half_the_battle_cosmos #0 | 通过 | half-the-battle#1076 | 天赋：从任意玩家弃牌堆中额外打出一张打在随从上的战术。回合结束时，或当它离场时，将其置于拥有者牌库底。 |
| rulers_of_the_cosmos | rulers_cosmos_guy_man | 希曼 | minion ×1 | cards/half_the_battle_cosmos #1 | 通过 | half-the-battle#602 | 天赋：复制你的另一个随从的天赋。 |
| rulers_of_the_cosmos | rulers_cosmos_andko | 奥克 | minion ×2 | cards/half_the_battle_cosmos #2 | 通过 | half-the-battle#225 | 天赋：在一个没有战术附着的随从上额外打出一张战术。 |
| rulers_of_the_cosmos | rulers_cosmos_man_with_arms | 邓肯武士 | minion ×2 | cards/half_the_battle_cosmos #4 | 通过 | half-the-battle#2692 | 天赋：如果此随从上有战术，它直到你下回合开始 +2 战力。持续：每回合一次，当此随从将要使用由战术给予的天赋时，它可以改为额外使用它的另一个天赋一次。 |
| rulers_of_the_cosmos | rulers_cosmos_frogga | 蛙人 | minion ×2 | cards/half_the_battle_cosmos #6 | 通过 | half-the-battle#693 | 从你的牌库顶抓一张打在随从上的战术。持续：当此随从离场时，你可以将它身上的一张战术洗入你的牌库。 |
| rulers_of_the_cosmos | rulers_cosmos_young_noble | 年轻的贵族 | minion ×2 | cards/half_the_battle_cosmos #8 | 通过 | half-the-battle#936 | 天赋：如果此随从上有一张“剑”牌，将此随从与你手牌、牌库或弃牌堆中一个战力 5 或以上的随从交换。 |
| rulers_of_the_cosmos | rulers_cosmos_armor_of_battle | 战斗盔甲 | action ×1 | cards/half_the_battle_cosmos #10 | 通过 | half-the-battle#2697 | 打在一个随从上。持续：此随从获得能力：“天赋：此基地每有一个你控制且附着有战术的随从，将此基地的摧毁点提高 2，直到你下回合开始。” |
| rulers_of_the_cosmos | rulers_cosmos_dolts_halfwits_fools_morons | 傻瓜们！ | action ×1 | cards/half_the_battle_cosmos #11 | 通过 | half-the-battle#697 | 将你的随从上的任意数量战术转移到你的其他随从上。每个被转入战术的你的随从各放置 1 枚 +1 战力标记。 |
| rulers_of_the_cosmos | rulers_cosmos_fearless_friend | 无畏的伙伴 | action ×2 | cards/half_the_battle_cosmos #12 | 通过 | half-the-battle#2698 | 打在你的一个随从上。持续：此随从获得能力：“天赋：移动此随从。” |
| rulers_of_the_cosmos | rulers_cosmos_magic_weapon | 魔法武器 | action ×1 | cards/half_the_battle_cosmos #14 | 通过 | half-the-battle#228 | 打在一个随从上。持续：此随从获得能力：“天赋：此基地每有一位玩家有随从在这里，此随从直到你下回合开始 +1 战力；或如果此随从上只有一张战术，抓 1 张牌。” |
| rulers_of_the_cosmos | rulers_cosmos_myaaah | 玛雅! | action ×1 | cards/half_the_battle_cosmos #15 | 通过 | half-the-battle#2739 | 将你的一个随从上或你弃牌堆中的一张打在随从上的战术返回其拥有者手牌。将其作为额外战术打出。 |
| rulers_of_the_cosmos | rulers_cosmos_mystic_transference | 神秘转移 | action ×1 | cards/half_the_battle_cosmos #16 | 通过 | half-the-battle#456 | 打在你的一个随从上。持续：在每位其他玩家回合开始时，选择你场上一张给予天赋的战术。此随从可以立即复制该天赋。天赋：在此随从和你的另一个随从之间转移你的一个战术。 |
| rulers_of_the_cosmos | rulers_cosmos_now_you_know_toxic_waste | 现在你知道：有毒废弃物 | action ×1 | cards/half_the_battle_cosmos #17 | 通过 | half-the-battle#379 | 从你的牌库中抓一张打在随从上的战术。特殊：你可以在基地计分前打出此牌，改为将你的一个随从上的战术转移到另一个随从上；然后你可以使用被转入战术的那个随从上的一个天赋。 |
| rulers_of_the_cosmos | rulers_cosmos_powerful_sword | 魔法之剑 | action ×1 | cards/half_the_battle_cosmos #18 | 通过 | half-the-battle#271 | 打在你的一个随从上。持续：此随从获得能力：“天赋：此随从直到你下回合开始不受其他玩家卡牌影响。” 天赋：将此随从上的另一张战术转移到你的另一个随从上。 |
| rulers_of_the_cosmos | rulers_cosmos_sword_thats_powerful | 力量之剑 | action ×1 | cards/half_the_battle_cosmos #19 | 通过 | half-the-battle#2700 | 打在你的一个随从上。持续：此随从获得能力：“天赋：在此随从上放置 1 枚 +1 战力标记。” 如果此随从的印刷战力为 5 或以上，它 +2 战力。 |
| rulers_of_the_cosmos | base_power_castle | 力量城堡 | 20 / 4-2-1 | base/half_the_battle_bases #4 | 通过 | half-the-battle#2690 | 每回合一次，在有战术打在或转移到这里一个随从上后，你可以在该随从上放置 1 枚 +1 战力标记。 |
| rulers_of_the_cosmos | base_slime_pool | 粘液池 | 20 / 3-2-1 | base/half_the_battle_bases #5 | 通过 | half-the-battle#1247 | 你可以不打出你的常规战术，改为从你的牌库顶将一张打在随从上的战术打到这里的一个随从上。 |
| pearl_and_the_images | pearl_images_pearl | 珍珠 | minion ×1 | cards/half_the_battle_pearl_images #0 | 通过 | half-the-battle#1178 | 天赋：从你的牌库顶抓一个战力 2 或以下的随从，或使这里的一个随从直到回合结束 +1 战力。 |
| pearl_and_the_images | pearl_images_crystal | 水晶 | minion ×2 | cards/half_the_battle_pearl_images #1 | 通过 | half-the-battle#2915 | 天赋：在另一位玩家的一个随从上放置 1 枚 +1 战力标记，以在同一基地你的一个随从上放置 1 枚 +1 战力标记。 |
| pearl_and_the_images | pearl_images_ruby | 红宝石 | minion ×3 | cards/half_the_battle_pearl_images #3 | 通过 | half-the-battle#2900 | 你可以使这里所有玩家的随从直到回合结束 +1 战力。 |
| pearl_and_the_images | pearl_images_topaz | 黄玉 | minion ×4 | cards/half_the_battle_pearl_images #6 | 通过 | half-the-battle#643 | 持续：每回合一次，在另一位玩家一个随从的战力增加后，你可以在此随从上放置 1 枚 +1 战力标记；或如果你在那里有随从，你可以将此随从移动到那里。 |
| pearl_and_the_images | pearl_images_alls_right_with_the_world | 世界一切安好 | action ×1 | cards/half_the_battle_pearl_images #10 | 通过 | half-the-battle#3039 | 打在一个基地上。天赋：使这里所有玩家的随从直到回合结束 +1 战力；或每位玩家各选择其一个在这里的随从，使其直到回合结束 +2 战力。 |
| pearl_and_the_images | pearl_images_dressing_room | 化妆间 | action ×1 | cards/half_the_battle_pearl_images #11 | 通过 | half-the-battle#3027 | 每位玩家可以抓 1 张牌。每有一位玩家如此做，你抓 1 张牌，包括你自己。 |
| pearl_and_the_images | pearl_images_jam_all_night_long | 玩乐一整夜 | action ×2 | cards/half_the_battle_pearl_images #12 | 通过 | half-the-battle#1179 | 打在一个基地上。天赋：选择一位玩家，使其在这里额外打出一个战力 2 或以下的随从，或展示一手没有此类随从的手牌。然后，如果你选择的是另一位玩家且其打出了随从，你可以抓 1 张牌或在这里一个随从上放置 1 枚 +1 战力标记。 |
| pearl_and_the_images | pearl_images_love_unites_us | 爱联结我们 | action ×1 | cards/half_the_battle_pearl_images #14 | 通过 | half-the-battle#2949 | 所有玩家将其弃牌堆中所有战力 2 或以下的随从洗入其牌库。 |
| pearl_and_the_images | pearl_images_now_you_know_bike_safety | 现在你知道：自行车安全 | action ×1 | cards/half_the_battle_pearl_images #15 | 通过 | half-the-battle#3079 | 选择基地上你的一个随从。将该随从和那里另一位玩家的一个随从移动到另一个基地。特殊：你可以在基地计分前打出此牌；将所选择的随从移动到正在计分的基地。 |
| pearl_and_the_images | pearl_images_shes_got_the_power | 她得到的力量 | action ×2 | cards/half_the_battle_pearl_images #16 | 通过 | half-the-battle#2922 | 打在一个随从上。持续：每回合一次，在这里另一位玩家一个随从的战力增加后，你可以使此随从直到回合结束 +3 战力。 |
| pearl_and_the_images | pearl_images_truly_outstanding | 杰出表彰 | action ×1 | cards/half_the_battle_pearl_images #18 | 通过 | half-the-battle#3115 | 在任意数量的其他玩家随从上各放置 1 枚 +1 战力标记。每放置一枚，你可以在你的一个随从上放置 1 枚 +1 战力标记。 |
| pearl_and_the_images | pearl_images_were_up_youre_down | 我们上，你们下 | action ×1 | cards/half_the_battle_pearl_images #19 | 通过 | half-the-battle#652 | 选择一个基地。直到你下回合开始，其他玩家在那里的随从只将其印刷战力计入其控制者在那里的总战力。特殊：你可以在一个你拥有最多随从的基地计分前打出此牌。你必须选择该基地。 |
| pearl_and_the_images | base_concert_venue | 音乐会场地 | 20 / 3-1-1 | base/half_the_battle_bases #6 | 通过 | half-the-battle#2913 | 每回合你第一次在这里打出随从后，你可以在其上放置 1 枚 +1 战力标记。 |
| pearl_and_the_images | base_recording_studio | 录音室 | 23 / 4-2-1 | base/half_the_battle_bases #7 | 通过 | half-the-battle#2925 | 每回合开始时，这里所有玩家的随从直到回合结束 +1 战力。 |

## 定向运行记录

同一文件重复运行只保留最后一次。文件相对 src/games/smashup/__tests__/。

| 文件 | 通过 |
|---|---:|
| anansi-gift-recipient.test.ts | 2 |
| ancient-incas-ashlar-masonry.test.ts | 1 |
| cultureShockFourFactionsIntegration.test.ts | 6 |
| destroy-batch-frame.test.ts | 3 |
| diyKillersClownsIntake.test.ts | 6 |
| internationalIncidentResourceContract.test.ts | 6 |
| triggerCanTriggerAlignment.test.ts | 14 |
| abilities/anansi-tales.test.ts | 35 |
| abilities/anansi-web-first-action.test.ts | 7 |
| abilities/anansi-web-resolution.test.ts | 2 |
| abilities/ancient-incas-action-counter.test.ts | 12 |
| abilities/ancient-incas.test.ts | 19 |
| abilities/diy-clowns.test.ts | 32 |
| abilities/diy-killers-chacha.test.ts | 8 |
| abilities/diy-killers-good-boy.test.ts | 2 |
| abilities/diy-killers-laundry.test.ts | 3 |
| abilities/diy-killers-oh-no.test.ts | 1 |
| abilities/diy-killers-origin-story.test.ts | 3 |
| abilities/diy-killers-puzzle-box.test.ts | 26 |
| abilities/diy-killers.test.ts | 74 |
| abilities/geckos-van-gogh-resolution.test.ts | 20 |
| abilities/grimms-fairy-tales.test.ts | 77 |
| abilities/half-the-battle.test.ts | 57 |
| abilities/international-incident.test.ts | 62 |
| abilities/luchadors-legality.test.ts | 12 |
| abilities/mounties-legality.test.ts | 9 |
| abilities/muchoslam-extra-action.test.ts | 2 |
| abilities/muchoslam-vs-monsters.test.ts | 2 |
| abilities/musketeers-resolution.test.ts | 22 |
| abilities/nightmare-before-christmas-ghostly-presents.test.ts | 2 |
| abilities/nightmare-before-christmas-jack-o-lantern.test.ts | 7 |
| abilities/nightmare-before-christmas-supplemental-object-coverage.test.ts | 12 |
| abilities/russian-fairy-tales.test.ts | 32 |
| abilities/sumo-on-play.test.ts | 9 |
| abilities/zhongguo-new-factions.test.ts | 80 |
| konohaIntake.test.ts | 4 |
| abilities/konoha-copy-duel.test.ts | 10 |
| abilities/konoha-scoring.test.ts | 4 |
| abilities/disney-factions-abilities.test.ts | 49 |
| abilities/diy_konoha.test.ts | 13 |
| abilities/fairies.test.ts | 26 |
| abilities/konoha-power-change.test.ts | 2 |
| fusion-kc-smith.test.ts | 2 |
| playerViewBuriedMask.test.ts | 3 |
| abilities/buried-action-counter.test.ts | 9 |
