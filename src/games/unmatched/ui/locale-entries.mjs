// 发行包有英文原文的卡名、卡文和名称沿用原数据。
// 网页专用文案使用语义键，动态字段使用 {name}。
export const localeEntries = {
  fighters: {
    KingArthur: ["亚瑟王", "King Arthur"],
    Medusa: ["美杜莎", "Medusa"],
    Sinbad: ["辛巴达", "Sinbad"],
    Alice: ["爱丽丝", "Alice"],
    Bigfoot: ["大脚怪", "Bigfoot"],
    RobinHood: ["罗宾汉", "Robin Hood"],
    BruceLee: ["李小龙", "Bruce Lee"],
    Dracula: ["德古拉", "Dracula"],
    SherlockHolmes: ["夏洛克·福尔摩斯", "Sherlock Holmes"],
    DrJekyll: ["杰基尔博士", "Dr. Jekyll"],
    MrHyde: ["海德先生", "Mr. Hyde"],
    JekyllAndHyde: ["杰基尔与海德", "Jekyll And Hyde"],
    InvisibleMan: ["隐形人", "Invisible Man"],
    LittleRed: ["小红帽", "Little Red"],
    Beowulf: ["贝奥武夫", "Beowulf"],
    MuhammadAli: ["拳王阿里", "Muhammad Ali"],
    Merlin: ["梅林", "Merlin"],
    Harpy: ["鹰身女妖", "Harpy"],
    ThePorter: ["搬运工", "The Porter"],
    TheJabberwock: ["炸脖龙", "The Jabberwock"],
    TheJackalope: ["鹿角兔", "The Jackalope"],
    Outlaw: ["亡命之徒", "Outlaw"],
    Sister: ["三姐妹", "Sister"],
    DrWatson: ["华生医生", "Dr. Watson"],
    TheHuntsman: ["猎人", "The Huntsman"],
    Wiglaf: ["维格拉夫", "Wiglaf"],
    Any: ["通用", "Any"],
  },
  fighterAbilities: {
    Alice: ["当你设置爱丽丝时，选择她在开始游戏时的尺寸是<b>大</b>还是<b>小</b>。<br>当爱丽丝是<b>大</b>尺寸时，她的所有攻击值增加2点。<br>当爱丽丝是<b>小</b>尺寸时，她的所有防御值增加1点。", "At the start of the game, choose whether Alice starts<br><b>BIG</b> or <b>SMALL</b>.<br>When Alice is <b>BIG</b>, add +2 to the value of her attacks.<br>When Alice is <b>SMALL</b>, add +1 to the value of her defenses."],
    Medusa: ["在你的回合开始时，你可以对与美杜莎位于同一区域的一名对手斗士，造成1点伤害。", "At the start of your turn, you may deal 1 damage to an opposing fighter in Medusa's zone."],
    KingArthur: ["当亚瑟王攻击时，你可以<b>增益</b>此次攻击。与你的攻击卡一起正面朝下打出1张用于<b>增益</b>的卡。<br>如果你的对手取消了你攻击卡上的效果，则弃置该<b>增益</b>卡，不结算任何效果。", "When King Arthur attacks, you may <b>BOOST</b> that attack. Play the <b>BOOST</b> card face down, along with your attack card.<br>If your opponent cancels the effects on your attack card, the <b>BOOST</b> is discarded without effect."],
    Sinbad: ["当你调遣时，你的弃牌堆里每有1张<b>航行</b>卡，你就可以令你的斗士多移动1格。", "When you maneuver, you may move your fighters +1 space for each VOYAGE card in your discard pile."],
    Bigfoot: ["在你的回合结束时，如果大脚怪所在区域没有对手战士，你可以摸取1张卡。", "At the end of your turn, if there are no opposing fighters in Bigfoot's zone, you may draw 1 card."],
    RobinHood: ["在你攻击后，可以将你的攻击战士移动最多2格。", "After you attack, you may move your attacking fighter up to 2 spaces."],
    BruceLee: ["当你的回合结束时，你可以将李小龙移动1格。", "At the end of your turn, you may move Bruce Lee 1 space."],
    Dracula: ["在你的回合开始时，你可以对一名与德古拉相邻的斗士造成1点伤害。如果这样做，你摸取1张卡。", "At the start of your turn, you may deal 1 damage to a fighter adjacent to Dracula. If you do, draw a card."],
    SherlockHolmes: ["适用斗士为<b>福尔摩斯</b>或<b>华生医生</b>的卡牌，其效果不能被对手取消。\\n适用斗士为<b>通用</b>的卡牌，其效果依然可以被取消。", "Effects on <b>HOLMES</b> and <b>DR. WATSON</b> cards cannot be canceled by an opponent.\\n(Effects on <b>ANY</b> cards can be canceled.)"],
    DrJekyll: ["游戏开始时你是杰基尔博士。<br>在你的回合开始时，你可以选择在杰基尔博士与海德先生之间转换。<br><b>当你的人格为海德先生时：</b>每当你调遣之后，受到1点伤害。", "Start the game as Dr. Jekyll.<br>At the start of your turn, you may transform into Dr. Jekyll or Mr. Hyde.<br>While Mr. Hyde: After your maneuver, take 1 damage."],
    MrHyde: ["游戏开始时你是杰基尔博士。<br>在你的回合开始时，你可以选择在杰基尔博士与海德先生之间转换。<br><b>当你的人格为海德先生时：</b>每当你调遣之后，受到1点伤害。", "Start the game as Dr. Jekyll. At the start of your turn, you may transform into Dr. Jekyll or Mr. Hyde.<br>While Mr. Hyde: After you manuever, take 1 damage."],
    InvisibleMan: ["游戏开始时，在你将隐形人模型放到战场上之后，将3个迷雾指示物各放在与其位于同一个区域内的不同格子上。<br>当隐形人位于一个带有迷雾指示物的格子上时，其所有防御值+1。<br>隐形人可以在任意两个带有迷雾指示物的格子之间移动，它们之间视作相邻。", "At the start of the game, after you place Invisible Man,<br>place 3 fog in his zone.<br>When Invisible Man is on a space with fog,<br>add +1 to the value of his defenses.<br>Invisible Man may move between two spaces with fog<br>as if they were adjacent."],
    LittleRed: ["当你打出卡牌时，只有其效果左侧的符号与篮子中的物品相符，才结算该效果。\\n在游戏开始时，将<b>小红帽的篮子</b>放入你的弃牌堆。", "The symbol on the top card in your discard pile is in<br><b>LITTLE RED'S BASKET</b>.<br>Resolve an effect on a card with a symbol if it matches<br>what's in your basket.\\n<b>LITTLE RED'S BASKET</b> starts with <sprite name=\"WildBasket\">. (<sprite name=\"WildBasket\"> counts as any one symbol.)"],
    Beowulf: ["游戏开始时，贝奥武夫拥有1点怒气值。<br>每当贝奥武夫受到一次伤害后，他获得1点怒气值。<br>贝奥武夫的怒气值上限为3。", "Beowulf starts with 1 Rage.<br>When Beowulf is dealt damage, he gains 1 Rage.<br>Beowulf has a maximum of 3 Rage."],
    MuhammadAli: ["在游戏开始时，将你的步法设为“轻盈如蝶”。当你攻击后，如果你赢得此次战斗，则改变步法。<br><b>轻盈如蝶</b>你可以从距离2格的位置攻击。<br><b>蛰刺如蜂</b>你的攻击值+2。", "Start the game with in the Float Like a Butterfly stance. After you attack, if you won the combat, change stances.<br><b>FLOAT LIKE A BUTTERFLY:</b> You can attack from 2 spaces away.<br><b>STING LIKE A BEE:</b> Add +2 to your attacks."],
  },
  boards: {
    Sarpedon: ["萨耳佩冬", "Sarpedon"],
    Marmoreal: ["大理石庭院", "Marmoreal"],
    Heorot: ["赫奥罗特", "Heorot"],
    Yukon: ["育空", "Yukon"],
    SherwoodForest: ["舍伍德森林", "Sherwood Forest"],
    BaskervilleManor: ["巴斯克维尔庄园", "Baskerville Manor"],
    Soho: ["苏活区", "Soho"],
    ThrillaInManila: ["马尼拉之战", "Thrilla In Manila"],
    TsingShanMonastery: ["青山寺", "Tsing Shan Monastery"],
    SplashPaddock: ["水花围场", "Raptor Paddock"],
    TWrecks: ["暴龙废墟", "T. Rex Paddock"],
  },
  cardTypes: {
    Attack: ["攻击", "Attack"],
    Defense: ["防御", "Defense"],
    Versatile: ["攻防", "Versatile"],
    Scheme: ["计策", "Scheme"],
  },
  prompts: {
    "PromptBuilders.PlaceFogToken.token": ["选择迷雾指示物", "Choose a fog token."],
    "PromptBuilders.GoldenDrinkingHorn": ["金色饮酒角：选择要消耗怒气发动的效果", "Spend any amount of Rage to choose a different effect for each."],
    "PromptBuilders.HotForBattle": ["战意高昂：交换贝奥武夫和维格拉夫的位置？", "Hot for the Battle: Swap Beowulf and Wiglaf?"],
    "PromptBuilders.NoContestExpecteth": ["毫无悬念：消耗3点怒气击败对方随从？", "No Contest Expecteth: Spend 3 Rage to defeat the opposing sidekick?"],
    "PromptBuilders.AncientHeirloom1": ["古老传家宝：消耗2点怒气将战力改为5？", "Spend 2 Rage to increase this card's value to 5?"],
    "PromptBuilders.EqualOfGrendel": ["与格伦德尔匹敌：消耗2点怒气，按对手牌面战力造成伤害？", "The Equal of Grendel: Spend 2 Rage to deal damage equal to the opponent's printed value?"],
    "PromptBuilders.TheWarKing": ["战争之王：选择要消耗的怒气，每点使战力加2", "Spend any amount of Rage to increase this card's value by +2 for each."],
    "PromptBuilders.NeverLeaveThePath": ["不要离开小路：选择一种篮子图标的效果", "Never Leave the Path: Choose a basket symbol effect."],
    "PromptBuilders.LargeHands": ["好大的手：取回本牌或符合条件的弃牌堆顶牌", "What Large Hands You Have: Return this card or the eligible top card of your discard pile to your hand."],
    "PromptBuilders.BringItOn": ["放马过来：选择同区域的一名敌方战士", "Bring It On: Choose an opposing fighter in Bruce Lee's zone."],
    "PromptBuilders.BringItOnPlace": ["放马过来：选择一个与李小龙相邻的空格", "Bring It On: Choose an empty space adjacent to Bruce Lee."],
    "PromptBuilders.ShortLeadHook": ["截拳道·前手短勾拳：交换双方参战者的位置？", "Jeet Kune Do: Short Lead Hook. Swap the fighters in this combat?"],
    "PromptBuilders.AliShuffle": ["阿里滑步：选择一张非计策牌洗回牌库", "Ali Shuffle: Choose a non-scheme card to shuffle into your deck."],
    "PromptBuilders.StrongerThanTheSkill": ["更胜一筹：选择一张对手手牌洗回其牌库", "Stronger Than the Skill: Choose a card from the opponent's hand to shuffle into their deck."],
    "PromptBuilders.RevealHand": ["查看对手手牌", "Look at your opponent's hand."],
    "PromptBuilders.ConfirmSuspicion": ["证实怀疑：猜测对手手牌的攻防值", "Confirm Suspicion: Guess an attack or defense value from your opponent's hand."],
    "PromptBuilders.Elementary": ["小菜一碟：预测对手攻击牌的牌面战力", "Predict your opponent's attack value:"],
    "PromptBuilders.DeduceStrategy": ["推断战略：是否将对手的战牌战力改为其强化值？", "Deduce Strategy: Change the value of your opponent's combat card to its BOOST value?"],
    "PromptBuilders.DoMyBidding": ["听我号令：从攻击者的手牌中选择一张替换攻击牌", "Do My Bidding: Choose a replacement attack card from the attacker's hand."],
    "PromptBuilders.ThirstForSustenance": ["渴求滋养：将德古拉放到对手参战战士旁的空格", "Place Dracula adjacent to the opposing fighter."],
    "PromptBuilders.DamageFighterForPreviousBoost": ["奇异事件：选择一名相邻战士，按亮出牌的强化值造成伤害", "Strange Case: Choose an adjacent fighter to take damage equal to the revealed card's BOOST value."],
    "PromptBuilders.Lurking": ["潜伏：选择放置隐形人或移动迷雾", "Lurking: Choose whether to place Invisible Man or move fog."],
    "PromptBuilders.CalmingResearch": ["静心研究：选择要抽取的牌数", "Draw how many cards?"],
    "PromptBuilders.CalmingResearch2": ["静心研究：选择这些新抽的牌中要放回牌库底的牌", "Calming Research: Choose which drawn cards to put on the bottom of your deck."],
    "PromptBuilders.CalmingResearchOrder": ["静心研究：排列要放回牌库底的牌", "Calming Research: Order the cards going to the bottom of your deck."],
    "PromptBuilders.StealFromRich": ["选择弃牌或让对手摸牌", "Choose whether to discard a card or let your opponent draw one."],
    "PromptBuilders.DamageFighter": ["选择受到伤害的战士", "Choose a fighter to take damage."],
    "PromptBuilders.Discard": ["选择要弃置的手牌", "Choose a card to discard."],
    "PromptBuilders.CodedNotes": ["按顺序选择放回牌堆顶的手牌，最后选择的牌在最上方", "Choose cards in order to put on top of your deck. The last card selected goes on top."],
    "PromptBuilders.Confound": ["选择一张手牌弃置，或跳过让对手移动迷雾", "Discard a card or skip to let your opponent move fog."],
    "PromptBuilders.ChooseOpponent": ["选择对手", "Choose an opponent."],
    "PromptBuilders.DiscardFromOpponent": ["选择要弃置的对手手牌", "Choose a card from the opponent's hand to discard."],
    "PromptBuilders.VictorChooseDiscard": ["选择要弃置的对手手牌", "Choose a card from the opponent's hand to discard."],
    "PromptBuilders.LookingGlass": ["选择两项不同效果", "Choose two different effects."],
    "PromptBuilders.ProphecyKeep": ["选择两张牌加入手牌", "Choose two cards to add to your hand."],
    "PromptBuilders.RestlessSpirits1": ["选择梅林区域内的一格", "Choose a space in Merlin's zone."],
    "PromptBuilders.RestlessSpirits2": ["选择与上一格相邻的一格", "Choose a space adjacent to the first space."],
    "PromptBuilders.BoostAttack": ["选择一张手牌为本次攻击增益", "Choose a card from your hand to BOOST this attack."],
    "PromptBuilders.ChooseFighterToMove": ["选择要移动的战士", "Choose a fighter to move."],
    "PromptBuilders.ChooseOptionalFighterToMove": ["选择要移动的战士", "Choose a fighter to move."],
    "PromptBuilders.ChooseResurrect": ["选择放置复活战士的格子", "Choose a space for the returning fighter."],
    "PromptBuilders.ReturnCard": ["选择要拿回手牌的卡", "Choose a card to return to your hand."],
    "PromptBuilders.PlaceThisFighterAnywhere": ["选择放置战士的格子", "Choose a space to place the fighter."],
    "PromptBuilders.PlaceThisFighterInZone": ["选择所在区域内的目标格", "Choose a space in the fighter's zone."],
    "PromptBuilders.Vanish": ["选择隐形人返回的空格", "Choose an empty space for Invisible Man to return to."],
    "PromptBuilders.StepLightlyToken": ["选择要移动的迷雾指示物", "Choose a fog token to move."],
    "PromptBuilders.StepLightlySpace": ["选择迷雾的目标格", "Choose a destination for the fog."],
    "PromptBuilders.ChooseFogToken": ["选择要移动的迷雾指示物", "Choose a fog token to move."],
    "PromptBuilders.OpposingChooseFogToken": ["选择要移动的迷雾指示物", "Choose a fog token to move."],
    "PromptBuilders.MoveFogToken": ["选择迷雾的目标格", "Choose a destination for the fog."],
    "PromptBuilders.OpposingMoveFogToken": ["选择迷雾的目标格", "Choose a destination for the fog."],
    "PromptBuilders.ChooseOptionalFogToken": ["选择迷雾指示物", "Choose a fog token."],
    "PromptBuilders.PlaceOptionalFogToken": ["选择迷雾的目标格", "Choose a destination for the fog."],
    "PromptBuilders.PlaceFogToken": ["选择迷雾的目标格", "Choose a destination for the fog."],
    "PromptBuilders.LurkingSpace": ["选择含迷雾的目标格", "Choose a space with fog."],
    "PromptBuilders.AdministerAid": ["选择华生的位置", "Choose a space for Dr. Watson."],
    "PromptBuilders.ProphecyOrder": ["排列放回牌堆顶的顺序", "Order the cards going on top of your deck."],
    "PromptBuilders.MoveAllFighters": ["移动所有符合条件的战士", "Move all eligible fighters."],
    "PromptBuilders.MoveFighter": ["移动战士：选择目标格", "Choose a destination for the fighter."],
    "PromptBuilders.MoveFighterAfter": ["战斗后移动：选择目标格", "After combat: choose a destination for the fighter."],
    "PromptBuilders.MoveFighterScheme": ["计策移动：选择目标格", "Scheme: choose a destination for the fighter."],
    "PromptBuilders.MoveFightersAfter": ["战斗后移动：选择要移动的战士和目标格", "After combat: choose fighters and their destinations."],
    "PromptBuilders.MoveHeroScheme": ["计策移动：选择英雄的目标格", "Scheme: choose a destination for the hero."],
    "PromptBuilders.MoveSidekicks": ["移动随从：选择目标格", "Choose destinations for the sidekicks."],
    "PromptBuilders.PlaceThisFighterAdjacentOpposing": ["选择与对方战士相邻的空格", "Choose an empty space adjacent to the opposing fighter."],
    "Alice.SetupSize": ["选择爱丽丝的大小", "Choose Alice's size."],
    "Bigfoot.LonerByNature": ["是否摸一张牌？", "Draw 1 card?"],
    "JekyllAndHyde.Become": ["选择杰基尔博士或海德先生", "Choose Dr. Jekyll or Mr. Hyde."],
    InTheMistSetup: ["放置迷雾指示物", "Place fog tokens."],
    HitAndRun: ["打了就跑：选择移动目标格", "Hit and Run: choose a destination."],
    FleetOfFoot: ["健步如飞：选择移动目标格", "Fleet of Foot: choose a destination."],
    KillerGaze: ["致命凝视：是否对同区域的一名敌方战士造成 1 点伤害？", "Killer Gaze: Deal 1 damage to an opposing fighter in Medusa's zone?"],
    "Conviction.StageBoost": ["信念：是否暂置一张手牌为亚瑟王的攻击增益？", "Conviction: Set aside a card to BOOST King Arthur's attack?"],
    choice: ["选择效果", "Choose an effect."],
    select: ["选择目标", "Choose a target."],
    move: ["选择战士和目标格", "Choose a fighter and a destination."],
    reorder: ["调整牌序", "Reorder cards."],
  },
  ui: {
    'phase.TutorialMessage': ['教程讲解', 'Tutorial Message'],
    'tutorial.complete': ['教程完成！你已学会机动、攻击、计策、防御、形态切换和 BOOST。现在可以自由行动，击败美杜莎。', 'Tutorial Complete! You have learned maneuver, attack, scheme, defense, size changes and BOOST. Take the reins and defeat Medusa.'],
    "ui.advancedInfo": ["高级信息", "Advanced Info"],
    "ui.passToPlayer": ["请将设备交给 {player}", "Pass the device to {player}"],
    "ui.tutorialGoals": ["教程目标", "Tutorial Goals"],
    "ui.tutorialGoal.maneuver": ["机动", "Maneuver"],
    "ui.tutorialGoal.attack": ["攻击", "Attack"],
    "ui.tutorialGoal.scheme": ["打出计策", "Play a Scheme"],
    "ui.tutorialGoal.defend": ["防御", "Defend"],
    "ui.tutorialGoal.boost": ["强化", "Boost"],
    "ui.combatStart": ["战斗开始", "Combat Start"],
    "ui.decreaseValue": ["减少数值", "Decrease value"],
    "ui.increaseValue": ["增加数值", "Increase value"],
    "ui.language": ["语言", "Language"],
    "ui.switchLanguage": ["切换到英文（Alt+L）", "Switch to Simplified Chinese (Alt+L)"],
    "ui.chooseFogToken": ["选择迷雾指示物", "Choose a fog token."],
    "ui.doorShort": ["门", "D"],
    "ui.doorOpenShort": ["开", "O"],
    "ui.formBig": ["变大（攻击 +2）", "Big (+2 attack)"],
    "ui.formSmall": ["变小（防御 +1）", "Small (+1 defense)"],
    "ui.stanceButterfly": ["蝴蝶架势", "Butterfly stance"],
    "ui.stanceBee": ["蜜蜂架势（攻击 +2）", "Bee stance (+2 attack)"],
    "ui.vanished": ["隐身离场", "Vanished"],
    "ui.movesBetweenFog": ["迷雾穿梭", "Can move between fog tokens"],
    "ui.basketItems": ["篮中物品：{items}", "Basket items: {items}"],
    "ui.yourTurn": ["你的回合", "Your turn"],
    "ui.loading": ["正在加载...", "Loading..."],
    "ui.preparingMatch": ["准备对局...", "Preparing match..."],
    "ui.matchLogAndDiscards": ["对局日志与弃牌堆", "Match log and discard piles"],
    "ui.eventLog": ["事件日志", "Event log"],
    "ui.matchSetup": ["对局设置", "Match setup"],
    "log.attack.boost": ["攻击增益", "Attack BOOST"],
    "log.attack.boost.stage": ["准备攻击增益", "Preparing an attack BOOST"],
    "log.become": ["切换形态", "Change form"],
    "log.cancel": ["取消卡牌效果", "Cancel card effects"],
    "log.combat.attack": ["发起攻击", "Attack"],
    "log.combat.cancel.immune": ["卡牌效果无法取消", "Card effects cannot be canceled"],
    "log.combat.damage": ["战斗伤害", "Combat damage"],
    "log.combat.defend": ["打出防御牌", "Play a defense card"],
    "log.combat.ignore": ["忽略卡牌数值", "Ignore card value"],
    "log.combat.ignore_damage": ["忽略伤害", "Ignore damage"],
    "log.combat.no_defend": ["不使用防御牌", "No defense card"],
    "log.combat.replace_attack": ["替换攻击", "Replace attack"],
    "log.combat.value.lock": ["锁定战斗值", "Lock combat value"],
    "log.combat.value.locked": ["战斗值已锁定", "Combat value is locked"],
    "log.combat.value.mod": ["改变战斗值", "Modify combat value"],
    "log.damage": ["受到伤害", "Take damage"],
    "log.defeat": ["战士被击败", "Fighter defeated"],
    "log.discard": ["弃牌", "Discard"],
    "log.door.open": ["打开门", "Open door"],
    "log.door.close": ["关闭门", "Close door"],
    "log.draw": ["摸牌", "Draw"],
    "log.exhaust": ["牌堆耗尽", "Deck exhausted"],
    "log.shuffle": ["洗牌", "Shuffle"],
    "log.deck.top": ["放回牌堆顶", "Put on top of deck"],
    "log.deck.bottom": ["放回牌堆底", "Put on bottom of deck"],
    "log.deck.shuffle": ["放入牌堆", "Shuffle into deck"],
    "log.eliminate": ["玩家出局", "Player eliminated"],
    "log.gain_action": ["获得行动", "Gain an action"],
    "log.gameover": ["对局结束", "Game over"],
    "log.resign": ["玩家投降", "Player resigned"],
    "log.maneuver.boost": ["机动增益", "Maneuver BOOST"],
    "log.move": ["移动", "Move"],
    "log.move.fog": ["移动迷雾", "Move fog"],
    "log.peek": ["查看手牌", "Look at hand"],
    "log.place": ["放置战士", "Place fighter"],
    "log.rage": ["怒气变化", "Change Rage"],
    "log.recover": ["恢复生命", "Recover health"],
    "log.resurrect": ["战士返回战场", "Return fighter to the battlefield"],
    "log.return_to_hand": ["卡牌返回手牌", "Return card to hand"],
    "log.scheme.play": ["打出计策", "Play a scheme"],
    "log.setup.superheader": ["准备对局", "Set up match"],
    "log.stance": ["切换姿态", "Change stance"],
    "log.state.toggle": ["状态变化", "Change state"],
    "log.swap": ["交换位置", "Swap positions"],
    "log.token.place": ["放置指示物", "Place token"],
    "log.turn.start": ["回合开始", "Start turn"],
    "phase.Setup": ["准备", "Setup"],
    "phase.TurnActions": ["行动", "Actions"],
    "phase.ManeuverStep": ["机动", "Maneuver"],
    "phase.EndTurn": ["回合结束", "End of turn"],
    "phase.AdvanceTurn": ["切换回合", "Advancing the turn"],
    "phase.DiscardExtras": ["弃置多余手牌", "Discard excess cards"],
    "phase.CombatPreDefenseWait": ["结算攻击前效果", "Resolving pre-defense effects"],
    "phase.CombatPreDefense": ["等待防御", "Waiting for defense"],
    "phase.SchemeResolve": ["结算计策", "Resolving scheme"],
    "phase.ForcedEndTurn": ["提前结束回合", "Ending the turn early"],
    "phase.EndOfTurnWait": ["结算回合结束效果", "Resolving end-of-turn effects"],
    "phase.CombatResolve": ["结算战斗", "Resolving combat"],
    "phase.ConfirmEndTurn": ["确认结束回合", "Confirm end of turn"],
    "phase.GameOver": ["对局结束", "Game over"],
    "phase.FreeMoveStep": ["效果移动", "Effect movement"],
    "phase.PlaceSidekick": ["布置随从", "Place a sidekick"],
    "phase.ChooseAction": ["选择行动", "Choose an action"],
    "phase.ChooseDefense": ["选择防御牌", "Choose a defense card"],
    "phase.ChoicePrompt": ["选择效果", "Choose an effect"],
    "phase.SelectEntities": ["选择目标", "Choose a target"],
    "phase.ReorderCards": ["调整牌序", "Reorder cards"],
    "phase.Combat": ["战斗", "Combat"],
    "phase.Maneuver": ["机动", "Maneuver"],
    "ui.player": ["玩家 {number}", "Player {number}"],
    "ui.playerPrefix": ["{player}：", "{player}:"],
    "ui.turnStatus": ["第 {turn} 回合 · {phase}", "Turn {turn} · {phase}"],
    "ui.inProgress": ["进行中", "In progress"],
    "ui.gameOverStatus": ["对局结束 · 胜者 {winners}", "Game over · Winner: {winners}"],
    "ui.gameOverTitle": ["对局结束！胜者：{winners}", "Game over! Winner: {winners}"],
    "ui.drawnMatch": ["对局结束：平局", "Game over: draw"],
    "ui.resolving": ["结算推进中...", "Resolving..."],
    "ui.placeSidekick": ["布置随从：点击棋盘高亮区域（{player}）", "Place a sidekick: click a highlighted area ({player})"],
    "ui.turnActions": ["{playerPrefix}你的回合（剩余 {count} 行动）", "{playerPrefix}Your turn ({count} actions left)"],
    "ui.selectedAttackTarget": ["已选【{card}】，选择攻击者或点击棋盘红圈敌人", "{card} selected. Choose an attacker or click an enemy with a red ring."],
    "ui.selectedAttackFighter": ["已选【{card}】，请选择攻击者", "{card} selected. Choose an attacker."],
    "ui.attacker": ["攻击者：{fighter}", "Attacker: {fighter}"],
    "ui.attackTarget": ["攻击 {fighter}", "Attack {fighter}"],
    "ui.chooseActionHelp": ["选择右侧【机动】或直接点击下方高亮卡牌【攻击 / 计策】", "Choose Maneuver on the right, or click a highlighted attack or scheme card below."],
    "ui.maneuverMove": ["机动移动：点棋盘金圈", "Maneuver: click a gold ring on the board."],
    "ui.maneuverMoveBoosted": ["机动移动（增益 +{boost}）：点棋盘金圈", "Maneuver (BOOST +{boost}): click a gold ring on the board."],
    "ui.effectMove": ["效果移动", "Effect movement"],
    "ui.effectMoveRange": ["效果移动（上限 {range} 格）", "Effect movement (up to {range} spaces)"],
    "ui.maneuverHelp": ["可点击下方手牌增益移动步数，或点右下角 ✓ 完成", "Click a card below to BOOST movement, or click ✓ in the lower right to finish."],
    "ui.effectMoveHelp": ["选择棋子和目标格", "Choose a fighter and a destination."],
    "ui.effectMoveConfirmHelp": ["选择棋子和目标格，或点击右下角完成", "Choose a fighter and a destination, or click the button in the lower right to finish."],
    "ui.moveFighter": ["{fighter}（{count}格可到达）", "{fighter} ({count} reachable spaces)"],
    "ui.selectCount": ["（选择 {min}..{max} 项）", " (choose {min}–{max})"],
    "ui.cardValue": ["{label}（战力 {value}）", "{label} (value {value})"],
    "ui.cardValueBoost": ["{label}（战力 {value}，增益 {boost}）", "{label} (value {value}, BOOST {boost})"],
    "ui.cardOrder": ["（第 {number} 张）", " (card {number})"],
    "ui.defenseHelp": ["防御阶段：点击下方高亮防御牌，或点击右下角不防御", "Defense: click a highlighted card below, or choose No defense in the lower right."],
    "ui.discardLimitHelp": ["弃牌至手牌上限 {limit} 张（需选 {count} 张）", "Discard down to {limit} cards (choose {count})."],
    "ui.endTurnHelp": ["行动已用尽，点击右下角六边形按钮结束回合", "You are out of actions. Click the hexagonal button in the lower right to end your turn."],
    "ui.boardNoArt": ["{board}（无底图）", "{board} (no board art)"],
    "ui.inspectHand": ["检视 {player}：", "Inspecting {player}'s hand:"],
    "ui.space": ["格 #{index}", "Space #{index}"],
    "ui.pieceSpace": ["{fighter}（格 #{index}）", "{fighter} (space #{index})"],
    "ui.sidekickCount": ["随从×{count}", "Sidekicks ×{count}"],
    "ui.bot": ["电脑玩家", "Computer player"],
    "ui.heroHealth": ["英雄生命", "Hero health"],
    "ui.moveValue": ["移动值", "Move value"],
    "ui.health": ["生命 {current}/{max}", "Health {current}/{max}"],
    "ui.rage": ["怒气 {count}", "Rage {count}"],
    "ui.actionsRemaining": ["本回合剩余行动点 {remaining}/{total}", "Actions remaining this turn: {remaining}/{total}"],
    "ui.handCount": ["手牌数", "Cards in hand"],
    "ui.hand": ["手牌", "Hand"],
    "ui.deckCount": ["牌库数 / 点击查看弃牌 ({count})", "Deck size / Click to see discards ({count})"],
    "ui.deck": ["牌库", "Deck"],
    "ui.discardPile": ["{player} 弃牌堆 ({count})", "{player}'s discard pile ({count})"],
    "ui.defeatedFighter": ["已阵亡: {fighter}", "Defeated: {fighter}"],
    "ui.attackRole": ["攻方 · {fighter}", "Attacker · {fighter}"],
    "ui.defenseRole": ["守方 · {fighter}", "Defender · {fighter}"],
    "ui.effectsCanceled": ["效果已取消", "Effects canceled"],
    "ui.valueIgnored": ["数值已忽略", "Value ignored"],
    "ui.noDefenseCard": ["无防御牌", "No defense card"],
    "ui.waitingForDefense": ["待防御...", "Waiting for defense..."],
    "ui.fogToken": ["迷雾标记", "Fog token"],
    "ui.door": ["门", "Door"],
    "ui.doorOpen": ["开", "Open"],
    "ui.cardBack": ["牌背", "Card back"],
    "ui.basketIcon": ["篮子图标", "Basket symbol"],
    "ui.basicCard": ["（基础牌）", "(Basic card)"],
    "ui.settings": ["切换战场 / 英雄 / 新对局", "Change battlefield or fighters / New match"],
    "ui.battleReport": ["战报日志与弃牌堆", "Battle log and discard piles"],
    "ui.log": ["日志", "Log"],
    "button.confirmOrEnd": ["确认 / 结束", "Confirm / End turn"],
    "button.cancelOrUndo": ["取消选牌 / 撤销", "Cancel card selection / Undo"],
    "undo.waiting": ["等待撤回批准", "Waiting for undo approval"],
    "undo.waitingBody": ["已申请撤回，等待对手确认。", "Undo requested. Waiting for your opponent."],
    "undo.review": ["对手申请撤回", "Opponent requests undo"],
    "undo.reviewBody": ["是否允许对手撤回上一步操作？", "Allow your opponent to undo the last action?"],
    "undo.approve": ["同意撤回", "Approve undo"],
    "undo.reject": ["拒绝撤回", "Reject undo"],
    "undo.cancel": ["取消申请", "Cancel request"],
    "button.undo": ["撤销", "Undo"],
    "button.cancelCard": ["取消选牌", "Cancel card selection"],
    "button.maneuver": ["机动", "Maneuver"],
    "button.finishManeuver": ["完成机动", "Finish maneuver"],
    "button.finishDoorFighter": ["完成该战士移动", "Finish moving this fighter"],
    "button.closeDoor": ["关门（免费）", "Close door (free)"],
    "button.openDoor": ["开门（1步）", "Open door (1 movement)"],
    "button.finishMove": ["完成移动", "Finish movement"],
    "button.cancel": ["取消", "Cancel"],
    "button.confirm": ["确认", "Confirm"],
    "button.confirmCount": ["确认 ({selected}/{max})", "Confirm ({selected}/{max})"],
    "button.skip": ["跳过", "Skip"],
    "button.confirmOrder": ["确认顺序", "Confirm order"],
    "button.noDefense": ["不防御", "No defense"],
    "button.confirmDiscard": ["确认弃置 ({selected}/{required})", "Discard ({selected}/{required})"],
    "button.endTurn": ["结束回合", "End turn"],
    "button.moveUp": ["上移", "Move up"],
    "button.moveDown": ["下移", "Move down"],
    "button.newMatch": ["新对局", "New match"],
    "timing.immediately": ["立即：", "Immediately:"],
    "timing.duringCombat": ["战斗中：", "During combat:"],
    "timing.afterCombat": ["战斗后：", "After combat:"],
    "timing.scheme": ["计策：", "Scheme:"],
    "log.event": ["对局事件", "Match event"],
    "log.turnPrefix": ["[第 {turn} 回合] {event}", "[Turn {turn}] {event}"],
    "log.space": ["格 {index}", "Space {index}"],
    "log.amount": ["数量 {amount}", "Amount {amount}"],
    "log.damageAmount": ["伤害 {damage}", "Damage {damage}"],
    "log.winners": ["胜者 {winners}", "Winner: {winners}"],
    "log.moveRange": ["{from} → {to}", "{from} → {to}"],
    "log.actionLogTitle": ["对局日志", "Action Log"],
    "log.sectionSetup": ["准备阶段", "Setup"],
    "log.sectionCombat": ["战斗", "COMBAT"],
    "log.sectionTurn": ["第 {turn} 回合", "Turn {turn}"],
    "log.playerTurnHeader": ["{player}的回合", "{player}'s Turn"],
    "fe.localPlay": ["本地游戏", "Local Play"],
    "fe.online": ["在线对战", "Online"],
    "fe.tutorial": ["新手教程", "Tutorial"],
    "fe.deckCodex": ["卡组图鉴", "Decks"],
    "fe.rules": ["游戏规则", "Rules"],
    "fe.settings": ["游戏设置", "Settings"],
    "fe.playerStats": ["玩家数据", "Player Stats"],
    "fe.back": ["返回", "Back"],
    "fe.confirm": ["确认", "Confirm"],
    "fe.singlePlayer": ["单人模式", "Single Player"],
    "fe.singlePlayerDesc": ["与 AI 对手进行 1v1 局部战场对决", "Play 1v1 matches against AI opponents"],
    "fe.passAndPlay": ["传玩模式", "Pass & Play"],
    "fe.passAndPlayDesc": ["两位玩家轮流在同一台设备上操作对战", "Two local players sharing the same device"],
    "fe.challenges": ["挑战模式", "Challenges"],
    "fe.challengesDesc": ["体验预设主题规则与精选英雄对抗", "Featured themed hero matchups and scenarios"],
    "fe.selectHero": ["选择英雄", "Select Hero"],
    "fe.humanPlayer": ["玩家操控", "Human"],
    "fe.aiPlayer": ["电脑 AI", "AI"],
    "fe.mechanics": ["战场机制：", "Mechanics:"],
    "fe.mechanicsPassages": ["密道", "Secret Passages"],
    "fe.mechanicsDoors": ["门扇", "Doors"],
    "fe.mechanicsNone": ["无特殊地形", "None"],
    "fe.viewDeck": ["查看卡组", "View Deck"],
    "fe.deckTitle": ["卡组", "Deck"],
    "fe.audioTab": ["音效", "Audio"],
    "fe.generalTab": ["通用", "General"],
    "fe.mainMenu": ["返回主菜单", "Main Menu"],
    "fe.winsBanner": ["{player} 获胜！", "{player} Wins!"],
    "fe.remainingHealth": ["剩余生命", "Remaining Health"],
    "fe.offlineNotice": ["当前为本地单机版，可使用本地对局、传玩与教程对局", "Offline build active — enjoy Local Play, Pass & Play, or Challenges"],
    "fe.heroHealthLabel": ["生命值", "Health"],
    "fe.heroMoveLabel": ["移动力", "Move"],
    "fe.heroAttackTypeLabel": ["攻击类型", "Attack"],
    "fe.melee": ["近战", "Melee"],
    "fe.ranged": ["远程", "Ranged"],
    "fe.sidekickLabel": ["随从：{name}", "Sidekick: {name}"],
    "fe.abilityLabel": ["英雄技能", "Special Ability"],
    "fe.cardsTotal": ["共 {count} 张卡牌", "{count} Cards"],
    "error.visualPlayback": ["原版动作播放失败", "Failed to play the source animation."],
    "error.missingDefeatTime": ["缺少原版击败片段时间", "Missing source timing for the defeat animation."],
    "error.missingCombatWinner": ["战斗动画缺少原始胜者结果", "Missing winner for the combat animation."],
    "error.missingHitTime": ["{fighter} 缺少原版命中时刻", "Missing source hit timing for {fighter}."],
    "error.loadBoardArt": ["棋盘格位资源读取失败 ({status})", "Failed to load board space assets ({status})."],
    "error.loadHitTimes": ["原版命中时刻读取失败 ({status})", "Failed to load source hit timing ({status})."],
    "error.loadSidekickTimes": ["原版随从命中时刻读取失败 ({status})", "Failed to load source sidekick hit timing ({status})."],
    "error.loadDefeatTimes": ["原版击败时刻读取失败 ({status})", "Failed to load source defeat timing ({status})."],
    "error.loadStinger": ["原版回合提示读取失败 ({status})", "Failed to load source turn prompts ({status})."],
    "error.init": ["初始化失败: {message}", "Initialization failed: {message}"],
    "error.loadUrl": ["加载失败 {url}: {status}", "Failed to load {url}: {status}"],
    "error.gameDataRequired": ["必须提供 gameData", "gameData is required."],
    "error.unknownBoard": ["未知棋盘: {board}", "Unknown board: {board}"],
    "error.minPlayers": ["至少需要 2 名玩家", "At least 2 players are required."],
    "error.unknownDeck": ["未知卡组: {deck}", "Unknown deck: {deck}"],
    "error.unknownHero": ["未知英雄定义: {hero}", "Unknown hero definition: {hero}"],
    "error.unknownSidekick": ["未知随从定义: {fighter}", "Unknown sidekick definition: {fighter}"],
    "error.missingCard": ["卡组 {deck} 缺少卡牌定义: {card}", "Deck {deck} is missing the card definition for {card}."],
    "error.missingDiscardTarget": ["弃牌目标不存在: {target}", "Discard target does not exist: {target}"],
    "error.unknownForm": ["未知变身形态: {form}", "Unknown fighter form: {form}"],
    "error.invalidOption": ["非法选项 ID: {id}", "Invalid option ID: {id}"],
    "error.invalidOrder": ["非法的牌序排列", "Invalid card order."],
    "error.noPendingChoice": ["当前没有等待的玩家选择", "No player choice is pending."],
    "error.wrongPlayer": ["非法操作玩家: 期望 {expected} 实际 {actual}", "Wrong player: expected {expected}, got {actual}."],
    "error.choiceNotAccepted": ["当前提示不接受该选择", "This prompt does not accept that choice."],
    "error.mustMove": ["必须完成指定移动，不能跳过", "Complete the required move before continuing."],
    "error.cannotSkip": ["不能跳过当前选择", "This choice cannot be skipped."],
    "error.invalidSelection": ["选择数量或目标无效", "Invalid selection count or target."],
    "error.invalidSidekickPlacement": ["非法的随从初始部署位置", "Invalid starting space for the sidekick."],
    "error.invalidAttackCard": ["非法的攻击牌选择", "Invalid attack card."],
    "error.invalidAttackTarget": ["非法的攻击目标选择", "Invalid attack target."],
    "error.invalidAttacker": ["非法的攻击者选择", "Invalid attacker."],
    "error.invalidSchemeCard": ["非法的策略牌选择", "Invalid scheme card."],
    "error.invalidSchemeFighter": ["非法的策略牌施放战士", "This fighter cannot play that scheme."],
    "error.unknownAction": ["未知行动类型: {kind}", "Unknown action: {kind}"],
    "error.invalidBoostCard": ["非法的 Boost 卡牌选择", "Invalid BOOST card."],
    "error.invalidManeuverFighter": ["非法的机动战士选择", "Invalid fighter for this maneuver."],
    "error.invalidManeuverSpace": ["非法的机动终点格子", "Invalid maneuver destination."],
    "error.unknownManeuver": ["未知机动指令: {kind}", "Unknown maneuver command: {kind}"],
    "error.invalidMoveFighter": ["非法的移动战士选择", "Invalid fighter for this move."],
    "error.invalidMoveSpace": ["非法的移动终点格子", "Invalid movement destination."],
    "error.unknownMove": ["未知移动指令: {kind}", "Unknown movement command: {kind}"],
    "error.missingChoiceCallback": ["缺少选择回调: {id}", "Missing choice callback: {id}"],
    "error.invalidDefense": ["非法的防御牌选择", "Invalid defense card."],
    "error.discardCount": ["必须弃置 {count} 张手牌", "Discard {count} cards from your hand."],
    "error.invalidDiscard": ["弃牌不在手牌范围内", "The selected card is not in your hand."],
    "error.unhandledChoice": ["未处理的选择状态: {type}", "Unhandled choice state: {type}"],
    "error.invalidRandomMax": ["无效随机上限: {max}", "Invalid random upper bound: {max}"],
    "ui.battlefield": ["战场地图", "Battlefield"],
    "ui.selfPlayer": ["玩家 1 (己方)", "Player 1 (you)"],
    "ui.opponentPlayer": ["玩家 2 (对手)", "Player 2 (opponent)"],
    "ui.randomSeed": ["随机种子", "Random seed"],
    "ui.botToggle": ["玩家 2 由电脑控制", "Computer controls Player 2"],
    "button.close": ["关闭", "Close"],
    "button.startNewMatch": ["开始新对局", "Start new match"],
    "button.restartMatch": ["再来一局", "Play again"],
    "card.actiontiming.immediately": ["立即：{0}", "IMMEDIATELY: {0}"],
    "card.actiontiming.duringcombat": ["战斗中：{0}", "DURING COMBAT: {0}"],
    "card.actiontiming.duringcombat.blade": ["<sprite name=\"Knife\"> 战斗中：{0}", "<sprite name=\"Knife\"> DURING COMBAT: {0}"],
    "card.actiontiming.duringcombat.pelt": ["<sprite name=\"Pelt\"> 战斗中：{0}", "<sprite name=\"Pelt\"> DURING COMBAT: {0}"],
    "card.actiontiming.aftercombat": ["战斗后：{0}", "AFTER COMBAT: {0}"],
    "card.actiontiming.aftercombat.blade": ["<sprite name=\"Knife\"> 战斗后：{0}", "<sprite name=\"Knife\"> AFTER COMBAT: {0}"],
    "card.actiontiming.aftercombat.pelt": ["<sprite name=\"Pelt\"> 战斗后：{0}", "<sprite name=\"Pelt\"> AFTER COMBAT: {0}"],
  },
  choices: {
    big: ["大", "Big"],
    small: ["小", "Small"],
    jekyll: ["杰基尔博士", "Dr. Jekyll"],
    hyde: ["海德先生", "Mr. Hyde"],
    drawOne: ["摸取1张卡", "Draw 1 card"],
    skip: ["跳过", "Skip"],
    closeHandReveal: ["确认并关闭手牌展示", "Confirm and close hand reveal"],
    fogAtSpace: ["迷雾标记（格 #{index}）", "Fog token (space #{index})"],
    space: ["格 #{index}", "Space #{index}"],
    placeInvisibleManOnFog: ["将隐形人放置到含迷雾的空格", "Place Invisible Man on an empty space with fog"],
    moveFog: ["移动一个迷雾标记", "Move a fog token"],
    drawNone: ["不摸牌", "Draw no cards"],
    drawCards: ["摸 {count} 张", "Draw cards ({count})"],
    drawAmount: ["抽 {count} 张牌", "Draw cards ({count})"],
    recover: ["回复 {amount} 点生命", "Recover {amount} health"],
    placeAlice: ["将爱丽丝放到任意空格", "Place Alice on any empty space"],
    guessValue: ["猜测攻防值 {value}", "Guess an attack or defense value of {value}"],
    useBoostValue: ["改为增益值 ({value})", "Change the value to BOOST ({value})"],
    keepValue: ["保持原值", "Keep original value"],
    predictPrintedValue: ["预测印刷战力 {value}", "Predict a printed attack value of {value}"],
    pelt: ["毛皮：任意传送并获得 1 个行动", "Pelt: place your fighter in any empty space and gain 1 action"],
    blade: ["猎刃：对同区敌方造成 2 点伤害", "Blade: deal 2 damage to an opposing fighter in your zone"],
    wolfsbane: ["乌头：抽 3 张牌", "Wolfsbane: draw 3 cards"],
    rageDraw: ["耗 1 怒：抽 {count} 张牌", "Spend 1 Rage: draw cards ({count})"],
    rageMove: ["耗 1 怒：移动至多 {count} 格", "Spend 1 Rage: move up to {count} spaces"],
    rageRecover: ["耗 1 怒：回复 {amount} 生命", "Spend 1 Rage: recover {amount} health"],
    swapBeowulfWiglaf: ["交换贝奥武夫与维格拉夫的位置", "Swap Beowulf and Wiglaf"],
    noSwap: ["不交换", "Do not swap"],
    rageDefeat: ["耗 3 怒：击败 {fighter}", "Spend 3 Rage: defeat {fighter}"],
    keepRage: ["保留怒气", "Keep Rage"],
    rageSetValue: ["耗 2 怒将战力改为 {value}", "Spend 2 Rage to change the value to {value}"],
    noValueChange: ["不改变战力", "Keep the current value"],
    rageDealDamage: ["耗 2 怒：对 {fighter} 造成 {damage} 点伤害", "Spend 2 Rage: deal {damage} damage to {fighter}"],
    noRageSpent: ["不消耗怒气", "Spend no Rage"],
    rageCombatBoost: ["消耗 {amount} 怒气（+{boost} 战力）", "Spend {amount} Rage (+{boost} value)"],
    discardOne: ["弃 1 张手牌", "Discard 1 card"],
    letOpponentDraw: ["不弃牌，让对手抽 1 张", "Let the opponent draw 1 card"],
    swap: ["交换位置", "Swap positions"],
    drawThenBottom: ["摸 {count} 张并放回 {returnCount} 张到牌堆底", "Draw {count} cards and put {returnCount} on the bottom of your deck"],
    swapFighters: ["交换 {first} 与 {second}", "Swap {first} and {second}"],
    player: ["玩家 {number}", "Player {number}"],
  },
};

