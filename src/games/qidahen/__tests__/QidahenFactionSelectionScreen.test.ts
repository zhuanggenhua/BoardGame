import { describe, expect, it } from 'vitest';
import { createInitialCore } from '../domain/initialCoreSetup';
import { applyOpeningRoster, openingRoster } from '../domain/setupTroopChoices';
import { resolveQidahenFactionSelectedEvent } from '../domain/factionSelectionState';
import { playerView } from '../domain/view';

describe('剧本设置卡与开局暗置', () => {
    for (const [scenario,counts] of [
        ['post-sarhu-1619',[16,7,5]],
        ['shanhaiguan-1622',[19,12,10]],
        ['dingmao-rebellion-1627',[16,0,6]],
    ] as const) {
        const players = scenario === 'dingmao-rebellion-1627' ? ['0','1'] : ['0','1','2'];
        for (const [index,faction] of (['ming','mongol','jin'] as const).entries()) {
            if (!counts[index]) continue;
            it(scenario+' '+faction+' 未指定兵种、固定槽和实体上限',()=>{
                const core=createInitialCore(players,scenario,true);
                const result=openingRoster(core,faction,{});
                expect(result.slots.filter(s=>!s.locked)).toHaveLength(counts[index]);
                expect(result.error).toBe('');
                expect(result.options.includes('artillery')).toBe(faction==='ming');
                const fixed=result.slots.find(s=>s.locked);
                if(fixed) expect(openingRoster(core,faction,{[fixed.key]:'cavalry'}).error).not.toBe('');
                expect(openingRoster(core,faction,{fake:'cavalry'}).error).not.toBe('');
                const slot=result.slots.find(s=>!s.locked && !s.hire)!;
                const kind=faction==='ming'?'artillery':slot.kind==='infantry'?'cavalry':'infantry';
                const draft: import('../domain/setupTroopChoices').Deployment={[slot.key]:kind};
                if(!openingRoster(core,faction,draft).error) {
                    const changed=applyOpeningRoster(core,faction,draft);
                    expect(changed.pieces).toHaveLength(core.pieces.length);
                    expect(changed.pieces.map(p=>p.id).sort()).toEqual(core.pieces.map(p=>p.id).sort());
                }
            });
        }
    }
    it('三席锁定后应用布兵，确认前不向其他席位发送兵种',()=>{
        const core=createInitialCore(['0','1','2'],'post-sarhu-1619',true);
        core.factionSelection={availableFactionIds:['ming','mongol','jin'],selections:{}};
        const slot=openingRoster(core,'ming',{}).slots.find(s=>!s.locked && !s.hire && s.kind==='infantry')!;
        const first=resolveQidahenFactionSelectedEvent(core,{type:'FACTION_SELECTED',timestamp:1,payload:{playerId:'0',factionId:'ming',deployment:{[slot.key]:'artillery'}}});
        expect(playerView(first,'1').factionSelection?.deployments).toBeUndefined();
        const second=resolveQidahenFactionSelectedEvent(first,{type:'FACTION_SELECTED',timestamp:2,payload:{playerId:'1',factionId:'mongol'}});
        const last=resolveQidahenFactionSelectedEvent(second,{type:'FACTION_SELECTED',timestamp:3,payload:{playerId:'2',factionId:'jin'}});
        expect(last.factionSelection).toBeNull();
        expect(last.pieces.filter(p=>p.faction==='ming' && p.troopKind==='artillery')).toHaveLength(1+core.pieces.filter(p=>p.faction==='ming' && p.troopKind==='artillery').length);
    });
});
