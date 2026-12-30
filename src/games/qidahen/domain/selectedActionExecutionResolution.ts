import { QIDAHEN_RUNTIME_REGION_BY_ID } from '../ui/mapGraph';
import { getEffectiveHomelandController } from './regionRuleSemantics';
import {
    isQidahenHanRuntimeRegionId,
    isQidahenJurchenRuntimeRegionId,
    isQidahenMongolRuntimeRegionId,
} from './regionEthnicity';
import { resolveQidahenPrimaryRuntimeRegionId } from './regionConfig';
import { buildRegularTroopStack, buildSecondaryTroopStack } from './troopStacks';
import type {
    QidahenArmamentId,
    QidahenCore,
    QidahenFactionId,
    QidahenGrantPardonChoice,
    QidahenSeasonSummary,
} from './types';

interface QidahenSelectedActionExecutionResolutionDependencies {
    buildSeasonSummary: (
        title: string,
        timestamp: number,
        lines: string[],
    ) => QidahenSeasonSummary;
    resolveGrantPardonExecution: (
        state: QidahenCore,
        factions: QidahenCore['factions'],
        timestamp: number,
        choice?: QidahenGrantPardonChoice | null,
    ) => {
        factions: QidahenCore['factions'];
        lastSeasonSummary: QidahenSeasonSummary | null;
        regions: QidahenCore['regions'];
        selectedRegionId: string;
    };
    resolveSelectedArmamentUpgradeExecution: (
        state: QidahenCore,
        factions: QidahenCore['factions'],
        currentFactionId: QidahenFactionId,
        selectedArmamentId: QidahenArmamentId | null,
        selectedHandActionCardLabel: string | null,
        selectedHandActionCardDefId: string | null,
        timestamp: number,
    ) => {
        factions: QidahenCore['factions'];
        lastSeasonSummary: QidahenSeasonSummary | null;
    };
}

interface QidahenBannerEventConfig {
    cardDefId: string;
    title: string;
    armamentId: QidahenArmamentId;
    regionKindLabel: string;
    troopSourceId: string;
    isTargetRegion: (regionId: string) => boolean;
}

interface QidahenDroughtEventConfig {
    cardDefIds: string[];
    title: string;
    regionKindLabel: string;
    isTargetRegion: (regionId: string) => boolean;
}

interface QidahenRegionMarkerEventConfig {
    cardDefIds: string[];
    title: string;
    markerKind: 'jala';
    markerIdPrefix: string;
    markerLabel: string;
    markerImageSrc?: string;
    markerMapLabel?: string;
    regionKindLabel: string;
    isTargetRegion: (regionId: string) => boolean;
}

const QIDAHEN_SEVEN_GRIEVANCES_BANNER_CARD_DEF_IDS = [
    'qidahen-atlas05-1605-establish-han-banners',
    'qidahen-atlas05-1606-establish-manzhou-banners',
    'qidahen-atlas05-1607-establish-mongol-banners',
];
const QIDAHEN_MONGOL_BANNERS_EXCLUDED_REGION_IDS = new Set(['city-region-14']);

const isQidahenMongolBannersTargetRegion = (regionId: string): boolean => {
    const runtimeRegionId = resolveQidahenPrimaryRuntimeRegionId(regionId);
    return isQidahenMongolRuntimeRegionId(runtimeRegionId)
        && !QIDAHEN_MONGOL_BANNERS_EXCLUDED_REGION_IDS.has(runtimeRegionId);
};

interface QidahenSelectedActionExecutionResolutionResult {
    supplyQueue?: QidahenCore['supplyQueue'];
    factions: QidahenCore['factions'];
    lastSeasonSummary: QidahenSeasonSummary | null;
    regions: QidahenCore['regions'];
    selectedRegionId: string;
}