Object.assign(localeEntries.ui, {
  "ftt.doors.1": [
    "门会截断路径。机动行动期间，战士可以免费关闭相邻的门，或花费1点移动力将其打开。",
    "<b>Doors</b> divide paths and break up movement. At any point during a maneuver action, a fighter may close an adjacent door for free, or spend 1 movement to open one."
  ],
  "ftt.doors.2": [
    "只有机动行动期间可以开关门，其他移动效果不能开关门。",
    "Fighters can open and close doors <i>only</i> during a maneuver action, not during any other movement effect."
  ],
  "ftt.doors.3": [
    "关闭的门阻挡移动与攻击，切断相邻关系，并分隔区域。",
    "Closed doors block movement and attacks, eliminate adjacency, and break up zones."
  ],
  "ftt.doors.4": [
    "即使两格颜色相同，只要它们最短路径上有关闭的门，也视为不同区域。",
    "Two spaces which would normally be in the same zone are treated as if they're in different zones if there is a closed door on the shortest path between them."
  ],
  "ftt.exhaust": [
    "注意！牌库耗尽后，每次需要抽牌时，你的每名战士都因疲劳受到2点伤害！",
    "Be warned! Once your deck is out of cards, whenever you would draw a card, each of your fighters takes 2 damage from <b>exhaustion</b>!"
  ],
  "ftt.hand.limit": [
    "手牌上限为7张。回合结束时，若持有8张或更多牌，须弃至7张。",
    "You have a hand limit of 7 cards. At the end of your turn, if you have 8 or more cards in your hand, you must discard down to 7."
  ],
  "ftt.lastsidekick": [
    "随从即使被击败，其卡牌仍可用于增强机动。",
    "Remember, even if your sidekick is defeated, their cards can still be used to BOOST your maneuvers."
  ],
  "ftt.secretpassage": [
    "秘密通道格在移动时彼此视为相邻；此规则不适用于攻击。",
    "Secret passages are special spaces which are all considered to be adjacent to each other - but only for the purpose of movement."
  ],
  "tutorial.advanced.separator": [
    "高级教程",
    "Advanced Tutorials"
  ],
  "tutorial.label.actiontracker": [
    "行动记录",
    "Action Tracker"
  ],
  "tutorial.label.attack": [
    "攻击",
    "Attack"
  ],
  "tutorial.label.boostvalue": [
    "增强值",
    "BOOST Value"
  ],
  "tutorial.label.character": [
    "角色",
    "Character"
  ],
  "tutorial.label.maneuver": [
    "机动",
    "Maneuver"
  ],
  "tutorial.label.melee": [
    "近战",
    "Melee"
  ],
  "tutorial.label.movementvalue": [
    "移动力",
    "Movement Value"
  ],
  "tutorial.label.ranged": [
    "远程",
    "Ranged"
  ],
  "tutorial.label.scheme": [
    "计策",
    "Scheme"
  ],
  "tutorial.label.value": [
    "战力",
    "Value"
  ],
  "tutorial.label.versatile": [
    "多用途",
    "Versatile"
  ],
  "tutorial.setup2": [
    "我来到了一个多么奇怪的地方。炸脖龙！你在吗？",
    "What a strange place I've found myself in. Jabberwock! Are you there?"
  ],
  "tutorial.setup3": [
    "我一直在你身边。不过这里还有别人——看那片废墟。",
    "I am never far. Nor are we alone here - look to the ruins."
  ],
  "tutorial.setup4": [
    "瞧瞧谁来了？一个小姑娘，还有个怪东西，竟敢踏入我的领地？你们会后悔的！",
    "What do we have here? A little girl and sssome kind of creature entering my territory? You'll regret this trespassss!"
  ],
  "tutorial.setup5": [
    "这里的人可比我们那边的人阴沉多了。",
    "The people here are much less cheerful than where we're from."
  ],
  "tutorial.setup6": [
    "看来只能和他们打一场了。",
    "Fighting them seems to be our only option."
  ],
  "tutorial.trigger.lose": [
    "就差一点。我相信你很快就能击败敌人。想再练练的话，随时可以重玩教程。",
    "So close. You will be defeating your enemies in no time, I just know it. But you can always replay the tutorial if you like."
  ],
  "tutorial.trigger.maneuver": [
    "记住，战士可以穿过友军所在格，但不能穿过敌人。",
    "Keep in mind that while your fighters can move through other friendly fighters, they can't move through enemies."
  ],
  "tutorial.trigger.medusa": [
    "美杜莎的能力只能命中她所在区域的战士，所以尽量在其他区域结束回合！",
    "Medusa's hero ability can only hit fighters in her zone, so try to end your turn with us somewhere else!"
  ],
  "tutorial.trigger.regroup": [
    "你用<b>重整旗鼓</b>攻击很合适，因为它能享受到你的英雄能力加成。",
    "<b>Regroup</b> is a good card for <i>you</i> to attack with because it will benefit from your hero ability."
  ],
  "tutorial.trigger.turn7.gamepad": [
    "用右摇杆平移棋盘，用左右扳机缩放。",
    "If you want more control over the camera, use <sprite name=\"RightStick\"> to pan the map and <sprite name=\"R2\"> and <sprite name=\"L2\"> to zoom in and out."
  ],
  "tutorial.trigger.turn7.mobile": [
    "双指捏合或张开可以缩放，单指拖动可以平移棋盘。",
    "To adjust your zoom level, place two fingers on the screen and pinch them together or drag them apart. To pan the map, drag one finger."
  ],
  "tutorial.trigger.win": [
    "美杜莎的恐怖统治结束了。我就知道你能做到。",
    "Medusa's reign of terror is over. I knew you had it in you."
  ],
  "tutorial.turn1.1": [
    "每个回合，你可以执行两次<b>行动</b>。",
    "On each turn, you take two <b>actions</b>."
  ],
  "tutorial.turn1.10": [
    "别以为我会这么轻易倒下，野兽！",
    "Do not think I will fall so easily, beast!"
  ],
  "tutorial.turn1.11": [
    "战斗时，比较攻击牌和防御牌的<b>战力</b>。",
    "During combat, the <b>value</b> of the attacking card is compared to the defending card."
  ],
  "tutorial.turn1.12": [
    "若攻击战力更高，防御方受到等于两者差值的<b>战斗伤害</b>！",
    "If the attack value is greater, the defender takes <b>combat damage</b> equal to the difference!"
  ],
  "tutorial.turn1.13": [
    "［愤怒的嘶鸣］",
    "[Angry Hiss]"
  ],
  "tutorial.turn1.14": [
    "攻击方<b>绝不会</b>受到战斗伤害。",
    "The attacker <i>never</i> takes combat damage."
  ],
  "tutorial.turn1.15": [
    "一些卡牌有<b>战斗后</b>结算的效果。",
    "Some cards have effects that happen <b>after combat</b>."
  ],
  "tutorial.turn1.16": [
    "若双方效果同时触发，先结算防御方的效果……",
    "If both cards have effects which would happen at the same time, the defender goes first..."
  ],
  "tutorial.turn1.17": [
    "所以，我会在你再次咬过来之前溜走！",
    "Which means I get to slither away before your little jaws snap again!"
  ],
  "tutorial.turn1.18": [
    "蛇女已不再与我<b>相邻</b>，因此我的战斗后效果无法生效。",
    "Since the snake woman is no longer <b>adjacent</b> to me, my after combat effect does nothing."
  ],
  "tutorial.turn1.19": [
    "我们用了两次行动：一次机动、一次攻击。结束回合，看看对手如何回应。",
    "That was two actions - a maneuver and an attack. End your turn and see how our foe responds."
  ],
  "tutorial.turn1.2": [
    "其中一种行动是<b>机动</b>。",
    "One of the available actions is <b>maneuver</b>."
  ],
  "tutorial.turn1.3": [
    "机动时先抽一张牌。这是获取新牌的主要途径，也会给你更多选择。",
    "The first thing that happens when you maneuver is you draw a card. This is your main way to gain new cards, which will give you more options."
  ],
  "tutorial.turn1.4": [
    "随后，你的每名战士都可以移动，格数最多等于你的<b>移动力</b>。",
    "Next, each of your fighters can move a number of spaces up to your <b>movement value</b>."
  ],
  "tutorial.turn1.5": [
    "让我往前走，去咬她们一口！",
    "Move me forward so I can take a bite of them!"
  ],
  "tutorial.turn1.6": [
    "我紧跟着你！",
    "I'm right behind you!"
  ],
  "tutorial.turn1.7": [
    "第二种行动是<b>攻击</b>。将<b>利齿撕咬</b>拖向美杜莎。",
    "The second type of action is <b>attacking</b>. Drag <b>Jaws that Bite</b> onto Medusa."
  ],
  "tutorial.turn1.8": [
    "<b>利齿撕咬</b>是一张<b>攻击牌</b>，角色标识为炸脖龙，所以只能由我使用。",
    "<b>Jaws That Bite</b> is an <b>attack card</b>. Its <b>character</b> is Jabberwock, meaning it can only be used by me."
  ],
  "tutorial.turn1.9": [
    "被攻击的战士可以出牌<b>防御</b>，但决定前看不到你的攻击牌。",
    "The fighter who was attacked can play a card to <b>defend</b>, but they don't get to see your card until they decide."
  ],
  "tutorial.turn2.1": [
    "轮到我进攻了！你们的<b>近战</b>攻击只能打到相邻的敌人，我的<b>远程</b>攻击却能命中同<b>区域</b>的任何敌人！",
    "My chance to attack! You and your little dog might be dangerous up close with your <sprite name=\"Melee\"> <b>melee</b> attacks, but my <sprite name=\"Ranged\"> <b>ranged</b> attacks can hit anyone in my <b>zone</b>!"
  ],
  "tutorial.turn2.10": [
    "没错！滚出我的神殿！",
    "That's right! Get out of my temple!"
  ],
  "tutorial.turn2.2": [
    "颜色相同的格属于同一区域，比如这片紫色区域。",
    "Spaces are considered to be in the same zone if they share a color, like this purple zone."
  ],
  "tutorial.turn2.3": [
    "一格也可以同时属于多个区域。",
    "Spaces can even be part of more than one zone."
  ],
  "tutorial.turn2.4": [
    "既然她能防御，我也可以！炸脖龙，我该出哪张牌？",
    "If she can defend, so can I! Jabberwock, what card should I play?"
  ],
  "tutorial.turn2.4.b.gamepad": [
    "按Y查看卡牌详情。现在查看<b>佯攻</b>，然后再按Y关闭。",
    "You can press <sprite name=\"Y\"> on a card to review it in more detail. Do so now to <b>Feint</b> then press <sprite name=\"Y\"> again to dismiss it. "
  ],
  "tutorial.turn2.4.b.mobile": [
    "长按卡牌查看详情。现在试着查看<b>佯攻</b>。",
    "You can hold your finger on a card to review it in more detail. Do so now to <b>Feint</b>."
  ],
  "tutorial.turn2.5": [
    "<b>佯攻</b>是<b>多用途牌</b>，既能攻击也能防御。试试吧。",
    "<b>Feint</b> is a <b>versatile</b> card, meaning it can be played to attack <i>or</i> defend. Try it."
  ],
  "tutorial.turn2.6": [
    "你也可以双击卡牌出牌。",
    "You can also double-click a card to play it."
  ],
  "tutorial.turn2.7": [
    "有些牌有<b>立即</b>生效的战斗效果。<b>佯攻</b>会<b>取消</b>对手卡牌上的所有文字效果。",
    "Some cards can have an <b>immediate effect</b> on combat. <b>Feint</b> <b>cancels</b> all of the text on your opponent's card."
  ],
  "tutorial.turn2.8": [
    "多管闲事的小鬼！",
    "Meddlesome child!"
  ],
  "tutorial.turn2.9": [
    "哎哟！我还是受到了1点伤害！",
    "Ouch! I still took 1 damage from her attack!"
  ],
  "tutorial.turn3.1": [
    "该认真起来了。除了攻击和机动，还有第三种行动：<b>计策</b>。",
    "Time to get serious. There's one more type of action besides attack and maneuver: <b>scheme</b>."
  ],
  "tutorial.turn3.10": [
    "鹰身女妖只有1点<b>生命</b>，所以这次攻击<b>击败</b>了它！",
    "The Harpy only has 1 <b>health</b>, so your attack <b>defeats</b> it!"
  ],
  "tutorial.turn3.11": [
    "道路畅通了。利用卡牌的战斗后效果拉近距离！",
    "You've cleared a path. Use your card's after combat effect to close the distance!"
  ],
  "tutorial.turn3.12": [
    "两次行动用完了。结束回合吧。",
    "That's two actions. End your turn."
  ],
  "tutorial.turn3.2": [
    "计策牌打出时结算效果，然后弃置。打出<b>喝了我</b>。",
    "Schemes have an effect when you play them, then are discarded. Play <b>Drink Me</b>."
  ],
  "tutorial.turn3.3": [
    "哇，我变大了！",
    "Whoa, I'm big now!"
  ],
  "tutorial.turn3.4": [
    "<b>喝了我</b>有两个效果：抽两张牌，并<b>改变大小</b>。",
    "<b>Drink Me</b> has two effects: you draw two cards and you <b>change size</b>."
  ],
  "tutorial.turn3.5": [
    "改变大小是你的专属<b>英雄能力</b>。",
    "Changing size is your special <b>hero ability</b>."
  ],
  "tutorial.turn3.5.gamepad": [
    "改变大小是你的专属<b>英雄能力</b>。按LB查看英雄信息。",
    "Changing size is your special <b>hero ability</b>. To view your hero info, press <sprite name=\"LB\">."
  ],
  "tutorial.turn3.6": [
    "小时候防御牌战力加1；大时候攻击牌战力加2。",
    "While you're Small, your defense cards get +1. While you're Big, your attack cards get +2."
  ],
  "tutorial.turn3.7": [
    "你开始时是小形态，所以这次变成了大形态！",
    "Since you started Small, changing size made you Big!"
  ],
  "tutorial.turn3.8": [
    "现在我准备好战斗了！",
    "Now I'm ready to fight!"
  ],
  "tutorial.turn3.9": [
    "别想骗我浪费资源！这次我不防御。",
    "You won't trick me into wasting my resources! I won't play a defense card this time."
  ],
  "tutorial.turn4.1": [
    "闯入者，有特殊能力的可不止你！我的目光就能击倒敌人！",
    "You aren't the only one with a special ability, interloper! I can fell my enemies with a glance!"
  ],
  "tutorial.turn4.2": [
    "好痛。英雄能力与攻击不同，不能出牌防御。",
    "Ow. Unlike an attack, you can't defend against a hero ability."
  ],
  "tutorial.turn4.3": [
    "鹰身女妖！让那只脏兮兮的……怪东西，尝尝你们的爪子！",
    "Harpies! Give that mangey... whatever it is, a taste of your claws!"
  ],
  "tutorial.turn4.4": [
    "我还剩7点生命，先保存手牌吧。点击<b>跳过</b>，放弃防御。",
    "I still have 7 health, so conserve your cards for now. Press <b>pass</b> to choose not to defend."
  ],
  "tutorial.turn4.5": [
    "她的卡牌效果迫使我弃牌！",
    "Her card effect is forcing me to discard!"
  ],
  "tutorial.turn4.6": [
    "我就弃掉<b>镜中世界</b>吧。",
    "I'll get rid of <b>Looking Glass</b>."
  ],
  "tutorial.turn4.7": [
    "离我远点！去对付我的鹰身女妖吧。",
    "Now get away from me! You can deal with my Harpies instead."
  ],
  "tutorial.turn5.1": [
    "现在怎么办？她太远了，我够不着！",
    "Now what? She's too far away for me to reach!"
  ],
  "tutorial.turn5.10": [
    "可恶！至少你还得再弃一张牌。",
    "Argh! At least you have to discard again."
  ],
  "tutorial.turn5.11": [
    "弃一张牌，然后结束回合。",
    "Discard a card, then end your turn."
  ],
  "tutorial.turn5.2": [
    "别慌。机动时可以弃一张牌，以它的<b>增强值</b>临时增加移动力。",
    "Fret not. While maneuvering, you can discard any card to temporarily increase your movement value by its <b>BOOST value</b>."
  ],
  "tutorial.turn5.3": [
    "选择机动，再弃掉<b>小规模冲突</b>，将移动力<b>增强</b>1点。",
    "Maneuver, then discard <b>Skirmish</b> to <b>BOOST</b> your movement value by 1."
  ],
  "tutorial.turn5.4": [
    "这下抓到她了！",
    "Now I've got her!"
  ],
  "tutorial.turn5.5": [
    "看看手里，有没有现在适合打出的牌？",
    "Do you see any cards that would be good to play now?"
  ],
  "tutorial.turn5.6": [
    "这张在本回合移动后会更强。",
    "This one will hit extra hard since I've moved this turn."
  ],
  "tutorial.turn5.7": [
    "［尖叫］",
    "[Screeching]"
  ],
  "tutorial.turn5.8": [
    "没错！<b>战斗中</b>效果会在造成伤害前结算。",
    "That's right! <b>During combat</b> effects happen <i>before</i> damage is dealt."
  ],
  "tutorial.turn5.9": [
    "这张牌的效果将战力提高到5，足以赢得战斗！",
    "This one increases your card's value to 5 - enough to win combat!"
  ],
  "tutorial.turn6.1": [
    "够了！鹰身女妖，包围她！",
    "Enough of this! Harpies, surround her!"
  ],
  "tutorial.turn6.3": [
    "尝尝我的力量！",
    "Taste my power!"
  ],
  "tutorial.turn6.4": [
    "我对这次攻击有不好的预感。",
    "I've got a bad feeling about this attack."
  ],
  "tutorial.turn6.5": [
    "有些效果只有使用者<b>赢得</b>战斗才会生效。",
    "Some effects only happen if the fighter who used them <b>won</b> the combat."
  ],
  "tutorial.turn6.6": [
    "战斗胜负取决于战斗伤害。攻击方造成至少1点战斗伤害便获胜；否则防御方获胜。",
    "The winner of combat is determined by combat damage. The attacker wins if they deal at least 1 to the defender, and the defender wins if they take none."
  ],
  "tutorial.turn6.7": [
    "幸好我们防御了，不然可就惨了！",
    "Good thing we defended. That would have hurt!"
  ],
  "tutorial.turn6.8": [
    "接下来由你做主。将美杜莎的生命降至0，击败她，赢得对局！",
    "From here on out, you take the reins. Reduce Medusa's health to 0 to defeat her and win the battle!"
  ],
  "tutorial.turn6.9": [
    "不必击败她的<b>随从</b>就能获胜，不过先清掉随从也许更方便。",
    "You don't need to defeat her <b>sidekicks</b> to win - although you may find it useful to get rid of them."
  ],
  "phase.tutorial": [
    "教程",
    "Tutorial"
  ],
  "phase.tutorialIntro": [
    "在萨尔佩冬，跟随爱丽丝与炸脖龙学习对战，击败美杜莎。",
    "Learn to play as Alice against Medusa in Sarpedon."
  ],
  "phase.start": [
    "开始",
    "Start"
  ],
  "phase.normal": [
    "普通",
    "Normal"
  ],
  "phase.heroic": [
    "英雄",
    "Heroic"
  ],
  "phase.general": [
    "通用",
    "General"
  ],
  "phase.audio": [
    "音频",
    "Audio"
  ],
  "phase.gameplay": [
    "游戏",
    "Gameplay"
  ],
  "phase.video": [
    "画面",
    "Video"
  ],
  "phase.volume": [
    "音效音量",
    "Sound volume"
  ],
  "phase.music": [
    "音乐音量",
    "Music volume"
  ],
  "phase.speed": [
    "动画速度",
    "Animation speed"
  ],
  "phase.hints": [
    "显示提示",
    "Show hints"
  ],
  "phase.shadows": [
    "阴影",
    "Shadows"
  ],
  "phase.matches": [
    "总场次",
    "Matches"
  ],
  "phase.wins": [
    "胜场",
    "Wins"
  ],
  "phase.losses": [
    "负场",
    "Losses"
  ],
  "phase.favoriteHero": [
    "常用英雄",
    "Favorite hero"
  ],
  "phase.favoriteMap": [
    "常用棋盘",
    "Favorite battlefield"
  ],
  "phase.hero": [
    "英雄",
    "Hero"
  ],
  "phase.winrate": [
    "胜率",
    "Win rate"
  ],
  "phase.history": [
    "对局历史",
    "Match history"
  ],
  "phase.turn": [
    "回合",
    "Turn"
  ],
  "phase.maneuver": [
    "机动",
    "Maneuver"
  ],
  "phase.attack": [
    "攻击",
    "Attack"
  ],
  "phase.defense": [
    "防御",
    "Defense"
  ],
  "phase.boost": [
    "增强",
    "BOOST"
  ],
  "phase.exhaust": [
    "疲劳",
    "Exhaustion"
  ],
  "phase.doors": [
    "门",
    "Doors"
  ],
  "phase.passages": [
    "秘密通道",
    "Secret passages"
  ],
  "phase.next": [
    "继续",
    "Continue"
  ],
  "phase.complete": [
    "教程完成",
    "Tutorial Complete"
  ],
  "phase.return": [
    "返回大厅",
    "Return to lobby"
  ],
  "phase.hand": [
    "手牌",
    "Hand"
  ],
  "phase.deck": [
    "牌库",
    "Deck"
  ],
  "phase.discard": [
    "弃牌",
    "Discard"
  ],
  "phase.hiddenHand": [
    "对手手牌不可见",
    "Opponent hand is hidden"
  ],
  "phase.rule.turn": [
    "每回合执行两次行动，可重复选择机动、攻击或计策。回合结束时将手牌弃至7张。",
    "Take two actions each turn: maneuver, attack or scheme, in any combination. Discard to seven cards at end of turn."
  ],
  "phase.rule.maneuver": [
    "先抽1张牌，再让每名战士移动最多等于移动力的格数。可以穿过友军，不能穿过敌人。",
    "Draw a card, then move each fighter up to its movement value. You can move through friendly fighters, but not enemies."
  ],
  "phase.rule.attack": [
    "攻击牌或多用途牌用于攻击。近战须相邻；远程可攻击同区域战士。攻击方不会受到战斗伤害。",
    "Attack with an attack or versatile card. Melee targets must be adjacent; ranged targets may share a zone. Attackers never take combat damage."
  ],
  "phase.rule.defense": [
    "防御方可出防御牌或多用途牌，也可跳过。依次结算立即、战斗中和战斗后效果，同一时机防御方优先。攻击战力减防御战力即为伤害，最低为0。",
    "Defend with a defense or versatile card, or pass. Resolve immediate, during and after combat effects, defender first at each timing. Damage equals attack minus defense, minimum zero."
  ],
  "phase.rule.boost": [
    "机动时可弃1张牌，以其增强值增加本次移动力。增强不会执行被弃卡牌的效果。",
    "Discard a card when maneuvering to add its BOOST value to movement. Do not resolve the discarded card’s effects."
  ],
  "phase.rule.exhaust": [
    "牌库耗尽时，每次需要抽牌，你的每名战士受到2点疲劳伤害。",
    "Whenever you would draw from an empty deck, each of your fighters takes 2 exhaustion damage."
  ],
  "phase.rule.doors": [
    "仅机动行动可操作相邻的门：关门免费，开门消耗1点移动力。关闭的门阻挡移动、攻击、相邻关系及区域连通。",
    "Only during maneuver: close an adjacent door for free, or spend one movement to open it. Closed doors block movement, attacks, adjacency and zone connections."
  ],
  "phase.rule.passages": [
    "所有秘密通道格仅在移动时彼此视为相邻，不能借此进行近战攻击。",
    "Secret passage spaces are adjacent to each other for movement only, not melee attacks."
  ]
});

