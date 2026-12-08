import decksData from './decks.json';
import entitiesData from './entities.json';
import cardAttributesData from './card-attributes.json';
import marmorealData from './marmoreal.json';
import boardGraphsData from './board-graphs.json';
import boardDoorsData from './board-doors.json';
import boardPassagesData from './board-passages.json';
import boardLayoutsData from './board-layouts.json';
import phaseStatesData from './phase-states.json';
import effectCoverageData from './effect-coverage.json';
import heroAbilityCoverageData from './hero-ability-coverage.json';
import { buildGameData } from '../domain/engine/engine/game-data.mjs';

const gameData = buildGameData({
    decksData, entitiesData, cardAttributesData, marmorealData,
    boardGraphsData, boardDoorsData, boardPassagesData, boardLayoutsData,
    phaseStatesData, effectCoverageData, heroAbilityCoverageData,
});

/** 同步返回进程内共享的静态规则数据。 */
export function loadGameData() {
    return gameData;
}