export const resolveQidahenSelectedActionExecutionResolution = (
    state: QidahenCore,
    actionId: string,
    currentFactionId: QidahenFactionId,
    selectedEventActionCardDefId: string | null,
    selectedEventActionCardLabel: string | null,
    selectedArmamentId: QidahenArmamentId | null,
    selectedHandActionCardLabel: string | null,
    selectedHandActionCardDefId: string | null,
    factions: QidahenCore['factions'],
    selectedEventActionCardPersistent: boolean,
    selectedEventActionRulesSummary: string | null,
    timestamp: number,
    dependencies: QidahenSelectedActionExecutionResolutionDependencies,
): QidahenSelectedActionExecutionResolutionResult => {
    let supplyQueue: QidahenCore['supplyQueue'];
    let nextFactions = factions;
    let nextLastSeasonSummary: QidahenSeasonSummary | null = null;
    let nextRegions = state.regions;
    let nextSelectedRegionId = state.selectedRegionId;

    const resolveBannerEvent = (config: QidahenBannerEventConfig): boolean => {
        if (
            actionId !== 'play-event-card'
            || currentFactionId !== 'jin'
            || selectedEventActionCardDefId !== config.cardDefId
        ) {
            return false;
        }

        const bannerArmament = nextFactions.jin.armaments.find((armament) => armament.id === config.armamentId);
        const bannerAlreadyActive = (bannerArmament?.level ?? 0) > 0;
        const controlledRegions = nextRegions.filter((region) => (
            !region.isLogicalRegion
            && QIDAHEN_RUNTIME_REGION_BY_ID.get(region.id)?.mapRole !== 'city'
            && config.isTargetRegion(region.id)
            && region.controller === 'jin'
        ));
        if (!bannerAlreadyActive && controlledRegions.length) {
            supplyQueue = controlledRegions.map(region => ({
                chooseBanner: true, regionId: region.id, originalIds: state.pieces.filter(p=>p.faction==='jin').map(p=>p.id),
                stack: buildSecondaryTroopStack('jin', `${config.troopSourceId}-${region.id}`, 1, 2),
            }));
        }
        nextFactions = {
            ...nextFactions,
            jin: {
                ...nextFactions.jin,
                armaments: nextFactions.jin.armaments.map((armament) => (
                    armament.id === config.armamentId
                        ? { ...armament, level: Math.max(1, armament.level) }
                        : armament
                )),
            },
        };
        nextLastSeasonSummary = dependencies.buildSeasonSummary(config.title, timestamp, [
            bannerAlreadyActive
                ? `${config.title}已经生效，本次未重复建立次级部队。`
                : `后金控制 ${controlledRegions.length} 个${config.regionKindLabel}区域，每地可建立一支 2 级次级部队。`,
            `${config.regionKindLabel}区域之后视为后金本土。`,
        ]);
        return true;
    };

    const resolveDroughtEvent = (config: QidahenDroughtEventConfig): boolean => {
        if (
            actionId !== 'play-event-card'
            || selectedEventActionCardDefId == null
            || !config.cardDefIds.includes(selectedEventActionCardDefId)
        ) {
            return false;
        }

        const selectedRuntimeRegionId = resolveQidahenPrimaryRuntimeRegionId(nextSelectedRegionId);
        const selectedRegion = nextRegions.find((region) => region.id === selectedRuntimeRegionId);
        if (!selectedRegion || selectedRegion.isLogicalRegion || !config.isTargetRegion(selectedRegion.id)) {
            nextLastSeasonSummary = dependencies.buildSeasonSummary(config.title, timestamp, [
                `当前选中区域不是${config.regionKindLabel}区域，本次未放置旱灾标记。`,
            ]);
            return true;
        }

        const markerId = `drought-marker-${selectedRegion.id}`;
        const hasDroughtMarker = selectedRegion.eventMarkers.some((marker) => marker.kind === 'drought');
        nextRegions = nextRegions.map((region) => (
            region.id === selectedRegion.id
                ? {
                    ...region,
                    eventMarkers: hasDroughtMarker
                        ? region.eventMarkers
                        : [
                            ...region.eventMarkers,
                            {
                                id: markerId,
                                kind: 'drought' as const,
                                label: '旱灾标记',
                                sourceCardDefId: selectedEventActionCardDefId,
                                imageSrc: 'qidahen/markers/drought-marker',
                            },
                        ],
                    note: [
                        region.note,
                        hasDroughtMarker
                            ? `${config.title}：${region.name} 已有旱灾标记。`
                            : `${config.title}：放置旱灾标记；该区域人口数视为 0，但仍可被劫掠。`,
                    ].filter(Boolean).join(' '),
                }
                : region
        ));
        nextSelectedRegionId = selectedRegion.id;
        nextLastSeasonSummary = dependencies.buildSeasonSummary(config.title, timestamp, [
            hasDroughtMarker
                ? `${selectedRegion.name} 已有旱灾标记，本次不重复放置。`
                : `在 ${selectedRegion.name} 放置旱灾标记。`,
            '旱灾区域的非劫掠人口规则按 0 结算，真实人口仍保留并可被劫掠。',
        ]);
        return true;
    };

    const resolveRegionMarkerEvent = (config: QidahenRegionMarkerEventConfig): boolean => {
        if (
            actionId !== 'play-event-card'
            || selectedEventActionCardDefId == null
            || !config.cardDefIds.includes(selectedEventActionCardDefId)
        ) {
            return false;
        }

        const selectedRuntimeRegionId = resolveQidahenPrimaryRuntimeRegionId(nextSelectedRegionId);
        const selectedRegion = nextRegions.find((region) => region.id === selectedRuntimeRegionId);
        if (!selectedRegion || selectedRegion.isLogicalRegion || !config.isTargetRegion(selectedRegion.id)) {
            nextLastSeasonSummary = dependencies.buildSeasonSummary(config.title, timestamp, [
                `当前选中区域不是${config.regionKindLabel}区域，本次未放置${config.markerLabel}。`,
            ]);
            return true;
        }

        const markerId = `${config.markerIdPrefix}-${selectedRegion.id}`;
        const hasMarker = selectedRegion.eventMarkers.some((marker) => marker.kind === config.markerKind);
        nextRegions = nextRegions.map((region) => (
            region.id === selectedRegion.id
                ? {
                    ...region,
                    eventMarkers: hasMarker
                        ? region.eventMarkers
                        : [
                            ...region.eventMarkers,
                            {
                                id: markerId,
                                kind: config.markerKind,
                                label: config.markerLabel,
                                sourceCardDefId: selectedEventActionCardDefId,
                                imageSrc: config.markerImageSrc,
                                mapLabel: config.markerMapLabel,
                            },
                        ],
                    note: [
                        region.note,
                        hasMarker
                            ? `${config.title}：${region.name} 已有${config.markerLabel}。`
                            : `${config.title}：放置${config.markerLabel}。`,
                    ].filter(Boolean).join(' '),
                }
                : region
        ));
        nextSelectedRegionId = selectedRegion.id;
        nextLastSeasonSummary = dependencies.buildSeasonSummary(config.title, timestamp, [
            hasMarker
                ? `${selectedRegion.name} 已有${config.markerLabel}，本次不重复放置。`
                : `在 ${selectedRegion.name} 放置${config.markerLabel}。`,
            config.markerMapLabel
                ? `${config.markerLabel}在地图上以“${config.markerMapLabel}”汉字显示。`
                : `${config.markerLabel}当前只记录结构化状态，不生成地图图形。`,
        ]);
        return true;
    };

    if (actionId === 'upgrade-armament') {
        const upgradeResolution = dependencies.resolveSelectedArmamentUpgradeExecution(
            state,
            nextFactions,
            currentFactionId,
            selectedArmamentId,
            selectedHandActionCardLabel,
            selectedHandActionCardDefId,
            timestamp,
        );
        nextFactions = upgradeResolution.factions;
        nextLastSeasonSummary = upgradeResolution.lastSeasonSummary;
    }

    if (
        actionId === 'play-event-card'
        && selectedEventActionCardPersistent
        && selectedEventActionCardDefId
        && selectedEventActionCardLabel
        && !state.activeEventCards.some((card) => (
            card.cardDefId === selectedEventActionCardDefId
            && card.ownerFactionId === currentFactionId
        ))
    ) {
        nextLastSeasonSummary = dependencies.buildSeasonSummary(selectedEventActionCardLabel, timestamp, [
            `${selectedEventActionCardLabel}作为持续事件留在场上。`,
        ]);
    }

    resolveBannerEvent({
        cardDefId: 'qidahen-atlas05-1605-establish-han-banners',
        title: '成立汉八旗',
        armamentId: 'han-banners',
        regionKindLabel: '汉人',
        troopSourceId: 'han-banners',
        isTargetRegion: isQidahenHanRuntimeRegionId,
    });
    resolveBannerEvent({
        cardDefId: 'qidahen-atlas05-1606-establish-manzhou-banners',
        title: '成立满八旗',
        armamentId: 'manzhou-banners',
        regionKindLabel: '女真人',
        troopSourceId: 'manzhou-banners',
        isTargetRegion: isQidahenJurchenRuntimeRegionId,
    });
    resolveBannerEvent({
        cardDefId: 'qidahen-atlas05-1607-establish-mongol-banners',
        title: '成立蒙八旗',
        armamentId: 'mongol-banners',
        regionKindLabel: '蒙古人',
        troopSourceId: 'mongol-banners',
        isTargetRegion: isQidahenMongolBannersTargetRegion,
    });
    if (
        actionId === 'play-event-card'
        && selectedEventActionCardDefId != null
        && QIDAHEN_SEVEN_GRIEVANCES_BANNER_CARD_DEF_IDS.includes(selectedEventActionCardDefId)
        && currentFactionId !== 'jin'
    ) {
        nextLastSeasonSummary = dependencies.buildSeasonSummary(selectedEventActionCardLabel ?? '八旗事件', timestamp, [
            `${nextFactions[currentFactionId].name}使用${selectedEventActionCardLabel ?? '八旗事件'}无效果；不建立次级部队，也不改变后金本土判定。`,
        ]);
    }
    resolveDroughtEvent({
        cardDefIds: [
            'qidahen-atlas05-1608-mongol-drought',
            'qidahen-atlas05-1637-mongol-drought-alt',
        ],
        title: '蒙古大旱',
        regionKindLabel: '蒙古人',
        isTargetRegion: isQidahenMongolRuntimeRegionId,
    });
    resolveDroughtEvent({
        cardDefIds: ['qidahen-atlas05-1613-northeast-drought'],
        title: '东北大旱',
        regionKindLabel: '女真人',
        isTargetRegion: isQidahenJurchenRuntimeRegionId,
    });
    resolveRegionMarkerEvent({
        cardDefIds: ['qidahen-atlas05-1631-northeast-army'],
        title: '东北大军',
        markerKind: 'jala',
        markerIdPrefix: 'jala-marker',
        markerLabel: '甲喇标记',
        markerMapLabel: '甲喇',
        regionKindLabel: '女真人',
        isTargetRegion: isQidahenJurchenRuntimeRegionId,
    });

    if (
        actionId === 'play-event-card'
        && selectedEventActionCardDefId === 'qidahen-atlas05-1623-mongol-nobles-congress'
        && currentFactionId !== 'mongol'
    ) {
        nextLastSeasonSummary = dependencies.buildSeasonSummary('王公大会', timestamp, [
            `${nextFactions[currentFactionId].name}使用王公大会无效果；本次不打出蒙古人物，也不回收人物牌。`,
        ]);
    }

    if (
        actionId === 'play-event-card'
        && selectedEventActionCardDefId === 'qidahen-atlas05-1630-ginseng-and-sable'
        && currentFactionId !== 'jin'
    ) {
        nextLastSeasonSummary = dependencies.buildSeasonSummary('人参貂皮', timestamp, [
            `${nextFactions[currentFactionId].name}使用人参貂皮无效果；本次不指定对手，也不获得对手手牌。`,
        ]);
    }

    if (
        actionId === 'play-event-card'
        && selectedEventActionCardDefId === 'qidahen-atlas05-1609-seven-grievances'
        && currentFactionId !== 'jin'
    ) {
        nextLastSeasonSummary = dependencies.buildSeasonSummary('七大恨', timestamp, [
            `${nextFactions[currentFactionId].name}使用七大恨无效果；本次不在后金本土建立部队。`,
        ]);
    }

    if (
        actionId === 'play-event-card'
        && currentFactionId === 'jin'
        && selectedEventActionCardDefId === 'qidahen-atlas05-1609-seven-grievances'
    ) {
        const home = nextRegions.find(region => !region.isLogicalRegion && region.controller === 'jin'
            && getEffectiveHomelandController(state, region.id) === 'jin');
        if (home) {
            const banners = new Set(state.activeEventCards.filter(c => c.ownerFactionId === 'jin'
                && QIDAHEN_SEVEN_GRIEVANCES_BANNER_CARD_DEF_IDS.includes(c.cardDefId)).map(c => c.cardDefId));
            const originalIds = state.pieces.filter(p=>p.faction==='jin').map(p=>p.id);
            supplyQueue = Array.from({length:2 + banners.size}, (_,i)=>({
                homeland: i < 2 ? 'base' : 'bonus', regionId: home.id, originalIds,
                stack: buildRegularTroopStack('jin','seven-grievances',1,3),
            }));
            nextLastSeasonSummary = dependencies.buildSeasonSummary('七大恨',timestamp,[
                '逐支选择后金本土部署两支 3 级主力步兵。', ...(banners.size ? ['八旗可额外建立 ' + banners.size + ' 支。'] : []),
            ]);
        } else {
            nextLastSeasonSummary = dependencies.buildSeasonSummary('七大恨',timestamp,['没有控制中的后金本土。']);
        }
    }

    return {
        supplyQueue,
        factions: nextFactions,
        lastSeasonSummary: nextLastSeasonSummary,
        regions: nextRegions,
        selectedRegionId: nextSelectedRegionId,
    };
};