Object.assign(localeEntries.ui, {
  "challenge.endlessvoyage.name": [
    "无尽航程",
    "Endless Voyage"
  ],
  "challenge.endlessvoyage.flavor": [
    "港湾里寻不到宝藏。",
    "No treasure is won from a harbor."
  ],
  "challenge.endlessvoyage.normal.description": ["开局没有手牌，牌库中不含航海牌。\\n从候选格随机放置4个信标。辛巴达或搬运工抵达信标格，或回合结束时停留在其上，即可领取信标，从独立航海牌堆获得1张航海牌。","You start with no cards in hand and no VOYAGES in your deck.\\nFour Beacons start on the map. When Sinbad or the Porter reaches a Beacon, or ends your turn on one, claim it to draw a VOYAGE."],
  "challenge.endlessvoyage.heroic.description": ["开局没有手牌，牌库中不含航海牌。\\n从候选格随机放置6个信标。辛巴达或搬运工抵达信标格，或回合结束时停留在其上，即可领取信标，从独立航海牌堆获得1张航海牌。对手额外获得2只鹰身女妖。","You start with no cards in hand and no VOYAGES in your deck.\\nSix Beacons start on the map. When Sinbad or the Porter reaches a Beacon, or ends your turn on one, claim it to draw a VOYAGE. Your opponent starts with two extra Harpies."],
  "challenge.ascreechofharpies.name": [
    "鹰妖尖啸",
    "A Screech of Harpies"
  ],
  "challenge.ascreechofharpies.flavor": [
    "每一道凝视，都令诅咒更深。",
    "Each gaze sharpens the curse."
  ],
  "challenge.ascreechofharpies.normal.description": [
    "你的致命凝视每有一名鹰身女妖与目标相邻，就额外造成1点伤害。回合结束时，若美杜莎所在区域有任意随从，她受到1点伤害。",
    "Your <b>Killer Gaze</b> deals +1 additional damage for each Harpy adjacent to your target.\\nAt the end of your turn, Medusa takes 1 damage if <i>any</i> sidekicks are in her zone."
  ],
  "challenge.ascreechofharpies.heroic.description": [
    "你的致命凝视每有一名鹰身女妖与目标相邻，就额外造成1点伤害。回合结束时，美杜莎所在区域每有一名随从，她受到1点伤害。对手额外拥有一名随从。",
    "Your <b>Killer Gaze</b> deals +1 additional damage for each Harpy adjacent to your target.\\nAt the end of your turn, Medusa takes 1 damage for each sidekick in her zone.\\nYour opponent starts with an extra sidekick."
  ],
  "challenge.wonderland.name": [
    "奇境",
    "Wonderland"
  ],
  "challenge.wonderland.flavor": [
    "我究竟是谁？啊，这真是个大谜题！",
    "Who in the world am I? Ah, that’s the great puzzle!"
  ],
  "challenge.wonderland.normal.description": [
    "爱丽丝为大形态时，移动力降为1；小形态时，她造成的所有战斗伤害降为1。",
    "When Alice is <b>BIG</b>, her move value is reduced to 1.\\nWhen Alice is <b>SMALL</b>, all combat damage she deals is reduced to 1."
  ],
  "challenge.wonderland.heroic.description": [
    "爱丽丝为大形态时，你的所有战士移动力降为1；小形态时，你的所有战士造成的战斗伤害降为1。",
    "When Alice is <b>BIG</b>, the move values of your fighters are reduced to 1.\\nWhen Alice is <b>SMALL</b>, all combat damage your fighters deal is reduced to 1."
  ],
  "challenge.excaliburswrath.name": [
    "圣剑之怒",
    "Excalibur’s Wrath"
  ],
  "challenge.excaliburswrath.flavor": [
    "剑锋所至，整个王国都会回响。",
    "Strike true, and the realm itself will echo the blow."
  ],
  "challenge.excaliburswrath.normal.description": [
    "亚瑟王用信念增强的攻击造成战斗伤害后，在战斗结束时，对其相邻的其他敌人各造成等于增强值的伤害。敌方英雄生命不能低于其生命最少的随从。敌方随从初始生命增加3。",
    "When King Arthur deals combat damage with an attack <b>BOOST</b>ed with <b>Conviction</b>, at the end of combat, deal damage equal to the <b>BOOST</b> value to each <i>other</i> enemy adjacent to King Arthur.\\nThe enemy hero's health cannot drop below its lowest health sidekick's. Enemy sidekicks have 3 extra health."
  ],
  "challenge.excaliburswrath.heroic.description": [
    "亚瑟王用信念增强的攻击造成战斗伤害后，在战斗结束时，对其相邻的其他敌人各造成等于增强值的伤害。敌方英雄生命不能低于其生命最少的随从。敌方随从初始生命增加5。",
    "When King Arthur deals combat damage with an attack <b>BOOST</b>ed with <b>Conviction</b>, at the end of combat, deal damage equal to the <b>BOOST</b> value to each <i>other</i> enemy adjacent to King Arthur.\\nThe enemy hero's health cannot drop below its lowest health sidekick's. The enemy sidekick has 5 extra health."
  ],
  "challenge.brothersoffury.name": [
    "怒火兄弟",
    "Brothers of Fury"
  ],
  "challenge.brothersoffury.flavor": [
    "钢铁与鲜血将我们的命运紧紧相连。",
    "Our fates are bound in steel and blood."
  ],
  "challenge.brothersoffury.normal.description": [
    "维格拉夫造成的战斗伤害增加，增加量等于你的怒气。维格拉夫受到战斗伤害时，贝奥武夫受到等量伤害。",
    "Whenever Wiglaf deals combat damage, increase that damage by your Rage.\\nWhenever Wiglaf takes combat damage, Beowulf takes that much damage."
  ],
  "challenge.brothersoffury.heroic.description": [
    "维格拉夫造成的战斗伤害增加，增加量等于你的怒气。你的一名战士受到战斗伤害时，另一名战士也受到等量伤害。",
    "Whenever Wiglaf deals combat damage, increase that damage by your Rage.\\nWhenever one of your fighters takes combat damage, the other also takes that much damage."
  ],
  "challenge.deepintotheforest.name": [
    "深入密林",
    "Deep Into the Forest"
  ],
  "challenge.deepintotheforest.flavor": [
    "只要不迷路，这不过是一段短途。",
    "A short walk if you don't lose your way."
  ],
  "challenge.deepintotheforest.normal.description": [
    "回合结束时，统计手牌中最多的篮子符号，每有一个就弃置牌库顶一张牌。万能符号单独计为一种符号。",
    "At the end of your turn, discard the top card of your deck for each copy of the most common basket symbol in your hand. <i>Wild counts as its own symbol.</i>\\n"
  ],
  "challenge.deepintotheforest.heroic.description": [
    "回合结束时，统计手牌中最多的篮子符号，每有一个就弃置牌库顶一张牌。万能符号单独计为一种符号。回合结束时，若你的牌库为空，你输掉对局。",
    "At the end of your turn, discard the top card of your deck for each copy of the most common basket symbol in your hand. <i>Wild count as its own symbol.</i>\\nAt the end of your turn, if your deck is empty, you lose the game."
  ],
  "challenge.inhiding.name": [
    "藏身之处",
    "In Hiding"
  ],
  "challenge.inhiding.flavor": [
    "幸运的人，从来没找到过他。",
    "The lucky ones never find him."
  ],
  "challenge.inhiding.normal.description": [
    "鹿角兔在场时，大脚怪不能攻击罗宾汉。",
    "Bigfoot cannot attack Robin Hood while The Jackalope is in play."
  ],
  "challenge.inhiding.heroic.description": [
    "鹿角兔在场时，大脚怪不能攻击罗宾汉。任意亡命之徒在场时，鹿角兔不能攻击罗宾汉。",
    "Bigfoot cannot attack Robin Hood while The Jackalope is in play.\\nThe Jackalope cannot attack Robin Hood while any Outlaws are in play."
  ],
  "challenge.princeofthieves.name": [
    "盗贼王子",
    "Prince of Thieves"
  ],
  "challenge.princeofthieves.flavor": [
    "不义之财，理当另觅主人。",
    "Riches gathered unjustly deserve a new owner."
  ],
  "challenge.princeofthieves.normal.description": [
    "你的战士对生命高于自己的敌人造成战斗伤害时，其生命上限增加1。你的英雄初始生命减少3。",
    "Whenever one of your fighters deals combat damage to an opposing fighter with greater health, your fighter gains 1 maximum health. Your hero starts with 3 less health."
  ],
  "challenge.princeofthieves.heroic.description": [
    "你的战士对生命高于自己的敌人造成战斗伤害时，其生命上限增加1。你的英雄初始生命减少6。若你的所有随从均被击败，你输掉对局。",
    "Whenever one of your fighters deals combat damage to an opposing fighter with greater health, your fighter gains 1 maximum health.\\nYour hero starts with 6 less health.\\nIf all your sidekicks are defeated, you lose the game."
  ],
  "challenge.theturning.name": [
    "血裔转化",
    "The Turning"
  ],
  "challenge.theturning.flavor": [
    "我的复仇才刚刚开始！",
    "My revenge is just begun!"
  ],
  "challenge.theturning.normal.description": [
    "对手以你的三姐妹开局。敌方三姐妹被击败时，将其放回棋盘并归你控制。对手仍控制三姐妹时，你不能获胜。",
    "Your opponent starts with your Sisters. Whenever an enemy sister is defeated, return it to the map under your control.\\nYou cannot win the game while your opponent controls any Sisters."
  ],
  "challenge.theturning.heroic.description": [
    "对手以你的三姐妹开局。敌方三姐妹被击败时，将其放回棋盘并归你控制。对手仍控制三姐妹时，你不能获胜。敌方三姐妹各额外拥有2点初始生命。",
    "Your opponent starts with your Sisters and they each start with 2 extra health. Whenever an enemy Sister is defeated, return it to the map under your control.\\nYou cannot win the game while your opponent controls any Sisters."
  ],
  "challenge.coldcase.name": [
    "悬案",
    "Cold Case"
  ],
  "challenge.coldcase.flavor": [
    "排除一切不可能，剩下的便是真相。",
    "When you have eliminated the impossible, whatever remains must be the truth."
  ],
  "challenge.coldcase.normal.description": [
    "地图上放置6条线索。回合结束时，若福尔摩斯位于线索格，收集该线索。德古拉的生命不能低于尚未收集的线索数。",
    "Six clues start on the map. At the end of your turn, if Sherlock is on a space with a Clue, collect it.\\nDracula's health cannot be reduced below the number of uncollected Clues."
  ],
  "challenge.coldcase.heroic.description": [
    "地图上放置8条线索。回合结束时，若华生位于线索格，收集该线索。隐形人的生命不能低于尚未收集的线索数。",
    "Eight clues start on the map. At the end of your turn, if Dr. Watson is on a space with a Clue, collect it.\\nInvisible Man's health cannot be reduced below the number of uncollected Clues."
  ],
  "challenge.vanishingpoint.name": [
    "消失点",
    "Vanishing Point"
  ],
  "challenge.vanishingpoint.flavor": [
    "我隐形，只因人们拒绝看见我。",
    "I am invisible simply because people refuse to see me."
  ],
  "challenge.vanishingpoint.normal.description": [
    "机动不抽牌。回合结束时，若你的手牌为空，抽4张牌。",
    "You don't draw a card when you maneuver.\\nAt the end of your turn, if your hand is empty, draw 4 cards."
  ],
  "challenge.vanishingpoint.heroic.description": [
    "机动不抽牌。回合结束时，若你的手牌为空，抽2张牌。",
    "You don't draw a card when you maneuver.\\nAt the end of your turn, if your hand is empty, draw 2 cards."
  ],
  "challenge.methodsofmadness.name": [
    "疯狂之道",
    "Methods of Madness"
  ],
  "challenge.methodsofmadness.flavor": [
    "谁说绅士不能远远地打上一架？",
    "Who says a gentleman can't fight from a distance?"
  ],
  "challenge.methodsofmadness.normal.description": [
    "杰基尔博士变为远程攻击，攻击战力加1。他受到战斗伤害时，若伤害小于2，则提高至2，然后变身。跳过下回合的变身。",
    "Dr. Jekyll is ranged and his attacks get +1.\\nWhenever Dr. Jekyll takes combat damage, if it's less than 2, increase it to 2, then transform. Skip transforming on your next turn."
  ],
  "challenge.methodsofmadness.heroic.description": [
    "杰基尔博士变为远程攻击，攻击战力加1。你的英雄受到战斗伤害时，若伤害小于3，则提高至3，然后变身。跳过下回合的变身。",
    "Dr. Jekyll is ranged and his attacks get +1.\\nWhenever your hero takes combat damage, if it's less than 3, increase it to 3, then transform. Skip transforming on your next turn."
  ],
  "challenge.castlesiege.name": [
    "围城",
    "Castle Siege"
  ],
  "challenge.castlesiege.flavor": [
    "脚下的位置，决定你成为什么样的人。",
    "Where you stand determines who you become."
  ],
  "challenge.castlesiege.normal.description": [
    "每名玩家回合结束时，按英雄位置获得效果：庭院——恢复1点生命；城墙——随机一张手牌战力加1；城外——随机抽取一张计策牌。",
    "At the end of each player's turn, they gain an effect based on their hero’s position:\\n► Courtyard – Recover 1 health\\n► Castle Walls – Add +1 to the value of a random card in hand\\n► Outside – Draw a random scheme"
  ],
  "challenge.castlesiege.heroic.description": [
    "每名玩家回合结束时，按英雄位置获得效果：庭院——恢复1点生命；城墙——随机一张手牌战力加1；城外——随机抽取一张计策牌。对手在庭院恢复2点生命，在城墙令卡牌战力加2。",
    "At the end of each player's turn, they gain an effect based on their hero’s position:\\n► Courtyard – Recover 1 health (2 for opposing fighters)\\n► Castle Walls – Add +1 (+2 for opposing fighters) to the value of a random card in hand\\n► Outside – Draw a random scheme"
  ],
  "challenge.saltandsoil.name": [
    "盐与泥土",
    "Salt and Soil"
  ],
  "challenge.saltandsoil.flavor": [
    "陆地还是海洋？你作何选择？",
    "Land or sea? What will it be?"
  ],
  "challenge.saltandsoil.normal.description": [
    "船上：攻击牌战力加1；陆地：防御牌战力加1；桥上：多用途牌战力加1。",
    "► On the ship, attack cards get +1\\n► On land - defense cards get +1\\n► On a bridge - versatile cards get +1"
  ],
  "challenge.saltandsoil.heroic.description": [
    "船上：攻击牌战力加1；陆地：防御牌战力加1；桥上：多用途牌战力加1。你的英雄须与一名随从处于同一片地区才能获得加成；随从同理。",
    "► On the ship - attack cards get +1\\n► On land - defense cards get +1\\n► On a bridge - versatile cards get +1\\nYour hero only benefits from this if you have a sidekick in the same area, and vice versa."
  ],
  "challenge.bouncer.name": [
    "逐客令",
    "Bouncer"
  ],
  "challenge.bouncer.flavor": [
    "不守规矩，就请出去。",
    "If you can’t behave, you’re out."
  ],
  "challenge.bouncer.normal.description": [
    "对赫奥罗特门内的战士造成战斗伤害后，将其移动最多3格。回合结束时，门内每有一名敌人，你的英雄受到1点伤害。",
    "Whenever you deal combat damage to a fighter inside the doors of Heorot, move them up to 3 spaces.\\nAt the end of your turn, your hero takes 1 damage for each opposing fighter inside the doors."
  ],
  "challenge.bouncer.heroic.description": [
    "对赫奥罗特门内的战士造成战斗伤害后，将其移动最多3格。回合结束时，门内每有一名敌人，你的英雄受到1点伤害。对手额外拥有一名随从。",
    "Whenever you deal combat damage to a fighter inside the doors of Heorot, move them up to 3 spaces.\\nAt the end of your turn, your hero takes 1 damage for each opposing fighter inside the doors.\\nYour opponent starts with an extra sidekick."
  ],
  "challenge.hideandseek.name": [
    "捉迷藏",
    "Hide and Seek"
  ],
  "challenge.hideandseek.flavor": [
    "无人注视时，才能真正休息。",
    "Rest only comes when no one is watching."
  ],
  "challenge.hideandseek.normal.description": [
    "回合结束时，若英雄所在区域没有敌人，恢复1点生命；随后每有一名相邻敌人，你的英雄受到1点伤害。",
    "At the end of your turn, if there are no enemy fighters in your hero’s zone, your hero recovers 1 health.\\nAt the end of your turn, your hero takes 1 damage for each adjacent opposing fighter."
  ],
  "challenge.hideandseek.heroic.description": [
    "回合结束时，若英雄所在区域没有敌人，恢复1点生命；英雄所在区域每有一名敌人，英雄受到2点伤害。",
    "At the end of your turn, if there are no enemy fighters in your hero’s zone, your hero recovers 1 health.\\nAt the end of your turn, your hero takes 2 damage for each opposing fighter in their zone."
  ],
  "challenge.barrageofarrows.name": [
    "箭雨",
    "Barrage of Arrows"
  ],
  "challenge.barrageofarrows.flavor": [
    "愿你的箭囊永不枯竭。",
    "May your quiver never empty."
  ],
  "challenge.barrageofarrows.normal.description": [
    "任一玩家以远程战士攻击并赢得战斗时，抽1张牌。对手的所有战士均为远程。",
    "Whenever a player wins combat while attacking with a ranged fighter, they draw a card.\\nOpposing fighters are ranged."
  ],
  "challenge.barrageofarrows.heroic.description": [
    "任一玩家以远程战士攻击并赢得战斗时，抽1张牌。你只有在攻击战士本回合尚未移动时才能抽牌。对手的所有战士均为远程。",
    "Whenever a player wins combat while attacking with a ranged fighter, they draw a card. You only do so if your fighter hasn't moved that turn.\\nOpposing fighters are ranged."
  ],
  "challenge.hiddenknowledge.name": [
    "隐秘知识",
    "Hidden Knowledge"
  ],
  "challenge.hiddenknowledge.flavor": [
    "心无杂念，方能窥见通道的秘密。",
    "Only a clear mind reveals the passage’s secrets."
  ],
  "challenge.hiddenknowledge.normal.description": [
    "任一玩家的英雄经过秘密通道时，若其手牌不超过2张，抽取1张计策牌。",
    "Whenever a player's hero moves through a secret passage, if they have 2 or fewer cards in hand, they draw a scheme."
  ],
  "challenge.hiddenknowledge.heroic.description": [
    "你的英雄经过秘密通道时，若手牌不超过2张，抽取1张计策牌；敌方英雄经过秘密通道时，直接抽取1张计策牌。",
    "Whenever your hero moves through a secret passage, if you have 2 or fewer cards in hand, draw a scheme.\\nWhenever the enemy player's hero moves through a secret passage, they draw a scheme."
  ],
  "challenge.highground.name": [
    "居高临下",
    "High Ground"
  ],
  "challenge.highground.flavor": [
    "在下方，你只能期待；在上方，你掌握命运。",
    "Below, you hope. Above, you decide."
  ],
  "challenge.highground.normal.description": [
    "攻击方位于屋顶并赢得战斗时，额外造成1点伤害。回合结束时，你位于屋顶的每名战士受到1点伤害。",
    "Whenever an attacker wins combat while on a rooftop, they deal +1 damage.\\nAt the end of your turn, your fighters on rooftops take 1 damage."
  ],
  "challenge.highground.heroic.description": [
    "攻击方位于屋顶并赢得战斗时，额外造成1点伤害。回合结束时，你位于屋顶的每名战士受到2点伤害。",
    "Whenever an attacker wins combat while on a rooftop, they deal +1 damage.\\nAt the end of your turn, your fighters on rooftops take 2 damage."
  ],
  "challenge.emptyyourmind.name": [
    "放空心灵",
    "Empty Your Mind"
  ],
  "challenge.emptyyourmind.flavor": [
    "放空心灵，无形无相，如水一般。",
    "Empty your mind. Be formless, shapeless like water."
  ],
  "challenge.emptyyourmind.normal.description": [
    "仅在手牌不超过4张时，机动才会抽牌。你的战士移动力加1。",
    "You only draw when you maneuver if your hand has 4 or fewer cards.\\nThe move value of your fighters gets +1."
  ],
  "challenge.emptyyourmind.heroic.description": [
    "仅在手牌不超过2张时，机动才会抽牌。你的战士移动力加2。",
    "You only draw when you maneuver if your hand has 2 or fewer cards.\\nThe move value of your fighters gets +2."
  ],
  "challenge.flowlikewater.name": [
    "行云流水",
    "Flow Like Water"
  ],
  "challenge.flowlikewater.flavor": [
    "像水一样流过缝隙，不要强求，而要顺势应变，自能找到绕过或穿过障碍的道路。",
    "Be like water making its way through cracks. Do not be assertive, but adjust to the object, and you shall find a way round or through it."
  ],
  "challenge.flowlikewater.normal.description": [
    "你的回合行动数交替为1次、3次。",
    "Alternate between one and three action turns."
  ],
  "challenge.flowlikewater.heroic.description": [
    "你的回合行动数交替为1次、3次。行动数为1的回合，机动不抽牌。",
    "Alternate between one and three action turns.\\nDuring turns you start with one action, you don't draw a card when you maneuver."
  ],
  "challenge.ontheropes.name": [
    "背靠围绳",
    "On the Ropes"
  ],
  "challenge.ontheropes.flavor": [
    "我让他不断出拳、探身，追逐根本不存在的目标。",
    "I make him punch, reaching, looking for something that ain’t there."
  ],
  "challenge.ontheropes.normal.description": [
    "每当你输掉战斗，将牌库顶卡牌的战力加1。每当对手输掉战斗，对手抽1张牌。",
    "Whenever you lose combat, add +1 to the value of top card of your deck.\\nWhenever an opponent loses combat, they draw a card."
  ],
  "challenge.ontheropes.heroic.description": [
    "每当你输掉战斗，将牌库顶卡牌的战力加1。每当对手输掉战斗，对手抽1张牌，并将其战力加1。",
    "Whenever you lose combat, add +1 to the value of the top card of your deck.\\nWhenever an opponent loses combat, they draw a card and add +1 to its value."
  ],
  "challenge.ropeadope.name": [
    "绳边诱敌",
    "Rope-a-dope"
  ],
  "challenge.ropeadope.flavor": [
    "倒下并不可怕，可怕的是再也不站起来。",
    "Ain’t nothing wrong with going down. It’s staying down that’s wrong."
  ],
  "challenge.ropeadope.normal.description": [
    "你的生命不少于10时，攻击战力减1；生命不超过5时，攻击战力加1。",
    "While you have 10 health or more, your attacks get -1.\\nWhile you have 5 health or less, your attacks get +1."
  ],
  "challenge.ropeadope.heroic.description": [
    "你的生命不少于8时，攻击战力减1，对手攻击战力加1；你的生命不超过3时，攻击战力加2。",
    "While you have 8 health or more, your attacks get -1 and your opponent's attacks get +1.\\nWhile you have 3 health or less, your attacks get +2."
  ]
});

