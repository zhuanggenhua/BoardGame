/**
 * 静态游戏数据索引与本地化辅助。
 * 数据完全来自逆向提取的 web/data/*.json，不做规则猜测。
 */

export const ENTITY_TYPES = Object.freeze({
  None: 0,
  Battlefield: 1,
  Hero: 2,
  Sidekick: 3,
  Attack: 4,
  Defense: 5,
  Versatile: 6,
  Scheme: 7,
  Token: 8,
});

export const ATTACK_TYPES = Object.freeze({
  None: 0,
  Melee: 1,
  Ranged: 2,
});

export const ELIMINATION_CONDITIONS = Object.freeze({
  Standard: 0,
  Team: 1,
  AllExceptWatson: 2,
  LastSidekick: 3,
});

/**
 * 来自 14 个 Deck 构造函数的已核验英雄与随从映射（不可凭直觉改动）。
 * 见 semantic-evidence/deck-ctor-pseudocode/*.c。
 */
export const VERIFIED_DECK_ROSTER = Object.freeze({
  AliceDeck: {
    heroes: ['duel.canis.data.Heroes.Alice.Alice'],
    sidekicks: ['duel.canis.data.Heroes.Alice.TheJabberwock'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  BeowulfDeck: {
    heroes: ['duel.canis.data.Heroes.Beowulf.Beowulf'],
    sidekicks: ['duel.canis.data.Heroes.Beowulf.Wiglaf'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  BigfootDeck: {
    heroes: ['duel.canis.data.Heroes.Bigfoot.Bigfoot'],
    sidekicks: ['duel.canis.data.Heroes.Bigfoot.TheJackalope'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  BruceLeeDeck: {
    heroes: ['duel.canis.data.Heroes.BruceLee.BruceLee'],
    sidekicks: [],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  DraculaDeck: {
    heroes: ['duel.canis.data.Heroes.Dracula.Dracula'],
    sidekicks: [
      'duel.canis.data.Heroes.Dracula.Sister',
      'duel.canis.data.Heroes.Dracula.Sister',
      'duel.canis.data.Heroes.Dracula.Sister',
    ],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  InvisibleManDeck: {
    heroes: ['duel.canis.data.Heroes.InvisibleMan.InvisibleMan'],
    sidekicks: [],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  JekyllAndHydeDeck: {
    heroes: ['duel.canis.data.Heroes.JekyllAndHyde.DrJekyll'],
    sidekicks: [],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: ['duel.canis.data.Heroes.JekyllAndHyde.MrHyde'],
  },
  KingArthurDeck: {
    heroes: ['duel.canis.data.Heroes.KingArthur.KingArthur'],
    sidekicks: ['duel.canis.data.Heroes.KingArthur.Merlin'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  LittleRedDeck: {
    heroes: ['duel.canis.data.Heroes.LittleRed.LittleRed'],
    sidekicks: ['duel.canis.data.Heroes.LittleRed.TheHuntsman'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  MedusaDeck: {
    heroes: ['duel.canis.data.Heroes.Medusa.Medusa'],
    sidekicks: [
      'duel.canis.data.Heroes.Medusa.Harpy',
      'duel.canis.data.Heroes.Medusa.Harpy',
      'duel.canis.data.Heroes.Medusa.Harpy',
    ],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  MuhammadAliDeck: {
    heroes: ['duel.canis.data.Heroes.MuhammadAli.MuhammadAli'],
    sidekicks: [],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  RobinHoodDeck: {
    heroes: ['duel.canis.data.Heroes.RobinHood.RobinHood'],
    sidekicks: [
      'duel.canis.data.Heroes.RobinHood.Outlaw',
      'duel.canis.data.Heroes.RobinHood.Outlaw',
      'duel.canis.data.Heroes.RobinHood.Outlaw',
      'duel.canis.data.Heroes.RobinHood.Outlaw',
    ],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  SherlockHolmesDeck: {
    heroes: ['duel.canis.data.Heroes.SherlockHolmes.SherlockHolmes'],
    sidekicks: ['duel.canis.data.Heroes.SherlockHolmes.DrWatson'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
  SinbadDeck: {
    heroes: ['duel.canis.data.Heroes.Sinbad.Sinbad'],
    sidekicks: ['duel.canis.data.Heroes.Sinbad.ThePorter'],
    eliminationCondition: ELIMINATION_CONDITIONS.Standard,
    startingDrawAmount: 5,
    alternateHeroes: [],
  },
});

export const ENTITY_TYPE_TO_NAME = Object.freeze({
  [ENTITY_TYPES.Attack]: 'Attack',
  [ENTITY_TYPES.Defense]: 'Defense',
  [ENTITY_TYPES.Versatile]: 'Versatile',
  [ENTITY_TYPES.Scheme]: 'Scheme',
});

/** 来自 unit-pseudocode/*.c 提取的已核验英雄/随从能力类型清单。 */
export const VERIFIED_ENTITY_ABILITIES = Object.freeze({
  'duel.canis.data.Heroes.Alice.Alice': [
    'duel.canis.data.Heroes.Alice.Abilities.AliceBigAbility',
    'duel.canis.data.Heroes.Alice.Abilities.AliceSetupAbility',
    'duel.canis.data.Heroes.Alice.Abilities.AliceSmallAbility',
  ],
  'duel.canis.data.Heroes.Beowulf.Beowulf': [
    'duel.canis.data.Heroes.Beowulf.Abilities.RagingAbility1',
    'duel.canis.data.Heroes.Beowulf.Abilities.RagingAbility2',
  ],
  'duel.canis.data.Heroes.Bigfoot.Bigfoot': [
    'duel.canis.data.Heroes.Bigfoot.Abilities.LonerByNatureAbility',
  ],
  'duel.canis.data.Heroes.BruceLee.BruceLee': [
    'duel.canis.data.Heroes.BruceLee.Abilities.FleetFootAbility',
  ],
  'duel.canis.data.Heroes.Dracula.Dracula': [
    'duel.canis.data.Heroes.Dracula.Abilities.BloodthirstyAbility',
  ],
  'duel.canis.data.Heroes.InvisibleMan.InvisibleMan': [
    'duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistAbility1',
    'duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistAbility2',
    'duel.canis.data.Heroes.InvisibleMan.Abilities.InTheMistSetupAbility',
  ],
  'duel.canis.data.Heroes.JekyllAndHyde.DrJekyll': [
    'duel.canis.data.Heroes.JekyllAndHyde.Abilities.StartTurnChooseBecomeAbility',
    'duel.canis.data.Heroes.Shared.Abilities.TheSerumManeuverAbility',
  ],
  'duel.canis.data.Heroes.JekyllAndHyde.MrHyde': [
    'duel.canis.data.Heroes.JekyllAndHyde.Abilities.StartTurnChooseBecomeAbility',
    'duel.canis.data.Heroes.Shared.Abilities.TheSerumManeuverAbility',
  ],
  'duel.canis.data.Heroes.KingArthur.KingArthur': [
    'duel.canis.data.Heroes.KingArthur.Abilities.ConvictionAttackAbility',
    'duel.canis.data.Heroes.KingArthur.Abilities.ConvictionBoostAbility',
  ],
  'duel.canis.data.Heroes.LittleRed.LittleRed': [],
  'duel.canis.data.Heroes.Medusa.Medusa': [
    'duel.canis.data.Heroes.Medusa.Abilities.KillerGazeAbility',
  ],
  'duel.canis.data.Heroes.MuhammadAli.MuhammadAli': [
    'duel.canis.data.Heroes.MuhammadAli.Abilities.ABeautifulSwingChangeAbility',
    'duel.canis.data.Heroes.MuhammadAli.Abilities.ABeautifulSwingSetupAbility',
    'duel.canis.data.Heroes.MuhammadAli.Abilities.StingAbility',
  ],
  'duel.canis.data.Heroes.RobinHood.RobinHood': [
    'duel.canis.data.Heroes.RobinHood.Abilities.HitAndRunAbilityV2',
  ],
  'duel.canis.data.Heroes.RobinHood.Outlaw': [
    'duel.canis.data.Heroes.RobinHood.Abilities.HitAndRunAbilityV2',
  ],
  'duel.canis.data.Heroes.SherlockHolmes.SherlockHolmes': [
    'duel.canis.data.Heroes.SherlockHolmes.Abilities.DeductiveAbility',
  ],
  'duel.canis.data.Heroes.Sinbad.Sinbad': [
    'duel.canis.data.Heroes.Sinbad.Abilities.SevenVoyagesAbility',
  ],
});

/** 来自 card-pseudocode/*.c (DuelAttributes+0x108) 的全部已核验卡牌 Tags 映射。 */
export const VERIFIED_CARD_TAGS = Object.freeze({
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoCorkscrewFingerFan': ['JeetKuneDo'],
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoDownwardSideKick': ['JeetKuneDo'],
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoHighStraightLead': ['JeetKuneDo'],
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoInterceptingFist': ['JeetKuneDo'],
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoShortLeadHook': ['JeetKuneDo'],
  'duel.canis.data.Heroes.BruceLee.Cards.JeetKuneDoWristLock': ['JeetKuneDo'],
  'duel.canis.data.Heroes.Beowulf.Cards.EpicPoem': ['UseRage'],
  'duel.canis.data.Heroes.Beowulf.Cards.GoldenDrinkingHorn': ['UseRage'],
  'duel.canis.data.Heroes.Beowulf.Cards.TheAncientHeirloom': ['UseRage'],
  'duel.canis.data.Heroes.Beowulf.Cards.TheEqualofGrendel': ['UseRage'],
  'duel.canis.data.Heroes.Beowulf.Cards.TheWarKing': ['UseRage'],
  'duel.canis.data.Heroes.JekyllAndHyde.Cards.MadnessRelents': ['StateChanger'],
  'duel.canis.data.Heroes.JekyllAndHyde.Cards.RecoilingBlow': ['StateChanger'],
  'duel.canis.data.Heroes.JekyllAndHyde.Cards.SuccumbtoCompulsion': ['StateChanger'],
  'duel.canis.data.Heroes.LittleRed.Cards.AGrimmTale': ['wolfsbane', 'GrimmTale'],
  'duel.canis.data.Heroes.LittleRed.Cards.IntotheWoods_A': ['blade', 'IntotheWoods'],
  'duel.canis.data.Heroes.LittleRed.Cards.IntotheWoods_B': ['pelt', 'IntotheWoods'],
  'duel.canis.data.Heroes.LittleRed.Cards.IntotheWoods_C': ['wolfsbane', 'IntotheWoods'],
  'duel.canis.data.Heroes.LittleRed.Cards.LongHaveISoughtYou': ['blade'],
  'duel.canis.data.Heroes.LittleRed.Cards.NeverLeavethePath': ['pelt', 'DrawScheme'],
  'duel.canis.data.Heroes.LittleRed.Cards.OnceUponaTime': ['wolfsbane'],
  'duel.canis.data.Heroes.LittleRed.Cards.StonesintheBelly': ['wolfsbane'],
  'duel.canis.data.Heroes.LittleRed.Cards.TheWolfsSkin': ['blade'],
  'duel.canis.data.Heroes.LittleRed.Cards.WhatBigEarsYouHave': ['pelt'],
  'duel.canis.data.Heroes.LittleRed.Cards.WhatBigEyesYouHave': ['pelt'],
  'duel.canis.data.Heroes.LittleRed.Cards.WhatLargeHandsYouHave': ['pelt'],
  'duel.canis.data.Heroes.LittleRed.Cards.WhataTerribleBigMouthYouHave': ['blade'],
  'duel.canis.data.Heroes.LittleRed.Cards.WhatsThatInMyBasket': ['trio'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyageHome': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheCannibalswiththeRootofMadness': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheCityoftheKingofSerendib': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheCityoftheManEatingApes': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheCreaturewithEyesLikeCoalsofFire': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheIslandthatWasaWhale': ['Voyage'],
  'duel.canis.data.Heroes.Sinbad.Cards.VoyagetotheValleyoftheGiantSnakes': ['Voyage'],
});

/**
 * 根据加载好的静态 JSON 构造统一只读数据仓库。
 */
export function buildGameData({
  decksData,
  entitiesData,
  cardAttributesData,
  marmorealData,
  boardGraphsData,
  boardDoorsData,
  boardPassagesData,
  boardLayoutsData = {},
  phaseStatesData,
  effectCoverageData,
  heroAbilityCoverageData,
}) {
  const entitiesByType = new Map();
  for (const entity of entitiesData.entities ?? []) {
    entitiesByType.set(entity.originalType, entity);
  }

  const cardAttrsById = new Map();
  const cardAttrsByType = new Map();
  for (const card of cardAttributesData.cards ?? []) {
    cardAttrsById.set(card.id, card);
    cardAttrsByType.set(card.originalType, card);
  }

  const doorsByBoard = new Map();
  for (const entry of boardDoorsData.boards ?? []) {
    doorsByBoard.set(entry.board, entry.doors ?? []);
  }

  const passagesByBoard = new Map();
  for (const entry of boardPassagesData.boards ?? []) {
    passagesByBoard.set(entry.board, entry.explicitTrue ?? []);
  }

  const rawBoards = [marmorealData, ...(Array.isArray(boardGraphsData) ? boardGraphsData : [])];
  const boardsById = new Map();
  for (const board of rawBoards) {
    if (!board?.id) continue;
    const zonesList = Array.isArray(board.zones)
      ? board.zones
      : Object.values(board.zones ?? {});
    const zoneByIndex = new Map();
    for (const item of zonesList) {
      zoneByIndex.set(item.index, [...(item.zones ?? [])]);
    }
    const startByIndex = new Map();
    for (const start of board.explicitStartPlayer ?? []) {
      startByIndex.set(start.index, start.startPlayer);
    }
    const passagePairs = new Set();
    for (const item of passagesByBoard.get(board.id) ?? []) {
      const [a, b] = item.edge;
      passagePairs.add(a <= b ? `${a}:${b}` : `${b}:${a}`);
    }
    boardsById.set(board.id, {
      id: board.id,
      spaces: board.spaces.map(index => ({
        index,
        zones: zoneByIndex.get(index) ?? [],
        startPlayerNumber: startByIndex.get(index) ?? null,
      })),
      lines: (board.lines ?? []).map(([a, b]) => {
        const key = a <= b ? `${a}:${b}` : `${b}:${a}`;
        return {
          a,
          b,
          secretPassage: passagePairs.has(key),
        };
      }),
      doors: (doorsByBoard.get(board.id) ?? []).map((door, idx) => ({
        index: idx,
        edges: (door.edges ?? []).map(({ edge: [a, b] }) => ({ a, b })),
        open: true,
        exteriorRooms: door.exteriorRooms ?? [],
        interiorRooms: door.interiorRooms ?? [],
      })),
    });
  }

  const effectCoverageByType = new Map();
  for (const card of effectCoverageData?.cards ?? []) {
    effectCoverageByType.set(card.cardType ?? card.originalType, card);
  }

  const decksById = new Map();
  for (const deck of decksData.decks ?? []) {
    const roster = VERIFIED_DECK_ROSTER[deck.id];
    const cardsById = new Map();
    const cardsByOriginalType = new Map();
    for (const card of deck.cards ?? []) {
      const attrEntry = cardAttrsByType.get(card.original_type) ?? cardAttrsById.get(card.id) ?? null;
      const merged = {
        ...card,
        attributes: {
          ...(attrEntry?.attributes ?? {}),
          Tags: [...(VERIFIED_CARD_TAGS[card.original_type] ?? [])],
        },
        fighterArchetypeSourceType: attrEntry?.fighterArchetypeSourceType ?? null,
        entityName: ENTITY_TYPE_TO_NAME[attrEntry?.attributes?.EntityType] ?? 'UnknownCard',
      };
      cardsById.set(card.id, merged);
      cardsByOriginalType.set(card.original_type, merged);
    }
    decksById.set(deck.id, {
      id: deck.id,
      roster,
      cards: [...cardsById.values()],
      cardsById,
      cardsByOriginalType,
      constructionOrder: [...(deck.constructionOrder ?? [])],
    });
  }

  return {
    decksById,
    entitiesByType,
    cardAttrsById,
    cardAttrsByType,
    boardsById,
    boardLayoutsById: new Map(Object.entries(boardLayoutsData ?? {})),
    phaseStates: phaseStatesData,
    effectCoverageByType,
    heroAbilityCoverage: heroAbilityCoverageData,
    listDeckIds() {
      return [...decksById.keys()];
    },
    listBoardIds() {
      return [...boardsById.keys()];
    },
    getDeck(deckId) {
      return decksById.get(deckId) ?? null;
    },
    getEntity(originalType) {
      return entitiesByType.get(originalType) ?? null;
    },
    getCard(idOrType) {
      return cardAttrsByType.get(idOrType) ?? cardAttrsById.get(idOrType) ?? null;
    },
    getBoard(boardId) {
      return boardsById.get(boardId) ?? null;
    },
    getBoardLayout(boardId) {
      return boardLayoutsData?.[boardId] ?? null;
    },
  };
}
