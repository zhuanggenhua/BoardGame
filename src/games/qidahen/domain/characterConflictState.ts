import { applyQidahenCharacterJudgement, getQidahenCharacterJudgementOutcome, type QidahenCharacterOutcome } from './characterJudgement';
import type { QidahenCore } from './types';

const JIN_BEILE_CHARACTER_IDS = new Set([
    'jin-daisan',
    'jin-amin',
    'jin-manggultai',
    'jin-huangtaiji',
]);

export const resolveMingCharacterConflict = (
    factions: QidahenCore['factions'],
): { factions: QidahenCore['factions']; removedMaoWenlong: boolean } => {
    const hasMaoWenlong = factions.ming.characters.some((character) => character.id === 'ming-mao-wenlong' && character.inPlay);
    const hasYuanChonghuan = factions.ming.characters.some((character) => character.id === 'ming-yuan-chonghuan' && character.inPlay);
    if (!hasMaoWenlong || !hasYuanChonghuan) {
        return { factions, removedMaoWenlong: false };
    }

    return {
        factions: {
            ...factions,
            ming: {
                ...factions.ming,
                characters: factions.ming.characters.map((character) => (
                    character.id === 'ming-mao-wenlong'
                        ? { ...character, inPlay: false, removedFromGame: true, defeatMarkers: 0 }
                        : character
                )),
            },
        },
        removedMaoWenlong: true,
    };
};

export function contestedBeile(core:QidahenCore) {
    const court=core.factions.jin.characters.filter(c=>c.inPlay);
    if(court.some(c=>c.id==='jin-nurhaci')) return [];
    const leaders=court.filter(c=>JIN_BEILE_CHARACTER_IDS.has(c.id));
    return leaders.length>1?leaders:[];
}

export function stageBeile(core:QidahenCore):QidahenCore {
    if(core.fieldOrder || core.scenarioVote || core.factionSelection || core.pendingScenarioCharacterChoices.length
        || core.pendingScenarioArmamentChoices.length || !contestedBeile(core).length) return core;
    return {...core,fieldOrder:{kind:'beile',actor:'jin'}};
}

export function resolveBeile(core:QidahenCore,keep:string,dice:{d:(sides:number)=>number}):QidahenCore {
    let next=core;
    for(const character of contestedBeile(core)) {
        if(character.id===keep) continue;
        const check=character.id==='jin-amin'||character.id==='jin-manggultai';
        const rawRoll=check && character.number!=='X'?dice.d(character.number):0;
        const task={factionId:'jin',characterId:character.id,reason:'extra'} as const;
        const {roll,outcome}=check?getQidahenCharacterJudgementOutcome(core,task,rawRoll):{roll:0,outcome:'none' as const};
        if(outcome==='unresolved') {
            next={...next,fieldOrder:{kind:'beile-ruling',actor:'jin',keep,characterId:character.id,roll,rawRoll}};
            break;
        }
        next=discardBeile(next,character.id,outcome,roll);
    }
    return next;
}

export function discardBeile(core:QidahenCore,id:string,outcome:QidahenCharacterOutcome,roll:number) {
    const character=core.factions.jin.characters.find(c=>c.id===id)!;
    const result=id==='jin-huangtaiji'?'remove':outcome==='ming'||outcome==='mongol'?outcome:'down';
    const next=applyQidahenCharacterJudgement(core,{factionId:'jin',characterId:id,reason:'extra'},result);
    const detail=result==='remove'?'移出游戏':result==='down'?'回到后金人物牌堆':'叛逃至'+core.factions[result].name;
    const text=character.name+'与其他后金贝勒同场，'+(character.number==='X'?'':'判定 '+roll+' 点，')+detail+'。';
    return {...next,actionLog:[{id:'beile-'+core.roundNumber+'-'+id,faction:'jin' as const,text},...core.actionLog].slice(0,6)};
}

export const resolveNurhaciRemovedByYuanChonghuan = (
    factions: QidahenCore['factions'],
): { factions: QidahenCore['factions']; removedNurhaci: boolean } => {
    const hasYuanChonghuan = factions.ming.characters.some((character) => character.id === 'ming-yuan-chonghuan' && character.inPlay);
    const hasNurhaci = factions.jin.characters.some((character) => character.id === 'jin-nurhaci' && character.inPlay);
    if (!hasYuanChonghuan || !hasNurhaci) {
        return { factions, removedNurhaci: false };
    }

    return {
        factions: {
            ...factions,
            jin: {
                ...factions.jin,
                characters: factions.jin.characters.map((character) => (
                    character.id === 'jin-nurhaci'
                        ? {
                            ...character,
                            inPlay: false,
                            removedFromGame: true,
                            defeatMarkers: 0,
                        }
                        : character
                )),
            },
        },
        removedNurhaci: true,
    };
};