// 原版界面词条；发行包缺少中文的条目补充中文译文。
Object.assign(localeEntries.ui, {
  'gameoptions.gametype': ['游戏类型', 'Game Type'],
  'gameoptions.randomheroes': ['随机英雄', 'Random Heroes'],
  'settings.feedback': ['提交反馈', 'Feedback'],
  'settings.audio.mastervolume': ['主音量', 'Master Volume'],
  'settings.audio.musicvolume': ['音乐音量', 'Music Volume'],
  'settings.audio.effectsvolume': ['音效音量', 'Effects Volume'],
  'settings.audio.ambiencevolume': ['环境音量', 'Ambience Volume'],
  'settings.disablewarnings': ['禁用警告', 'Disable Warnings'],
  'settings.nocombatcamera': ['禁用战斗镜头', 'Disable Combat Camera'],
  'settings.loweredhand': ['降低手牌', 'Lower Hand'],
  'settings.fighterborderhighlights': ['高亮战士边框', 'Fighter Border Highlights'],
  'settings.video.quality': ['质量', 'Quality'],
  'settings.video.resolution': ['分辨率', 'Resolution'],
  'settings.android.uiscale': ['用户界面缩放', 'UI Scale'],
  'settings.pc.windowed': ['窗口化', 'Windowed'],
  'settings.pc.vsync': ['垂直同步', 'VSync'],
  'label.survival': ['生存模式', 'Survival'],
  'label.heroesdefeated': ['击败英雄：', 'Heroes Defeated:'],
  'label.sidekicksdefeated': ['击败随从：', 'Sidekicks Defeated:'],
  'label.cardsplayed': ['打出卡牌：', 'Cards Played:'],
  'shop.featured': ['精选', 'Featured'],
  'shop.expansions': ['高级', 'Expansions'],
  'direbytes.none': ['没有 Direwolf 的新闻', 'No Dire Wolf News'],
});

