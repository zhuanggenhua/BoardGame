// 从 tutorials-and-challenges-spec.json 提取；无尽航程按 Phase 3 明确要求修正，原版描述另存 descriptionOriginalEn。
export const scenarioData = {
  "challengeCount": 23,
  "challenges": [
    {
      "categoryKey": "challenge.endlessvoyage.name",
      "slug": "endlessvoyage",
      "nameEn": "Endless Voyage",
      "nameZhOfficial": "",
      "flavorKey": "challenge.endlessvoyage.flavor",
      "flavorEn": "No treasure is won from a harbor.",
      "flavorZhOfficial": "",
      "scenarioImage": "EndlessVoyage",
      "battlefield": "Marmoreal",
      "order": 2,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "EndlessVoyageHeroic",
          "gameID": "07410b64-2594-4424-bd91-66b05c5b1223",
          "descriptionKey": "challenge.endlessvoyage.heroic.description",
          "descriptionEn": "You start with no cards in hand and no VOYAGES in your deck.\\nSix Beacons start on the map. When Sinbad or the Porter reaches a Beacon, or ends your turn on one, claim it to draw a VOYAGE. Your opponent starts with two extra Harpies.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "EndlessVoyageNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "SinbadDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaEndlessPlaceBeaconsHeroicAbility",
                "ChaEndlessEmptyStartingHandAbility",
                "ChaEndlessCreateVoyageDeckAbility",
                "ChaEndlessLocFindBeaconAbility",
                "ChaSuppressInitialDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "MedusaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaExtra2SidekickAbility"
              ]
            }
          ],
          "descriptionOriginalEn": "You start with no cards in hand and no VOYAGES in your deck.\\nSeven Beacons start on the map. At the end of your turn, if Sinbad is on a space with a Beacon, claim it to draw a VOYAGE. Your opponent starts with two extra Harpies."
        },
        "normal": {
          "scenarioName": "EndlessVoyageNormal",
          "gameID": "3c5de509-29fc-4c45-91b9-606f311c88f5",
          "descriptionKey": "challenge.endlessvoyage.normal.description",
          "descriptionEn": "You start with no cards in hand and no VOYAGES in your deck.\\nFour Beacons start on the map. When Sinbad or the Porter reaches a Beacon, or ends your turn on one, claim it to draw a VOYAGE.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "SinbadDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaEndlessPlaceBeaconsNormAbility",
                "ChaEndlessEmptyStartingHandAbility",
                "ChaEndlessCreateVoyageDeckAbility",
                "ChaEndlessLocFindBeaconAbility",
                "ChaSuppressInitialDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "AliceDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ],
          "descriptionOriginalEn": "You start with no cards in hand and no VOYAGES in your deck.\\nSeven Beacons start on the map. At the end of your turn, if Sinbad is on a space with a Beacon, claim it to draw a VOYAGE."
        }
      }
    },
    {
      "categoryKey": "challenge.ascreechofharpies.name",
      "slug": "ascreechofharpies",
      "nameEn": "A Screech of Harpies",
      "nameZhOfficial": "",
      "flavorKey": "challenge.ascreechofharpies.flavor",
      "flavorEn": "Each gaze sharpens the curse.",
      "flavorZhOfficial": "",
      "scenarioImage": "AScreechOfHarpies",
      "battlefield": "Marmoreal",
      "order": 4,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "AScreechofHarpiesHeroic",
          "gameID": "f817b076-8968-40aa-8105-a38531046944",
          "descriptionKey": "challenge.ascreechofharpies.heroic.description",
          "descriptionEn": "Your <b>Killer Gaze</b> deals +1 additional damage for each Harpy adjacent to your target.\\nAt the end of your turn, Medusa takes 1 damage for each sidekick in her zone.\\nYour opponent starts with an extra sidekick.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "AScreechofHarpiesNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "MedusaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaScreechLocReplaceKillerGazeAbility",
                "ChaScreechLocPerSidekickDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "SinbadDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaExtra1SidekickAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "AScreechofHarpiesNormal",
          "gameID": "b56ac0f4-a6eb-4050-973f-409b7ebb27d4",
          "descriptionKey": "challenge.ascreechofharpies.normal.description",
          "descriptionEn": "Your <b>Killer Gaze</b> deals +1 additional damage for each Harpy adjacent to your target.\\nAt the end of your turn, Medusa takes 1 damage if <i>any</i> sidekicks are in her zone.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "MedusaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaScreechLocReplaceKillerGazeAbility",
                "ChaScreechLocSidekick1DamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "KingArthurDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.wonderland.name",
      "slug": "wonderland",
      "nameEn": "Wonderland",
      "nameZhOfficial": "",
      "flavorKey": "challenge.wonderland.flavor",
      "flavorEn": "Who in the world am I? Ah, that’s the great puzzle!",
      "flavorZhOfficial": "",
      "scenarioImage": "Wonderland",
      "battlefield": "Sarpedon",
      "order": 6,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "WonderlandHeroic",
          "gameID": "2f03e9f2-ca1c-46f1-8fad-2a9b957ab7b1",
          "descriptionKey": "challenge.wonderland.heroic.description",
          "descriptionEn": "When Alice is <b>BIG</b>, the move values of your fighters are reduced to 1.\\nWhen Alice is <b>SMALL</b>, all combat damage your fighters deal is reduced to 1.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "WonderlandNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "AliceDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaWonderlandLocBigSlowTeamAbility",
                "ChaWonderlandLocSmallWeakTeamAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "KingArthurDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "WonderlandNormal",
          "gameID": "01fbb461-80d2-4ccc-9e5f-06ccf1f8a289",
          "descriptionKey": "challenge.wonderland.normal.description",
          "descriptionEn": "When Alice is <b>BIG</b>, her move value is reduced to 1.\\nWhen Alice is <b>SMALL</b>, all combat damage she deals is reduced to 1.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "AliceDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaWonderlandLocBigSlowAbility",
                "ChaWonderlandLocSmallWeakAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "SinbadDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.excaliburswrath.name",
      "slug": "excaliburswrath",
      "nameEn": "Excalibur’s Wrath",
      "nameZhOfficial": "",
      "flavorKey": "challenge.excaliburswrath.flavor",
      "flavorEn": "Strike true, and the realm itself will echo the blow.",
      "flavorZhOfficial": "",
      "scenarioImage": "ExcalibursWrath",
      "battlefield": "Marmoreal",
      "order": 8,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "ExcalibursWrathHeroic",
          "gameID": "d168f139-1886-467c-b636-54bdabc2a510",
          "descriptionKey": "challenge.excaliburswrath.heroic.description",
          "descriptionEn": "When King Arthur deals combat damage with an attack <b>BOOST</b>ed with <b>Conviction</b>, at the end of combat, deal damage equal to the <b>BOOST</b> value to each <i>other</i> enemy adjacent to King Arthur.\\nThe enemy hero's health cannot drop below its lowest health sidekick's. The enemy sidekick has 5 extra health.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "ExcalibursWrathNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "KingArthurDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaExcaliburArthurBoostSweepDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "AliceDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaExcaliburOppSidekickHealthHeroicAbility",
                "ChaExcaliburOppMinHealthAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "ExcalibursWrathNormal",
          "gameID": "4039a266-ee1f-4352-824b-ec3dab7d371d",
          "descriptionKey": "challenge.excaliburswrath.normal.description",
          "descriptionEn": "When King Arthur deals combat damage with an attack <b>BOOST</b>ed with <b>Conviction</b>, at the end of combat, deal damage equal to the <b>BOOST</b> value to each <i>other</i> enemy adjacent to King Arthur.\\nThe enemy hero's health cannot drop below its lowest health sidekick's. Enemy sidekicks have 3 extra health.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "KingArthurDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaExcaliburArthurBoostSweepDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "MedusaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaExcaliburOppSidekickHealthNormalAbility",
                "ChaExcaliburOppMinHealthAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.brothersoffury.name",
      "slug": "brothersoffury",
      "nameEn": "Brothers of Fury",
      "nameZhOfficial": "",
      "flavorKey": "challenge.brothersoffury.flavor",
      "flavorEn": "Our fates are bound in steel and blood.",
      "flavorZhOfficial": "",
      "scenarioImage": "BrothersOfFury",
      "battlefield": "Sarpedon",
      "order": 10,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "BrothersofFuryHeroic",
          "gameID": "153f24b6-e6b5-4d72-b5b5-8554d7c86dc4",
          "descriptionKey": "challenge.brothersoffury.heroic.description",
          "descriptionEn": "Whenever Wiglaf deals combat damage, increase that damage by your Rage.\\nWhenever one of your fighters takes combat damage, the other also takes that much damage.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "BrothersofFuryNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "BeowulfDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBrothersLocRageDamageAbility",
                "ChaBrothersLocMirrorAllDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "LittleRedDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaBrothersSidekickDamageModAbility",
                "ChaBrothersHeroDamageModAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "BrothersofFuryNormal",
          "gameID": "59ae9de6-570d-42ff-91d5-abeaf80afbc4",
          "descriptionKey": "challenge.brothersoffury.normal.description",
          "descriptionEn": "Whenever Wiglaf deals combat damage, increase that damage by your Rage.\\nWhenever Wiglaf takes combat damage, Beowulf takes that much damage.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "BeowulfDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBrothersLocRageDamageAbility",
                "ChaBrothersLocMirrorSidekickDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "LittleRedDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaBrothersSidekickDamageModAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.deepintotheforest.name",
      "slug": "deepintotheforest",
      "nameEn": "Deep Into the Forest",
      "nameZhOfficial": "",
      "flavorKey": "challenge.deepintotheforest.flavor",
      "flavorEn": "A short walk if you don't lose your way.",
      "flavorZhOfficial": "",
      "scenarioImage": "DeepIntoTheForest",
      "battlefield": "Marmoreal",
      "order": 12,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "DeepintotheForestHeroic",
          "gameID": "7abd138b-2914-4d18-bf95-d255b4b5e993",
          "descriptionKey": "challenge.deepintotheforest.heroic.description",
          "descriptionEn": "At the end of your turn, discard the top card of your deck for each copy of the most common basket symbol in your hand. <i>Wild count as its own symbol.</i>\\nAt the end of your turn, if your deck is empty, you lose the game.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "DeepintotheForestNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "LittleRedDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaForestLocMillBasketAbility",
                "ChaForestLocDeckedAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "BeowulfDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "DeepintotheForestNormal",
          "gameID": "60bd4d7f-dd42-49c7-9ac0-3ae4729b7e91",
          "descriptionKey": "challenge.deepintotheforest.normal.description",
          "descriptionEn": "At the end of your turn, discard the top card of your deck for each copy of the most common basket symbol in your hand. <i>Wild counts as its own symbol.</i>\\n",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "LittleRedDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaForestLocMillBasketAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "BeowulfDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.inhiding.name",
      "slug": "inhiding",
      "nameEn": "In Hiding",
      "nameZhOfficial": "",
      "flavorKey": "challenge.inhiding.flavor",
      "flavorEn": "The lucky ones never find him.",
      "flavorZhOfficial": "",
      "scenarioImage": "InHiding",
      "battlefield": "SherwoodForest",
      "order": 14,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "InHidingHeroic",
          "gameID": "1a8c187b-22f9-4408-8467-ec60947e7e77",
          "descriptionKey": "challenge.inhiding.heroic.description",
          "descriptionEn": "Bigfoot cannot attack Robin Hood while The Jackalope is in play.\\nThe Jackalope cannot attack Robin Hood while any Outlaws are in play.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "InHidingNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "BigfootDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHidingLocBigfootRestrictAttackAbility",
                "ChaHidingLocBigfootUnrestrictAbility",
                "ChaHidingLocJackelopeRestrictAttackAbility",
                "ChaHidingLocJackelopeUnrestrictAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "RobinHoodDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "InHidingNormal",
          "gameID": "f817392d-f63d-43bf-b871-fef37d23f2ce",
          "descriptionKey": "challenge.inhiding.normal.description",
          "descriptionEn": "Bigfoot cannot attack Robin Hood while The Jackalope is in play.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "BigfootDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHidingLocBigfootRestrictAttackAbility",
                "ChaHidingLocBigfootUnrestrictAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "RobinHoodDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.princeofthieves.name",
      "slug": "princeofthieves",
      "nameEn": "Prince of Thieves",
      "nameZhOfficial": "",
      "flavorKey": "challenge.princeofthieves.flavor",
      "flavorEn": "Riches gathered unjustly deserve a new owner.",
      "flavorZhOfficial": "",
      "scenarioImage": "PrinceOfThieves",
      "battlefield": "Yukon",
      "order": 16,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "PrinceofThievesHeroic",
          "gameID": "a23b7e3c-6b23-4172-a325-358e43768e3e",
          "descriptionKey": "challenge.princeofthieves.heroic.description",
          "descriptionEn": "Whenever one of your fighters deals combat damage to an opposing fighter with greater health, your fighter gains 1 maximum health.\\nYour hero starts with 6 less health.\\nIf all your sidekicks are defeated, you lose the game.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "PrinceofThievesNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "RobinHoodDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaStealLocLifeDrainAbility",
                "ChaStealLocHealth7ModAbility",
                "ChaStealLocSidekickLossAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "BigfootDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaStealSidekickDamageModAbility",
                "ChaStealSidekickDefeatModAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "PrinceofThievesNormal",
          "gameID": "b95a490b-b054-48fd-9570-b5bead3eff9c",
          "descriptionKey": "challenge.princeofthieves.normal.description",
          "descriptionEn": "Whenever one of your fighters deals combat damage to an opposing fighter with greater health, your fighter gains 1 maximum health. Your hero starts with 3 less health.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "RobinHoodDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaStealLocLifeDrainAbility",
                "ChaStealLocHealth10ModAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "BigfootDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.theturning.name",
      "slug": "theturning",
      "nameEn": "The Turning",
      "nameZhOfficial": "",
      "flavorKey": "challenge.theturning.flavor",
      "flavorEn": "My revenge is just begun!",
      "flavorZhOfficial": "",
      "scenarioImage": "TheTurning",
      "battlefield": "BaskervilleManor",
      "order": 18,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "TheTurningHeroic",
          "gameID": "c799c49d-df28-467b-8a40-4119b59f8a90",
          "descriptionKey": "challenge.theturning.heroic.description",
          "descriptionEn": "Your opponent starts with your Sisters and they each start with 2 extra health. Whenever an enemy Sister is defeated, return it to the map under your control.\\nYou cannot win the game while your opponent controls any Sisters.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "TheTurningNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "DraculaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaTurningLocNoSidekicksAbility",
                "ChaTurningLocTurnAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "SherlockHolmesDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaOppLastFighterAbility",
                "ChaTurningOppSisterSidekickAbility",
                "ChaTurningOppBigSisterSidekickAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "TheTurningNormal",
          "gameID": "2ee53ddd-7583-4116-9c94-c86749ef8a26",
          "descriptionKey": "challenge.theturning.normal.description",
          "descriptionEn": "Your opponent starts with your Sisters. Whenever an enemy sister is defeated, return it to the map under your control.\\nYou cannot win the game while your opponent controls any Sisters.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "DraculaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaTurningLocNoSidekicksAbility",
                "ChaTurningLocTurnAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "JekyllAndHydeDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaOppLastFighterAbility",
                "ChaTurningOppSisterSidekickAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.coldcase.name",
      "slug": "coldcase",
      "nameEn": "Cold Case",
      "nameZhOfficial": "",
      "flavorKey": "challenge.coldcase.flavor",
      "flavorEn": "When you have eliminated the impossible, whatever remains must be the truth.",
      "flavorZhOfficial": "",
      "scenarioImage": "ColdCase",
      "battlefield": "Soho",
      "order": 20,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "ColdCaseHeroic",
          "gameID": "a0362fa6-178d-4c2b-a22d-16e02e90b51b",
          "descriptionKey": "challenge.coldcase.heroic.description",
          "descriptionEn": "Eight clues start on the map. At the end of your turn, if Dr. Watson is on a space with a Clue, collect it.\\nInvisible Man's health cannot be reduced below the number of uncollected Clues.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "ColdCaseNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "SherlockHolmesDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaColdPlaceCluesHeroicAbility",
                "ChaColdWatsonCollectClueAbility",
                "ChaColdWatsonDefeatAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "InvisibleManDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaColdOppMinHealthTokenCountAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "ColdCaseNormal",
          "gameID": "b0e3c5f0-39db-45d1-9735-fbd846af8257",
          "descriptionKey": "challenge.coldcase.normal.description",
          "descriptionEn": "Six clues start on the map. At the end of your turn, if Sherlock is on a space with a Clue, collect it.\\nDracula's health cannot be reduced below the number of uncollected Clues.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "SherlockHolmesDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaColdPlaceCluesNormalAbility",
                "ChaColdSherlockCollectClueAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "DraculaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaColdOppMinHealthTokenCountAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.vanishingpoint.name",
      "slug": "vanishingpoint",
      "nameEn": "Vanishing Point",
      "nameZhOfficial": "",
      "flavorKey": "challenge.vanishingpoint.flavor",
      "flavorEn": "I am invisible simply because people refuse to see me.",
      "flavorZhOfficial": "",
      "scenarioImage": "VanishingPoint",
      "battlefield": "Soho",
      "order": 22,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "VanishingPointHeroic",
          "gameID": "9a85346d-27a4-4dc6-a9c6-3de13fcdf6ea",
          "descriptionKey": "challenge.vanishingpoint.heroic.description",
          "descriptionEn": "You don't draw a card when you maneuver.\\nAt the end of your turn, if your hand is empty, draw 2 cards.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "VanishingPointNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "InvisibleManDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaVanishingLocManueverDrawRestrictAbility",
                "ChaVanishingLocHellbentHeroicDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "DraculaDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "VanishingPointNormal",
          "gameID": "39858cf7-c08c-4b19-9f89-34125437931d",
          "descriptionKey": "challenge.vanishingpoint.normal.description",
          "descriptionEn": "You don't draw a card when you maneuver.\\nAt the end of your turn, if your hand is empty, draw 4 cards.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "InvisibleManDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaVanishingLocManueverDrawRestrictAbility",
                "ChaVanishingLocHellbentNormalDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "JekyllAndHydeDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.methodsofmadness.name",
      "slug": "methodsofmadness",
      "nameEn": "Methods of Madness",
      "nameZhOfficial": "",
      "flavorKey": "challenge.methodsofmadness.flavor",
      "flavorEn": "Who says a gentleman can't fight from a distance?",
      "flavorZhOfficial": "",
      "scenarioImage": "MethodsOfMadness",
      "battlefield": "BaskervilleManor",
      "order": 24,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "MethodsofMadnessHeroic",
          "gameID": "199d1a52-6a60-4cd5-b0ca-e40144dad35b",
          "descriptionKey": "challenge.methodsofmadness.heroic.description",
          "descriptionEn": "Dr. Jekyll is ranged and his attacks get +1.\\nWhenever your hero takes combat damage, if it's less than 3, increase it to 3, then transform. Skip transforming on your next turn.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "MethodsofMadnessNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "JekyllAndHydeDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaMethodsLocJekyllRangeAbility",
                "ChaMethodsLocJekyllValueAbility",
                "ChaMethodsLocDamage3EnhanceAbility",
                "ChaMethodsLocDamageTransformAbility",
                "ChaMethodsLocDamageBlockBecomeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deck": "InvisibleManDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "MethodsofMadnessNormal",
          "gameID": "c03e170d-fb63-4586-8581-8a2cacb4a84f",
          "descriptionKey": "challenge.methodsofmadness.normal.description",
          "descriptionEn": "Dr. Jekyll is ranged and his attacks get +1.\\nWhenever Dr. Jekyll takes combat damage, if it's less than 2, increase it to 2, then transform. Skip transforming on your next turn.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deck": "JekyllAndHydeDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaMethodsLocJekyllRangeAbility",
                "ChaMethodsLocJekyllValueAbility",
                "ChaMethodsLocJekyllDamage2EnhanceAbility",
                "ChaMethodsLocDamageJekyllTransformAbility",
                "ChaMethodsLocDamageBlockBecomeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deck": "SherlockHolmesDeck",
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.castlesiege.name",
      "slug": "castlesiege",
      "nameEn": "Castle Siege",
      "nameZhOfficial": "",
      "flavorKey": "challenge.castlesiege.flavor",
      "flavorEn": "Where you stand determines who you become.",
      "flavorZhOfficial": "",
      "scenarioImage": "CastleSiege",
      "battlefield": "Marmoreal",
      "order": 30,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "CastleSiegeHeroic",
          "gameID": "2cee0720-b5ea-4239-8931-63be80929b65",
          "descriptionKey": "challenge.castlesiege.heroic.description",
          "descriptionEn": "At the end of each player's turn, they gain an effect based on their hero’s position:\\n► Courtyard – Recover 1 health (2 for opposing fighters)\\n► Castle Walls – Add +1 (+2 for opposing fighters) to the value of a random card in hand\\n► Outside – Draw a random scheme",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "CastleSiegeNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaCastleRecoverAbility",
                "ChaCastleValueAbility",
                "ChaCastleSchemeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaCastleOpp2ValueAbility",
                "ChaCastleOpp2RecoverAbility",
                "ChaCastleSchemeAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "CastleSiegeNormal",
          "gameID": "f2a23f93-1c1d-4478-a419-8fd51646b740",
          "descriptionKey": "challenge.castlesiege.normal.description",
          "descriptionEn": "At the end of each player's turn, they gain an effect based on their hero’s position:\\n► Courtyard – Recover 1 health\\n► Castle Walls – Add +1 to the value of a random card in hand\\n► Outside – Draw a random scheme",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaCastleRecoverAbility",
                "ChaCastleValueAbility",
                "ChaCastleSchemeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaCastleRecoverAbility",
                "ChaCastleValueAbility",
                "ChaCastleSchemeAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.saltandsoil.name",
      "slug": "saltandsoil",
      "nameEn": "Salt and Soil",
      "nameZhOfficial": "",
      "flavorKey": "challenge.saltandsoil.flavor",
      "flavorEn": "Land or sea? What will it be?",
      "flavorZhOfficial": "",
      "scenarioImage": "SaltAndSoil",
      "battlefield": "Sarpedon",
      "order": 32,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "SaltandSoilHeroic",
          "gameID": "7f46bc97-d917-4802-b29a-e0bd3329a5af",
          "descriptionKey": "challenge.saltandsoil.heroic.description",
          "descriptionEn": "► On the ship - attack cards get +1\\n► On land - defense cards get +1\\n► On a bridge - versatile cards get +1\\nYour hero only benefits from this if you have a sidekick in the same area, and vice versa.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "SaltandSoilNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaSaltLocTeamAttackCardBonusAbility",
                "ChaSaltLocTeamDefenseCardBonusAbility",
                "ChaSaltLocTeamVersatileCardBonusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaSaltAttackCardBonusAbility",
                "ChaSaltDefenseCardBonusAbility",
                "ChaSaltVersatileCardBonusAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "SaltandSoilNormal",
          "gameID": "5bd3f9ae-d823-4d16-a32f-43e894dccdb1",
          "descriptionKey": "challenge.saltandsoil.normal.description",
          "descriptionEn": "► On the ship, attack cards get +1\\n► On land - defense cards get +1\\n► On a bridge - versatile cards get +1",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaSaltAttackCardBonusAbility",
                "ChaSaltDefenseCardBonusAbility",
                "ChaSaltVersatileCardBonusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaSaltAttackCardBonusAbility",
                "ChaSaltDefenseCardBonusAbility",
                "ChaSaltVersatileCardBonusAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.bouncer.name",
      "slug": "bouncer",
      "nameEn": "Bouncer",
      "nameZhOfficial": "",
      "flavorKey": "challenge.bouncer.flavor",
      "flavorEn": "If you can’t behave, you’re out.",
      "flavorZhOfficial": "",
      "scenarioImage": "Bouncer",
      "battlefield": "Heorot",
      "order": 34,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "BouncerHeroic",
          "gameID": "7ff71b65-9a02-4b94-8678-03e9308b6a56",
          "descriptionKey": "challenge.bouncer.heroic.description",
          "descriptionEn": "Whenever you deal combat damage to a fighter inside the doors of Heorot, move them up to 3 spaces.\\nAt the end of your turn, your hero takes 1 damage for each opposing fighter inside the doors.\\nYour opponent starts with an extra sidekick.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "BouncerNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBouncerLocDamageAreaAbility",
                "ChaBouncerLocDamageMoveAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaExtra1SidekickAbility",
                "ChaBouncerApplyPositionModAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "BouncerNormal",
          "gameID": "a38a3820-f589-4de5-96da-be1c8960907d",
          "descriptionKey": "challenge.bouncer.normal.description",
          "descriptionEn": "Whenever you deal combat damage to a fighter inside the doors of Heorot, move them up to 3 spaces.\\nAt the end of your turn, your hero takes 1 damage for each opposing fighter inside the doors.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBouncerLocDamageAreaAbility",
                "ChaBouncerLocDamageMoveAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaBouncerApplyPositionModAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.hideandseek.name",
      "slug": "hideandseek",
      "nameEn": "Hide and Seek",
      "nameZhOfficial": "",
      "flavorKey": "challenge.hideandseek.flavor",
      "flavorEn": "Rest only comes when no one is watching.",
      "flavorZhOfficial": "",
      "scenarioImage": "HideAndSeek",
      "battlefield": "Yukon",
      "order": 36,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "HideandSeekHeroic",
          "gameID": "9ca96f34-ba89-4f50-9600-48909ced8b7c",
          "descriptionKey": "challenge.hideandseek.heroic.description",
          "descriptionEn": "At the end of your turn, if there are no enemy fighters in your hero’s zone, your hero recovers 1 health.\\nAt the end of your turn, your hero takes 2 damage for each opposing fighter in their zone.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "HideandSeekNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHideLocRecoverAbility",
                "ChaHideLocZoneDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "normal": {
          "scenarioName": "HideandSeekNormal",
          "gameID": "1e28a0ea-b60b-419f-be13-943a26a222d8",
          "descriptionKey": "challenge.hideandseek.normal.description",
          "descriptionEn": "At the end of your turn, if there are no enemy fighters in your hero’s zone, your hero recovers 1 health.\\nAt the end of your turn, your hero takes 1 damage for each adjacent opposing fighter.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHideLocRecoverAbility",
                "ChaHideLocDamageAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.barrageofarrows.name",
      "slug": "barrageofarrows",
      "nameEn": "Barrage of Arrows",
      "nameZhOfficial": "",
      "flavorKey": "challenge.barrageofarrows.flavor",
      "flavorEn": "May your quiver never empty.",
      "flavorZhOfficial": "",
      "scenarioImage": "BarrageOfArrows",
      "battlefield": "SherwoodForest",
      "order": 38,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "BarrageofArrowsHeroic",
          "gameID": "9715c854-18b3-4652-bf26-64cd2f726564",
          "descriptionKey": "challenge.barrageofarrows.heroic.description",
          "descriptionEn": "Whenever a player wins combat while attacking with a ranged fighter, they draw a card. You only do so if your fighter hasn't moved that turn.\\nOpposing fighters are ranged.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "BarrageofArrowsNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBarrageLocWinRangedDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaBarrageWinRangedDrawAbility",
                "ChaBarrageOppSetRangedAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "BarrageofArrowsNormal",
          "gameID": "405476fb-eaf1-400a-b4e8-85157e562239",
          "descriptionKey": "challenge.barrageofarrows.normal.description",
          "descriptionEn": "Whenever a player wins combat while attacking with a ranged fighter, they draw a card.\\nOpposing fighters are ranged.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaBarrageWinRangedDrawAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaBarrageWinRangedDrawAbility",
                "ChaBarrageOppSetRangedAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.hiddenknowledge.name",
      "slug": "hiddenknowledge",
      "nameEn": "Hidden Knowledge",
      "nameZhOfficial": "",
      "flavorKey": "challenge.hiddenknowledge.flavor",
      "flavorEn": "Only a clear mind reveals the passage’s secrets.",
      "flavorZhOfficial": "",
      "scenarioImage": "HiddenKnowledge",
      "battlefield": "BaskervilleManor",
      "order": 40,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "HiddenKnowledgeHeroic",
          "gameID": "35dd022f-5dfc-435b-bd42-32d0d6b372fc",
          "descriptionKey": "challenge.hiddenknowledge.heroic.description",
          "descriptionEn": "Whenever your hero moves through a secret passage, if you have 2 or fewer cards in hand, draw a scheme.\\nWhenever the enemy player's hero moves through a secret passage, they draw a scheme.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "HiddenKnowledgeNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHiddenPassageSchemeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaHiddenOppPassageSchemeAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "HiddenKnowledgeNormal",
          "gameID": "0cfd69cf-32ba-4ea9-980f-9140213424fc",
          "descriptionKey": "challenge.hiddenknowledge.normal.description",
          "descriptionEn": "Whenever a player's hero moves through a secret passage, if they have 2 or fewer cards in hand, they draw a scheme.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHiddenPassageSchemeAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaHiddenPassageSchemeAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.highground.name",
      "slug": "highground",
      "nameEn": "High Ground",
      "nameZhOfficial": "",
      "flavorKey": "challenge.highground.flavor",
      "flavorEn": "Below, you hope. Above, you decide.",
      "flavorZhOfficial": "",
      "scenarioImage": "HighGround",
      "battlefield": "Soho",
      "order": 42,
      "inApkBundle": true,
      "modes": {
        "heroic": {
          "scenarioName": "HighGroundHeroic",
          "gameID": "b8cc24d1-839b-477e-9ffd-764149d49fe8",
          "descriptionKey": "challenge.highground.heroic.description",
          "descriptionEn": "Whenever an attacker wins combat while on a rooftop, they deal +1 damage.\\nAt the end of your turn, your fighters on rooftops take 2 damage.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [
            "HighGroundNormal"
          ],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHighDamageEnhanceAbility",
                "ChaHighLoc2DamageAreaAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 2,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaHighDamageEnhanceAbility"
              ]
            }
          ]
        },
        "normal": {
          "scenarioName": "HighGroundNormal",
          "gameID": "3f9ae01b-4e74-41a5-8be2-2b5fc22c7a1b",
          "descriptionKey": "challenge.highground.normal.description",
          "descriptionEn": "Whenever an attacker wins combat while on a rooftop, they deal +1 damage.\\nAt the end of your turn, your fighters on rooftops take 1 damage.",
          "descriptionZhOfficial": "",
          "globalAbilityArchetypes": [],
          "prereqScenarios": [],
          "nextScenario": "",
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "team": "",
              "skin": "",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaHighDamageEnhanceAbility",
                "ChaHighLoc1DamageAreaAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "team": "",
              "skin": "",
              "turnOrder": 1,
              "abilityArchetypes": [
                "ChaHighDamageEnhanceAbility"
              ]
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.emptyyourmind.name",
      "slug": "emptyyourmind",
      "nameEn": "Empty Your Mind",
      "nameZhOfficial": "",
      "flavorKey": "challenge.emptyyourmind.flavor",
      "flavorEn": "Empty your mind. Be formless, shapeless like water.",
      "flavorZhOfficial": "",
      "scenarioImage": "EmptyYourMind",
      "battlefield": "TsingShanMonastery",
      "featuredHero": "BruceLee",
      "order": 101,
      "inApkBundle": false,
      "modes": {
        "normal": {
          "scenarioName": "EmptyYourMindNormal",
          "descriptionKey": "challenge.emptyyourmind.normal.description",
          "descriptionEn": "You only draw when you maneuver if your hand has 4 or fewer cards.\\nThe move value of your fighters gets +1.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaFlowLocLongTurnAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "heroic": {
          "scenarioName": "EmptyYourMindHeroic",
          "descriptionKey": "challenge.emptyyourmind.heroic.description",
          "descriptionEn": "You only draw when you maneuver if your hand has 2 or fewer cards.\\nThe move value of your fighters gets +2.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaFlowLocLongTurnAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.flowlikewater.name",
      "slug": "flowlikewater",
      "nameEn": "Flow Like Water",
      "nameZhOfficial": "",
      "flavorKey": "challenge.flowlikewater.flavor",
      "flavorEn": "Be like water making its way through cracks. Do not be assertive, but adjust to the object, and you shall find a way round or through it.",
      "flavorZhOfficial": "",
      "scenarioImage": "FlowLikeWater",
      "battlefield": "TsingShanMonastery",
      "featuredHero": "BruceLee",
      "order": 102,
      "inApkBundle": false,
      "modes": {
        "normal": {
          "scenarioName": "FlowLikeWaterNormal",
          "descriptionKey": "challenge.flowlikewater.normal.description",
          "descriptionEn": "Alternate between one and three action turns.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaFlowLocManeuverDrawRestrictOddAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "heroic": {
          "scenarioName": "FlowLikeWaterHeroic",
          "descriptionKey": "challenge.flowlikewater.heroic.description",
          "descriptionEn": "Alternate between one and three action turns.\\nDuring turns you start with one action, you don't draw a card when you maneuver.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaFlowLocManeuverDrawRestrictOddAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.ontheropes.name",
      "slug": "ontheropes",
      "nameEn": "On the Ropes",
      "nameZhOfficial": "",
      "flavorKey": "challenge.ontheropes.flavor",
      "flavorEn": "I make him punch, reaching, looking for something that ain’t there.",
      "flavorZhOfficial": "",
      "scenarioImage": "OnTheRopes",
      "battlefield": "ThrillaInManila",
      "featuredHero": "MuhammadAli",
      "order": 103,
      "inApkBundle": false,
      "modes": {
        "normal": {
          "scenarioName": "OnTheRopesNormal",
          "descriptionKey": "challenge.ontheropes.normal.description",
          "descriptionEn": "Whenever you lose combat, add +1 to the value of top card of your deck.\\nWhenever an opponent loses combat, they draw a card.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaRopeLocHealth8OppAttackBonusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "heroic": {
          "scenarioName": "OnTheRopesHeroic",
          "descriptionKey": "challenge.ontheropes.heroic.description",
          "descriptionEn": "Whenever you lose combat, add +1 to the value of the top card of your deck.\\nWhenever an opponent loses combat, they draw a card and add +1 to its value.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaRopeLocHealth8OppAttackBonusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    },
    {
      "categoryKey": "challenge.ropeadope.name",
      "slug": "ropeadope",
      "nameEn": "Rope-a-dope",
      "nameZhOfficial": "",
      "flavorKey": "challenge.ropeadope.flavor",
      "flavorEn": "Ain’t nothing wrong with going down. It’s staying down that’s wrong.",
      "flavorZhOfficial": "",
      "scenarioImage": "RopeADope",
      "battlefield": "ThrillaInManila",
      "featuredHero": "MuhammadAli",
      "order": 104,
      "inApkBundle": false,
      "modes": {
        "normal": {
          "scenarioName": "RopeADopeNormal",
          "descriptionKey": "challenge.ropeadope.normal.description",
          "descriptionEn": "While you have 10 health or more, your attacks get -1.\\nWhile you have 5 health or less, your attacks get +1.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaRopeLocHealth10AttackMalusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        },
        "heroic": {
          "scenarioName": "RopeADopeHeroic",
          "descriptionKey": "challenge.ropeadope.heroic.description",
          "descriptionEn": "While you have 8 health or more, your attacks get -1 and your opponent's attacks get +1.\\nWhile you have 3 health or less, your attacks get +2.",
          "globalAbilityArchetypes": [],
          "duelPlayers": [
            {
              "isHuman": true,
              "aiLevel": -1,
              "deckSelectionMode": "SelectOwned",
              "turnOrder": 0,
              "abilityArchetypes": [
                "ChaRopeLocHealth10AttackMalusAbility"
              ]
            },
            {
              "isHuman": false,
              "aiLevel": 1,
              "deckSelectionMode": "Auto",
              "turnOrder": 1,
              "abilityArchetypes": []
            }
          ]
        }
      }
    }
  ],
  "tutorialMatchInit": {
    "$schema": "../match/MatchInitData/DuelMatchInitData.schema.json",
    "gameID": "153f24b6-e6b5-4d72-b5b5-8554d7c86dc4",
    "scenarioName": "TutorialGame1",
    "gameType": "Tutorial",
    "Difficulty": "Heroic",
    "Category": "tutorial.game1.name",
    "Description": "tutorial.game1.description",
    "FlavorText": "tutorial.game1.flavor",
    "GamesToWin": 1,
    "forceGameOver": false,
    "Battlefield": "Sarpedon",
    "globalAbilityArchetypes": [],
    "OverrideSetupScript": "c8c040cd-e2c6-424a-8e2a-36384def3261",
    "OverrideTurnScript": "3d5c68fc-6a65-436f-849c-0f288e4ff3d9",
    "ClientConfig": {
      "minPlayers": 2,
      "maxPlayers": 2,
      "minHumanPlayers": 1,
      "maxHumanPlayers": 1,
      "defaultPlayerNames": [],
      "prereqScenarios": [],
      "ScenarioImage": "",
      "nextScenario": "",
      "allowSave": false,
      "Order": -1
    },
    "duelPlayers": [
      {
        "isHuman": true,
        "aiLevel": -1,
        "deck": "AliceDeck",
        "team": "",
        "skin": "",
        "turnOrder": 0,
        "abilityArchetypes": []
      },
      {
        "isHuman": false,
        "aiLevel": 0,
        "deck": "MedusaDeck",
        "team": "",
        "skin": "",
        "turnOrder": 1,
        "abilityArchetypes": []
      }
    ]
  },
  "tutorialLocKeys": {
    "ftt.doors.1": {
      "en": "<b>Doors</b> divide paths and break up movement. At any point during a maneuver action, a fighter may close an adjacent door for free, or spend 1 movement to open one.",
      "zhOfficial": ""
    },
    "ftt.doors.2": {
      "en": "Fighters can open and close doors <i>only</i> during a maneuver action, not during any other movement effect.",
      "zhOfficial": ""
    },
    "ftt.doors.3": {
      "en": "Closed doors block movement and attacks, eliminate adjacency, and break up zones.",
      "zhOfficial": ""
    },
    "ftt.doors.4": {
      "en": "Two spaces which would normally be in the same zone are treated as if they're in different zones if there is a closed door on the shortest path between them.",
      "zhOfficial": ""
    },
    "ftt.exhaust": {
      "en": "Be warned! Once your deck is out of cards, whenever you would draw a card, each of your fighters takes 2 damage from <b>exhaustion</b>!",
      "zhOfficial": ""
    },
    "ftt.hand.limit": {
      "en": "You have a hand limit of 7 cards. At the end of your turn, if you have 8 or more cards in your hand, you must discard down to 7.",
      "zhOfficial": ""
    },
    "ftt.lastsidekick": {
      "en": "Remember, even if your sidekick is defeated, their cards can still be used to BOOST your maneuvers.",
      "zhOfficial": ""
    },
    "ftt.secretpassage": {
      "en": "Secret passages are special spaces which are all considered to be adjacent to each other - but only for the purpose of movement.",
      "zhOfficial": ""
    },
    "tutorial.advanced.separator": {
      "en": "Advanced Tutorials",
      "zhOfficial": "高级教程"
    },
    "tutorial.label.actiontracker": {
      "en": "Action Tracker",
      "zhOfficial": ""
    },
    "tutorial.label.attack": {
      "en": "Attack",
      "zhOfficial": ""
    },
    "tutorial.label.boostvalue": {
      "en": "BOOST Value",
      "zhOfficial": ""
    },
    "tutorial.label.character": {
      "en": "Character",
      "zhOfficial": ""
    },
    "tutorial.label.maneuver": {
      "en": "Maneuver",
      "zhOfficial": ""
    },
    "tutorial.label.melee": {
      "en": "Melee",
      "zhOfficial": ""
    },
    "tutorial.label.movementvalue": {
      "en": "Movement Value",
      "zhOfficial": ""
    },
    "tutorial.label.ranged": {
      "en": "Ranged",
      "zhOfficial": ""
    },
    "tutorial.label.scheme": {
      "en": "Scheme",
      "zhOfficial": ""
    },
    "tutorial.label.value": {
      "en": "Value",
      "zhOfficial": ""
    },
    "tutorial.label.versatile": {
      "en": "Versatile",
      "zhOfficial": ""
    },
    "tutorial.setup2": {
      "en": "What a strange place I've found myself in. Jabberwock! Are you there?",
      "zhOfficial": ""
    },
    "tutorial.setup3": {
      "en": "I am never far. Nor are we alone here - look to the ruins.",
      "zhOfficial": ""
    },
    "tutorial.setup4": {
      "en": "What do we have here? A little girl and sssome kind of creature entering my territory? You'll regret this trespassss!",
      "zhOfficial": ""
    },
    "tutorial.setup5": {
      "en": "The people here are much less cheerful than where we're from.",
      "zhOfficial": ""
    },
    "tutorial.setup6": {
      "en": "Fighting them seems to be our only option.",
      "zhOfficial": ""
    },
    "tutorial.trigger.lose": {
      "en": "So close. You will be defeating your enemies in no time, I just know it. But you can always replay the tutorial if you like.",
      "zhOfficial": ""
    },
    "tutorial.trigger.maneuver": {
      "en": "Keep in mind that while your fighters can move through other friendly fighters, they can't move through enemies.",
      "zhOfficial": ""
    },
    "tutorial.trigger.medusa": {
      "en": "Medusa's hero ability can only hit fighters in her zone, so try to end your turn with us somewhere else!",
      "zhOfficial": ""
    },
    "tutorial.trigger.regroup": {
      "en": "<b>Regroup</b> is a good card for <i>you</i> to attack with because it will benefit from your hero ability.",
      "zhOfficial": ""
    },
    "tutorial.trigger.turn7.gamepad": {
      "en": "If you want more control over the camera, use <sprite name=\"RightStick\"> to pan the map and <sprite name=\"R2\"> and <sprite name=\"L2\"> to zoom in and out.",
      "zhOfficial": ""
    },
    "tutorial.trigger.turn7.mobile": {
      "en": "To adjust your zoom level, place two fingers on the screen and pinch them together or drag them apart. To pan the map, drag one finger.",
      "zhOfficial": ""
    },
    "tutorial.trigger.win": {
      "en": "Medusa's reign of terror is over. I knew you had it in you.",
      "zhOfficial": ""
    },
    "tutorial.turn1.1": {
      "en": "On each turn, you take two <b>actions</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn1.10": {
      "en": "Do not think I will fall so easily, beast!",
      "zhOfficial": ""
    },
    "tutorial.turn1.11": {
      "en": "During combat, the <b>value</b> of the attacking card is compared to the defending card.",
      "zhOfficial": ""
    },
    "tutorial.turn1.12": {
      "en": "If the attack value is greater, the defender takes <b>combat damage</b> equal to the difference!",
      "zhOfficial": ""
    },
    "tutorial.turn1.13": {
      "en": "[Angry Hiss]",
      "zhOfficial": ""
    },
    "tutorial.turn1.14": {
      "en": "The attacker <i>never</i> takes combat damage.",
      "zhOfficial": ""
    },
    "tutorial.turn1.15": {
      "en": "Some cards have effects that happen <b>after combat</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn1.16": {
      "en": "If both cards have effects which would happen at the same time, the defender goes first...",
      "zhOfficial": ""
    },
    "tutorial.turn1.17": {
      "en": "Which means I get to slither away before your little jaws snap again!",
      "zhOfficial": ""
    },
    "tutorial.turn1.18": {
      "en": "Since the snake woman is no longer <b>adjacent</b> to me, my after combat effect does nothing.",
      "zhOfficial": ""
    },
    "tutorial.turn1.19": {
      "en": "That was two actions - a maneuver and an attack. End your turn and see how our foe responds.",
      "zhOfficial": ""
    },
    "tutorial.turn1.2": {
      "en": "One of the available actions is <b>maneuver</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn1.3": {
      "en": "The first thing that happens when you maneuver is you draw a card. This is your main way to gain new cards, which will give you more options.",
      "zhOfficial": ""
    },
    "tutorial.turn1.4": {
      "en": "Next, each of your fighters can move a number of spaces up to your <b>movement value</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn1.5": {
      "en": "Move me forward so I can take a bite of them!",
      "zhOfficial": ""
    },
    "tutorial.turn1.6": {
      "en": "I'm right behind you!",
      "zhOfficial": ""
    },
    "tutorial.turn1.7": {
      "en": "The second type of action is <b>attacking</b>. Drag <b>Jaws that Bite</b> onto Medusa.",
      "zhOfficial": ""
    },
    "tutorial.turn1.8": {
      "en": "<b>Jaws That Bite</b> is an <b>attack card</b>. Its <b>character</b> is Jabberwock, meaning it can only be used by me.",
      "zhOfficial": ""
    },
    "tutorial.turn1.9": {
      "en": "The fighter who was attacked can play a card to <b>defend</b>, but they don't get to see your card until they decide.",
      "zhOfficial": ""
    },
    "tutorial.turn2.1": {
      "en": "My chance to attack! You and your little dog might be dangerous up close with your <sprite name=\"Melee\"> <b>melee</b> attacks, but my <sprite name=\"Ranged\"> <b>ranged</b> attacks can hit anyone in my <b>zone</b>!",
      "zhOfficial": ""
    },
    "tutorial.turn2.10": {
      "en": "That's right! Get out of my temple!",
      "zhOfficial": ""
    },
    "tutorial.turn2.2": {
      "en": "Spaces are considered to be in the same zone if they share a color, like this purple zone.",
      "zhOfficial": ""
    },
    "tutorial.turn2.3": {
      "en": "Spaces can even be part of more than one zone.",
      "zhOfficial": ""
    },
    "tutorial.turn2.4": {
      "en": "If she can defend, so can I! Jabberwock, what card should I play?",
      "zhOfficial": ""
    },
    "tutorial.turn2.4.b.gamepad": {
      "en": "You can press <sprite name=\"Y\"> on a card to review it in more detail. Do so now to <b>Feint</b> then press <sprite name=\"Y\"> again to dismiss it. ",
      "zhOfficial": ""
    },
    "tutorial.turn2.4.b.mobile": {
      "en": "You can hold your finger on a card to review it in more detail. Do so now to <b>Feint</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn2.5": {
      "en": "<b>Feint</b> is a <b>versatile</b> card, meaning it can be played to attack <i>or</i> defend. Try it.",
      "zhOfficial": ""
    },
    "tutorial.turn2.6": {
      "en": "You can also double-click a card to play it.",
      "zhOfficial": ""
    },
    "tutorial.turn2.7": {
      "en": "Some cards can have an <b>immediate effect</b> on combat. <b>Feint</b> <b>cancels</b> all of the text on your opponent's card.",
      "zhOfficial": ""
    },
    "tutorial.turn2.8": {
      "en": "Meddlesome child!",
      "zhOfficial": ""
    },
    "tutorial.turn2.9": {
      "en": "Ouch! I still took 1 damage from her attack!",
      "zhOfficial": ""
    },
    "tutorial.turn3.1": {
      "en": "Time to get serious. There's one more type of action besides attack and maneuver: <b>scheme</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn3.10": {
      "en": "The Harpy only has 1 <b>health</b>, so your attack <b>defeats</b> it!",
      "zhOfficial": ""
    },
    "tutorial.turn3.11": {
      "en": "You've cleared a path. Use your card's after combat effect to close the distance!",
      "zhOfficial": ""
    },
    "tutorial.turn3.12": {
      "en": "That's two actions. End your turn.",
      "zhOfficial": ""
    },
    "tutorial.turn3.2": {
      "en": "Schemes have an effect when you play them, then are discarded. Play <b>Drink Me</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn3.3": {
      "en": "Whoa, I'm big now!",
      "zhOfficial": ""
    },
    "tutorial.turn3.4": {
      "en": "<b>Drink Me</b> has two effects: you draw two cards and you <b>change size</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn3.5": {
      "en": "Changing size is your special <b>hero ability</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn3.5.gamepad": {
      "en": "Changing size is your special <b>hero ability</b>. To view your hero info, press <sprite name=\"LB\">.",
      "zhOfficial": ""
    },
    "tutorial.turn3.6": {
      "en": "While you're Small, your defense cards get +1. While you're Big, your attack cards get +2.",
      "zhOfficial": ""
    },
    "tutorial.turn3.7": {
      "en": "Since you started Small, changing size made you Big!",
      "zhOfficial": ""
    },
    "tutorial.turn3.8": {
      "en": "Now I'm ready to fight!",
      "zhOfficial": ""
    },
    "tutorial.turn3.9": {
      "en": "You won't trick me into wasting my resources! I won't play a defense card this time.",
      "zhOfficial": ""
    },
    "tutorial.turn4.1": {
      "en": "You aren't the only one with a special ability, interloper! I can fell my enemies with a glance!",
      "zhOfficial": ""
    },
    "tutorial.turn4.2": {
      "en": "Ow. Unlike an attack, you can't defend against a hero ability.",
      "zhOfficial": ""
    },
    "tutorial.turn4.3": {
      "en": "Harpies! Give that mangey... whatever it is, a taste of your claws!",
      "zhOfficial": ""
    },
    "tutorial.turn4.4": {
      "en": "I still have 7 health, so conserve your cards for now. Press <b>pass</b> to choose not to defend.",
      "zhOfficial": ""
    },
    "tutorial.turn4.5": {
      "en": "Her card effect is forcing me to discard!",
      "zhOfficial": ""
    },
    "tutorial.turn4.6": {
      "en": "I'll get rid of <b>Looking Glass</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn4.7": {
      "en": "Now get away from me! You can deal with my Harpies instead.",
      "zhOfficial": ""
    },
    "tutorial.turn5.1": {
      "en": "Now what? She's too far away for me to reach!",
      "zhOfficial": ""
    },
    "tutorial.turn5.10": {
      "en": "Argh! At least you have to discard again.",
      "zhOfficial": ""
    },
    "tutorial.turn5.11": {
      "en": "Discard a card, then end your turn.",
      "zhOfficial": ""
    },
    "tutorial.turn5.2": {
      "en": "Fret not. While maneuvering, you can discard any card to temporarily increase your movement value by its <b>BOOST value</b>.",
      "zhOfficial": ""
    },
    "tutorial.turn5.3": {
      "en": "Maneuver, then discard <b>Skirmish</b> to <b>BOOST</b> your movement value by 1.",
      "zhOfficial": ""
    },
    "tutorial.turn5.4": {
      "en": "Now I've got her!",
      "zhOfficial": ""
    },
    "tutorial.turn5.5": {
      "en": "Do you see any cards that would be good to play now?",
      "zhOfficial": ""
    },
    "tutorial.turn5.6": {
      "en": "This one will hit extra hard since I've moved this turn.",
      "zhOfficial": ""
    },
    "tutorial.turn5.7": {
      "en": "[Screeching]",
      "zhOfficial": ""
    },
    "tutorial.turn5.8": {
      "en": "That's right! <b>During combat</b> effects happen <i>before</i> damage is dealt.",
      "zhOfficial": ""
    },
    "tutorial.turn5.9": {
      "en": "This one increases your card's value to 5 - enough to win combat!",
      "zhOfficial": ""
    },
    "tutorial.turn6.1": {
      "en": "Enough of this! Harpies, surround her!",
      "zhOfficial": ""
    },
    "tutorial.turn6.3": {
      "en": "Taste my power!",
      "zhOfficial": ""
    },
    "tutorial.turn6.4": {
      "en": "I've got a bad feeling about this attack.",
      "zhOfficial": ""
    },
    "tutorial.turn6.5": {
      "en": "Some effects only happen if the fighter who used them <b>won</b> the combat.",
      "zhOfficial": ""
    },
    "tutorial.turn6.6": {
      "en": "The winner of combat is determined by combat damage. The attacker wins if they deal at least 1 to the defender, and the defender wins if they take none.",
      "zhOfficial": ""
    },
    "tutorial.turn6.7": {
      "en": "Good thing we defended. That would have hurt!",
      "zhOfficial": ""
    },
    "tutorial.turn6.8": {
      "en": "From here on out, you take the reins. Reduce Medusa's health to 0 to defeat her and win the battle!",
      "zhOfficial": ""
    },
    "tutorial.turn6.9": {
      "en": "You don't need to defeat her <b>sidekicks</b> to win - although you may find it useful to get rid of them.",
      "zhOfficial": ""
    }
  },
  "tutorialStateEnums": {
    "TutorialMedusaStates": "namespace duel.canis.data.Tutorials.Scripts;\n\npublic enum TutorialMedusaStates : int\n{\n\tSay = 0,\n}\n\n",
    "TutorialMobileStates": "namespace duel.canis.data.Tutorials.Scripts;\n\npublic enum TutorialMobileStates : int\n{\n\tSay = 0,\n}\n\n",
    "TutorialRegroupStates": "namespace duel.canis.data.Tutorials.Scripts;\n\npublic enum TutorialRegroupStates : int\n{\n\tEmitFTT = 0,\n}\n\n",
    "TutorialSetupStates": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialSetupStates : int\n{\n\tHideOpponentInfo = 0,\n\tEmitSerializedGameState = 1,\n\tChooseHero = 2,\n\tShuffleHumanDeck = 3,\n\tShuffleAIDeck = 4,\n\tStackHumanDeck = 5,\n\tStackAIDeckTop = 6,\n\tStackAIDeckBottom = 7,\n\tDisableUndo = 8,\n\tSetStartingPlayer = 9,\n\tHideActionTracker = 10,\n\tHidePlayerHUDGamepad = 11,\n\tHideOpponentActionTracker = 12,\n\tDrawStartingHands = 13,\n\tMoveCameraToHumanStartingSpace = 14,\n\tPlaceHumanHero = 15,\n\tChangeAliceSize = 16,\n\tSaySetup2 = 17,\n\tPlaceHumanSidekick = 18,\n\tHideSetup2 = 19,\n\tSaySetup3 = 20,\n\tCompleteHumanPlayerSetup = 21,\n\tMoveCameraToAIStartingSpace = 22,\n\tPlaceAIHero = 23,\n\tPlaceAISidekick1 = 24,\n\tPlaceAISidekick2 = 25,\n\tPlaceAISidekick3 = 26,\n\tShowOpponentInfo = 27,\n\tShowPlayerHUDGamepad = 28,\n\tShowOpponentActionTracker = 29,\n\tSaySetup4 = 30,\n\tMoveCameraToPlaymat = 31,\n\tSaySetup5 = 32,\n\tSaySetup6 = 33,\n\tCompleteAIPlayerSetup = 34,\n\tCompleteSetup = 35,\n}\n\n",
    "TutorialTurn1States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn1States : int\n{\n\tSetTurn2Script = 0,\n\tBeginTurn = 1,\n\tShowActionTrack = 2,\n\tHighlightActionTrackerDoinker = 3,\n\tHighlightActionTrackerLabel = 4,\n\tSay1 = 5,\n\tHideHighlightActionTrackerDoinker = 6,\n\tHideHighlightActionTrackerLabel = 7,\n\tSay2 = 8,\n\tHighlightManeuverLabel = 9,\n\tInitiateManeuver = 10,\n\tHideSay2 = 11,\n\tHideHighlightManeuverLabel = 12,\n\tManeuverDraw = 13,\n\tSay3 = 14,\n\tHighlightMovementValueHighlightBox = 15,\n\tHighlightMovementValueLabel = 16,\n\tSay4 = 17,\n\tHideHighlightMovementValueHighlightBox = 18,\n\tHideHighlightMovementValueLabel = 19,\n\tInitializeManeuver = 20,\n\tSay5 = 21,\n\tSelectJabberwockToManeuver = 22,\n\tSelectJabberwockManeuverSpace = 23,\n\tHideSay5 = 24,\n\tSay6 = 25,\n\tSelectAliceToManeuver = 26,\n\tSelectAliceManeuverSpace = 27,\n\tHighlightConfirmButtonDoinker = 28,\n\tConfirmManeuver = 29,\n\tHideSay6 = 30,\n\tHideHighlightConfirmButtonDoinker = 31,\n\tCompleteManeuver = 32,\n\tCompleteManeuverAction = 33,\n\tSay7 = 34,\n\tInitiateAttack = 35,\n\tHideSay7 = 36,\n\tSetAttacker = 37,\n\tShowCombatStinger = 38,\n\tStageAttackCard = 39,\n\tFirePostAttackEvent = 40,\n\tBeginCombat = 41,\n\tHighlightAttackValueHighlightBox = 42,\n\tHighlightAttackValueLabel = 43,\n\tHighlightAttackerHighlightBox = 44,\n\tHighlightAttackerLabel = 45,\n\tSay8 = 46,\n\tHideHighlightAttackValueHighlightBox = 47,\n\tHideHighlightAttackValueLabel = 48,\n\tHideHighlightAttackerHighlightBox = 49,\n\tHideHighlightAttackerLabel = 50,\n\tSay9 = 51,\n\tChangeToDefenseCombatStep = 52,\n\tResolveDefense = 53,\n\tRevealAttackCards = 54,\n\tSay10 = 55,\n\tChangeToDefenderImmediate = 56,\n\tChangeToAttackerImmediate = 57,\n\tChangeToDefenderDuring = 58,\n\tChangeToAttackerDuring = 59,\n\tHighlightCombatAttackerValueHighlightBox = 60,\n\tHighlightCombatAttackerValueLabel = 61,\n\tHighlightCombatDefenderValueHighlightBox = 62,\n\tHighlightCombatDefenderValueLabel = 63,\n\tSay11 = 64,\n\tHideHighlightCombatAttackerValueHighlightBox = 65,\n\tHideHighlightCombatAttackerValueLabel = 66,\n\tHideHighlightCombatDefenderValueHighlightBox = 67,\n\tHideHighlightCombatDefenderValueLabel = 68,\n\tSay12 = 69,\n\tDealCombatDamage = 70,\n\tSay14 = 71,\n\tHighlightAttackCardAfterCombat = 72,\n\tHighlightDefenseCardAfterCombat = 73,\n\tSay15 = 74,\n\tHideHighlightAttackCardAfterCombat = 75,\n\tSay16 = 76,\n\tSay17 = 77,\n\tHideHighlightDefenseCardAfterCombat = 78,\n\tChangeToDefenderAfterStep = 79,\n\tMoveCameraToSpace = 80,\n\tDashInitializeMove = 81,\n\tDashSetFighter = 82,\n\tDashMoveToSpace = 83,\n\tDashCompleteMove = 84,\n\tHighlightAttackCardAfterCombatFail = 85,\n\tSay18 = 86,\n\tHideHighlightAttackCardAfterCombatFail = 87,\n\tCleanupCombat = 88,\n\tCompleteCombat = 89,\n\tCompleteTurn = 90,\n\tSay19 = 91,\n\tHighlightEndTurnDoinker = 92,\n\tEndTurnConfirmation = 93,\n\tHideSay19 = 94,\n\tHideHighlightEndTurnDoinker = 95,\n\tCleanupTurn = 96,\n}\n\n",
    "TutorialTurn2States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn2States : int\n{\n\tSetTurn3Script = 0,\n\tBeginTurn = 1,\n\tHighlightAliceMeleeHighlightBox = 2,\n\tHighlightAliceMeleeLabel = 3,\n\tHighlightJabberwockMeleeHighlightBox = 4,\n\tHighlightJabberwockMeleeLabel = 5,\n\tHighlightMedusaRangedHighlightBox = 6,\n\tHighlightMedusaRangedLabel = 7,\n\tSay1 = 8,\n\tHideHighlightAliceMeleeHighlightBox = 9,\n\tHideHighlightAliceMeleeLabel = 10,\n\tHideHighlightJabberwockMeleeHighlightBox = 11,\n\tHideHighlightJabberwockMeleeLabel = 12,\n\tHideHighlightMedusaRangedHighlightBox = 13,\n\tHideHighlightMedusaRangedLabel = 14,\n\tHighlightPurpleZone = 15,\n\tSay2 = 16,\n\tHideHighlightPurpleZone = 17,\n\tHighlightMultiZones = 18,\n\tSay3 = 19,\n\tHideHighlightMultiZones = 20,\n\tInitiateAttack = 21,\n\tSetMedusaAttacker = 22,\n\tShowAttackStinger = 23,\n\tStageSnipe = 24,\n\tBeginCombat = 25,\n\tSay4 = 26,\n\tHintFeintMobile = 27,\n\tShowMoZFeintMobile = 28,\n\tSay4Mobile = 29,\n\tCallToMoZFeintMobile = 30,\n\tHideSay4Mobile = 31,\n\tHideMoZFeintMobile = 32,\n\tHideHintFeintMobile = 33,\n\tHighlightVersatileIconHighlightBox = 34,\n\tHighlightVersatileIconLabel = 35,\n\tSay5 = 36,\n\tChangeToDefenseCombatStep = 37,\n\tResolveDefender = 38,\n\tHideHighlightVersatileIconHighlightBox = 39,\n\tHideHighlightVersatileIconLabel = 40,\n\tHideSay5 = 41,\n\tSay6 = 42,\n\tRevealCombatCards = 43,\n\tHighlightImmediateEffect = 44,\n\tSay7 = 45,\n\tHideHighlightImmediateEffect = 46,\n\tChangeToDefenderImmediate = 47,\n\tResolveDefenderImmediate = 48,\n\tSay8 = 49,\n\tChangeToAttackerImmediate = 50,\n\tChangeToDefenderDuring = 51,\n\tChangeToAttackerDuring = 52,\n\tDealCombatDamage = 53,\n\tSay9 = 54,\n\tSay10 = 55,\n\tCleanupCombat = 56,\n\tCompleteCombatAction = 57,\n\tInitiateManeuver = 58,\n\tDrawForManeuver = 59,\n\tUpdateManeuver = 60,\n\tSelectHarpy1 = 61,\n\tMoveHarpy1 = 62,\n\tSelectHarpy2 = 63,\n\tMoveHarpy2 = 64,\n\tSelectHarpy3 = 65,\n\tMoveHarpy3 = 66,\n\tCompleteManeuver = 67,\n\tCompleteManeuverAction = 68,\n\tCompleteTurn = 69,\n\tCleanupTurn = 70,\n}\n\n",
    "TutorialTurn3States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn3States : int\n{\n\tSetTurn4Script = 0,\n\tBeginTurn = 1,\n\tHintDrinkMe = 2,\n\tHighlightCardIconHighlightBox = 3,\n\tHighlightCardIconLabel = 4,\n\tSay1 = 5,\n\tHideDrinkMe = 6,\n\tHideHighlightCardIconHighlightBox = 7,\n\tHideHighlightCardIconLabel = 8,\n\tSay2 = 9,\n\tInitiateScheme = 10,\n\tHideSay2 = 11,\n\tResolveScheme = 12,\n\tCompleteScheme = 13,\n\tHintAlice = 14,\n\tSay3 = 15,\n\tSay4 = 16,\n\tHideHintAlice = 17,\n\tSay5 = 18,\n\tHighlightHeroInfoDoinker = 19,\n\tHintHeroInfo = 20,\n\tCallToHeroInfo = 21,\n\tHideSay5 = 22,\n\tHideHighlightHeroInfoDoinker = 23,\n\tHideHintHeroInfo = 24,\n\tHighlightHeroAbilityHighlightBox = 25,\n\tSay6 = 26,\n\tHideHighlightHeroAbilityHighlightBox = 27,\n\tSay7 = 28,\n\tInvokeCloseHeroInfo = 29,\n\tSay8 = 30,\n\tInitiateAttack = 31,\n\tHideSay8 = 32,\n\tSetAttacker = 33,\n\tShowCombatStinger = 34,\n\tStageAttackCard = 35,\n\tFirePostAttackEvent = 36,\n\tBeginCombat = 37,\n\tSay9 = 38,\n\tChangeToDefenseCombatStep = 39,\n\tRevealAttackCards = 40,\n\tChangeToDefenderImmediate = 41,\n\tChangeToAttackerImmediate = 42,\n\tChangeToDefenderDuring = 43,\n\tChangeToAttackerDuring = 44,\n\tSay10 = 45,\n\tDealCombatDamage = 46,\n\tChangeToAttackerAfter = 47,\n\tImLateImLateChangeAliceSize = 48,\n\tSay11 = 49,\n\tImLateImLateShowEffectSource = 50,\n\tImLateImLateInitializeMove = 51,\n\tImLateImLateSetFighter = 52,\n\tImLateImLateMoveToSpace = 53,\n\tHideSay11 = 54,\n\tImLateImLateCompleteMove = 55,\n\tImLateImLateShowModal = 56,\n\tCleanupCombat = 57,\n\tCompleteCombat = 58,\n\tCompleteTurn = 59,\n\tSay12 = 60,\n\tHighlightEndTurnDoinker = 61,\n\tEndTurnConfirmation = 62,\n\tHideSay12 = 63,\n\tHideHighlightEndTurnDoinker = 64,\n\tCleanupTurn = 65,\n}\n\n",
    "TutorialTurn4States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn4States : int\n{\n\tSetTurn4Script = 0,\n\tSay1 = 1,\n\tBeginTurn = 2,\n\tSay2 = 3,\n\tSay3 = 4,\n\tInitiateAttack = 5,\n\tSetHarpyAttacker = 6,\n\tShowAttackStinger = 7,\n\tStageClutchingClaws = 8,\n\tBeginCombat = 9,\n\tSay4 = 10,\n\tChangeToDefenseCombatStep = 11,\n\tHighlightDoinkerPass = 12,\n\tResolveDefender = 13,\n\tHideSay4 = 14,\n\tHideHighlightDoinkerPass = 15,\n\tRevealCombatCards = 16,\n\tChangeToDefenderImmediate = 17,\n\tChangeToAttackerImmediate = 18,\n\tChangeToDefenderDuring = 19,\n\tChangeToAttackerDuring = 20,\n\tDealCombatDamage = 21,\n\tChangeToDefenderAfter = 22,\n\tChangeToAttackerAfter = 23,\n\tCombatModalShowAbilitySource = 24,\n\tHighlightAfterEffect = 25,\n\tSay5 = 26,\n\tHideHighlightAfterEffect = 27,\n\tSay6 = 28,\n\tClutchingClawsDiscard = 29,\n\tHideSay6 = 30,\n\tCombatModalShow = 31,\n\tCleanupCombat = 32,\n\tCompleteCombat = 33,\n\tSay7 = 34,\n\tInitiateManeuver = 35,\n\tDrawForManeuver = 36,\n\tUpdateManeuver = 37,\n\tSelectMedusa = 38,\n\tMoveMedusa = 39,\n\tSelectHarpy = 40,\n\tMoveHarpy = 41,\n\tCompleteManeuver = 42,\n\tCompleteManeuverAction = 43,\n\tCompleteTurn = 44,\n\tCleanupTurn = 45,\n}\n\n",
    "TutorialTurn5States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn5States : int\n{\n\tSetTurn6Script = 0,\n\tBeginTurn = 1,\n\tSay1 = 2,\n\tMoZSkirmish = 3,\n\tHighlightSkirmishBoostHighlightBox = 4,\n\tHighlightSkirmishBoostLabel = 5,\n\tSay2 = 6,\n\tHideMoZSkirmish = 7,\n\tHideHighlightSkirmishBoostHighlightBox = 8,\n\tHideHighlightSkirmishBoostLabel = 9,\n\tSay3 = 10,\n\tInitiateManeuver = 11,\n\tManeuverDraw = 12,\n\tInitializeManeuverMove = 13,\n\tBoostManeuver = 14,\n\tHideSay3 = 15,\n\tSay4 = 16,\n\tSelectAliceToManeuver = 17,\n\tSelectAliceManeuverSpace = 18,\n\tHighlightConfirmDoinker = 19,\n\tConfirmManeuver = 20,\n\tHideSay4 = 21,\n\tHideHighlightConfirmDoinker = 22,\n\tCompleteManeuver = 23,\n\tCompleteManeuverAction = 24,\n\tInstallChooseMomentousShiftClientEvent = 25,\n\tInstallChooseMomentousShiftTargetClientEvent = 26,\n\tInitiateCombat = 27,\n\tHideClientEventMessages = 28,\n\tHideInstallChooseMomentousShiftClientEvent = 29,\n\tHideInstallChooseMomentousShiftTargetClientEvent = 30,\n\tSetAliceAttacker = 31,\n\tShowCombatStinger = 32,\n\tStageAttackCard = 33,\n\tFirePostAttackEvent = 34,\n\tBeginCombat = 35,\n\tChangeToDefenseCombatStep = 36,\n\tResolveDefender = 37,\n\tRevealCombatCards = 38,\n\tChangeToDefenderImmediate = 39,\n\tChangeToAttackerImmediate = 40,\n\tChangeToDefenderDuring = 41,\n\tHighlightAttackDuringCombatText = 42,\n\tSay8 = 43,\n\tHideHighlightAttackDuringCombatText = 44,\n\tChangeToAttackerDuring = 45,\n\tResolveAttackerDuring = 46,\n\tSay9 = 47,\n\tDealCombatDamage = 48,\n\tCombatModalShowAbilitySource = 49,\n\tHighlightDefenseAfterCombatText = 50,\n\tSay10 = 51,\n\tHideHighlightDefenseAfterCombatText = 52,\n\tSay11 = 53,\n\tChangeToDefenderAfter = 54,\n\tResolveDefenderDuring = 55,\n\tCombatModalShow = 56,\n\tCleanupCombat = 57,\n\tCompleteCombatAction = 58,\n\tCompleteTurn = 59,\n\tHighlightConfirmDoinker2 = 60,\n\tEndTurnConfirmation = 61,\n\tHideSay11 = 62,\n\tHideHighlightConfirmDoinker2 = 63,\n\tCleanupTurn = 64,\n}\n\n",
    "TutorialTurn6States": "namespace duel.canis.data.Tutorials;\n\npublic enum TutorialTurn6States : int\n{\n\tSetStandardPlayerTurnScript = 0,\n\tBeginTurn = 1,\n\tSay1 = 2,\n\tInitiateScheme = 3,\n\tPlayWingedFrenzy = 4,\n\tWingedFrenzyInitializeMove = 5,\n\tWingedFrenzySelectMedusa = 6,\n\tWingedFrenzySelectMedusaSpace = 7,\n\tWingedFrenzySelectHarpy = 8,\n\tWingedFrenzySelectHarpySpace = 9,\n\tWingedFrenzyCompleteMove = 10,\n\tResurrectDefeatedHarpy = 11,\n\tCompleteScheme = 12,\n\tCompleteSchemeAction = 13,\n\tSay3 = 14,\n\tInitiateAttack = 15,\n\tSetMedusaAttacker = 16,\n\tShowAttackStinger = 17,\n\tStageGazeOfStone = 18,\n\tBeginCombat = 19,\n\tSay4 = 20,\n\tChangeToDefenseCombatStep = 21,\n\tResolveDefender = 22,\n\tHideSay4 = 23,\n\tRevealCombatCards = 24,\n\tChangeToDefenderImmediate = 25,\n\tChangeToAttackerImmediate = 26,\n\tChangeToDefenderDuring = 27,\n\tResolveDefenderDuring = 28,\n\tChangeToAttackerDuring = 29,\n\tDealCombatDamage = 30,\n\tChangeToDefenderAfter = 31,\n\tChangeToAttackerAfter = 32,\n\tCombatModalShowAbilitySource = 33,\n\tHighlightAfterEffect = 34,\n\tSay5 = 35,\n\tSay6 = 36,\n\tSay7 = 37,\n\tHideHighlightAfterEffect = 38,\n\tCombatModalShow = 39,\n\tCleanupCombat = 40,\n\tCompleteCombat = 41,\n\tSay8 = 42,\n\tHintSidekicks = 43,\n\tSay9 = 44,\n\tHideHintSidekicks = 45,\n\tCompleteTurn = 46,\n\tCleanupTurn = 47,\n\tEnableUndo = 48,\n\tInstallFirstTimeTriggers = 49,\n}\n\n"
  }
};