localeEntries.ui['phase.rulesPending'] = ['规则尚未完成', 'Rules implementation pending'];

localeEntries.ui['phase.scheme'] = ['计策','Scheme'];
localeEntries.ui['phase.rule.scheme'] = ['使用计策行动时，选择一名符合卡牌角色标识的战士，结算计策牌效果，然后将该牌弃置。','As a scheme action, choose a fighter matching the card, resolve its effects, then discard it.'];

Object.assign(localeEntries.ui, {
  'fe.store': ['商店', 'Shop'],
  'fe.exit': ['退出', 'Exit'],
  'fe.friends': ['好友列表', 'Friends'],
  'fe.direbytes': ['公告与更新', 'DireBytes'],
  'fe.achievements': ['成就', 'Achievements'],
  'fe.continue': ['继续', 'Continue'],
  'fe.playAgain': ['再战', 'Play again'],
  'fe.showBoard': ['查看棋盘', 'Show Board'],
  'fe.hideBoard': ['查看结算', 'Show Results'],
  'fe.nickname': ['玩家昵称', 'Player Name'],
  'fe.clientVersion': ['客户端版本：v2.3.1.504', 'Client Version: v2.3.1.504'],
  'tutorial.game1.title': ['新手教程 1', 'Tutorial 1'],
  'tutorial.game1.subtitle': ['爱丽丝 · 萨尔佩冬基础实战教学', 'Alice · Learn to Play on Sarpedon'],
  'tutorial.advanced.separator': ['高级教程', 'Advanced Tutorials'],
  'tutorial.advanced.note': ['已完成基础教学即可掌握全部核心规则与特殊地形。', 'Master core rules, zones, doors, and hero abilities.'],
  'online.title': ['线上游戏', 'Online Play'],
  'online.tabBrowser': ['房间列表', 'Browser'],
  'online.tabActive': ['活跃对局', 'Active'],
  'online.createMatch': ['创建对局', 'Create Match'],
  'online.noGames': ['当前没有可加入的房间', 'No Games'],
  'online.showPassword': ['显示加密房间', 'Show Password Games'],
  'online.colName': ['房间名称', 'Match Name'],
  'online.colBoard': ['战场', 'Battlefield'],
  'online.colPlayers': ['玩家', 'Players'],
  'online.colTimer': ['计时器', 'Timer'],
  'online.colCode': ['房间码', 'Code'],
  'online.joinBtn': ['加入', 'Join'],
  'online.joinByCodePlaceholder': ['输入 6 位房间码或房号', 'Enter 6-char room code'],
  'online.joinByCode': ['房间码加入', 'Join Code'],
  'online.roomName': ['房间名称', 'Match Name'],
  'online.password': ['房间密码（可选）', 'Password (Optional)'],
  'online.passwordPrompt': ['请输入房间密码', 'Enter room password'],
  'online.timerMode': ['回合计时', 'Timer'],
  'online.timerLive': ['实时对局', 'Live'],
  'online.timerCasual': ['休闲慢速', 'Casual'],
  'online.ready': ['准备就绪', 'Ready'],
  'online.unready': ['取消准备', 'Not Ready'],
  'online.startMatch': ['开始对局', 'Start Match'],
  'online.leaveRoom': ['离开房间', 'Leave'],
  'online.waitingOpponent': ['等待玩家加入...', 'Waiting for Player...'],
  'online.slotReady': ['已准备', 'Ready'],
  'online.slotWaiting': ['等待中', 'Waiting'],
  'online.chatHeader': ['房间聊天', 'Match Chat'],
  'online.chatPlaceholder': ['输入消息后按回车发送...', 'Type a message...'],
  'online.send': ['发送', 'Send'],
  'online.roomCodeLabel': ['房间码：{code}', 'Room Code: {code}'],
  'online.changeHero': ['更换英雄', 'Configure Hero'],
  'online.reconnectTitle': ['重新连接', 'Reconnect'],
  'online.reconnectBody': ['检测到你仍在进行的线上对局房间，是否立即回到对局？', 'You have an active online match session. Would you like to resume now?'],
  'online.resign': ['认输退出', 'Resign'],
  'online.resignConfirmTitle': ['确认认输', 'Resign Match'],
  'online.resignConfirmBody': ['确定要认输并结束本场联机对局吗？', 'Are you sure you want to resign this online match?'],
  'online.connected': ['联机服务已连接', 'Connected'],
  'online.connecting': ['正在连接联机服务...', 'Connecting...'],
  'online.errorRoom': ['房间操作失败：{code}', 'Room error: {code}'],
  'rules.box.bol1': ['传奇之战 第一卷 (BoL V1)', 'Battle of Legends, Vol. 1'],
  'rules.box.lrvb': ['小红帽 vs 贝奥武夫', 'Little Red vs. Beowulf'],
  'rules.box.caf': ['鹅卵石与雾 (Cobble & Fog)', 'Cobble & Fog'],
  'rules.box.rhvbf': ['罗宾汉 vs 大脚怪', 'Robin Hood vs. Bigfoot'],
  'rules.openBtn': ['查看规则书', 'View Rules'],
  'shop.title': ['商店与扩展内容', 'Shop & Expansions'],
  'shop.owned': ['已解锁全部 14 位英雄与 9 块战场', 'All 14 Heroes & 9 Battlefields Unlocked'],
  'shop.note': ['当前版本已完整收录全角色、全战场、23 关挑战与双人联机。', 'All hero decks, maps, 23 challenges, and online multiplayer are ready to play.'],
  'friends.subtitle': ['分享下方 6 位房间码即可邀请好友加入你的线上对局。', 'Share your 6-character room code so friends can join your match directly.'],
  'friends.empty': ['当前暂无在线好友列表，可直接通过线上房间或房间码联机。', 'No saved friends yet — create an online room or join directly with a room code.'],
  'direbytes.headline': ['Unmatched Web 2.3.1.504 · 更新说明', 'Unmatched Web 2.3.1.504 · Release Notes'],
  'direbytes.notes': [
    '• 按原版 Unity Prefab 1920×1080 坐标系严格复刻前厅、教程、挑战与设置界面\n• 支持局域网 / WebSocket 双人实时 1v1 联机（房间浏览、房间码与密码、断线重连）\n• 已完整解锁 14 位英雄、9 块美术战场、脚本化新手教程与 23 关常规/英雄挑战',
    '• 1:1 Unity Prefab 1920x1080 frontend reconstruction\n• Real-time 2-player WebSocket online multiplayer with room browser, codes, chat & reconnect\n• Full 14 heroes, 9 battlefields, scripted tutorial, and 23 Normal/Heroic challenges'
  ],
  'confirm.exitTitle': ['退出游戏', 'Exit Game'],
  'confirm.exitBody': ['浏览器版本中可留在主菜单或关闭当前标签页，是否确认重置会话？', 'You are running the web edition. Reset local session state?'],
  'ui.waitOpponent': ['等待对手行动...', 'Waiting for opponent...'],
});
