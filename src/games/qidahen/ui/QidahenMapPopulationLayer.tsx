import React from 'react';
import { QIDAHEN_MAP_HEIGHT, QIDAHEN_MAP_WIDTH } from './mapRegions';
import { buildQidahenPopulationSites, layoutQidahenPopulation, QIDAHEN_POPULATION_SIZE, type PopulationSite, type PopulationPlacement } from './populationLayout';
import { QIDAHEN_RUNTIME_REGION_DEFINITIONS, QIDAHEN_MAP_NAMEPLATE_OBSTACLES, QIDAHEN_PRINTED_NAMEPLATE_BOUNDS } from './mapGraph';

export const QIDAHEN_MAP_REGION_GEOMETRY = QIDAHEN_RUNTIME_REGION_DEFINITIONS.map(region => ({
    id: region.id, x: region.center!.x / QIDAHEN_MAP_WIDTH, y: region.center!.y / QIDAHEN_MAP_HEIGHT,
    isLogicalRegion: false, population: 0,
}));

const nameplateObstacles = QIDAHEN_MAP_NAMEPLATE_OBSTACLES.map(obstacle => ({
    ...obstacle, x: obstacle.x / QIDAHEN_MAP_WIDTH, y: obstacle.y / QIDAHEN_MAP_HEIGHT,
}));

export type QidahenMapPopulationRegion = {
    id: string;
    x: number;
    y: number;
    population: number;
    isLogicalRegion: boolean;
    controller?: string;
};

export function getQidahenPopulationPlacements(regions: readonly QidahenMapPopulationRegion[], ownership: readonly (string | null)[] | null,
    tokens: readonly { x: number; y: number; size?: number }[], interiorSites?: ReadonlyMap<string, PopulationSite>,
    reservedAreas: readonly { left: number; top: number; width: number; height: number }[] = [],
    jointSites?: ReadonlyMap<string, { x: number; y: number }>): PopulationPlacement[] {
    const result = interiorSites ? new Map(interiorSites) : ownership
        ? buildQidahenPopulationSites(ownership, QIDAHEN_MAP_WIDTH, QIDAHEN_MAP_HEIGHT, QIDAHEN_MAP_REGION_GEOMETRY)
        : new Map<string, PopulationSite>();
    for (const definition of QIDAHEN_RUNTIME_REGION_DEFINITIONS) {
        if (definition.mapRole === 'point' && definition.markerBounds) {
            const site = result.get(definition.id);
            if (site) result.set(definition.id, { ...site, anchor: {
                x: definition.markerBounds.left + definition.markerBounds.width / 2,
                y: definition.markerBounds.top + definition.markerBounds.height - 1,
            } });
        }
        if (definition.mapRole !== 'city' || !definition.parentRegionId || !definition.markerBounds) continue;
        const parent = result.get(definition.parentRegionId);
        if (!parent) continue;
        result.set(definition.id, {
            ...parent,
            anchor: { x: definition.markerBounds.left, y: definition.markerBounds.top + definition.markerBounds.height / 2 },
        });
    }
    return layoutQidahenPopulation(result, regions, [...tokens, ...nameplateObstacles], QIDAHEN_MAP_WIDTH, QIDAHEN_MAP_HEIGHT,
        [...reservedAreas, ...QIDAHEN_PRINTED_NAMEPLATE_BOUNDS], jointSites);
}

export const QidahenMapPopulationLayer: React.FC<{
    regions: readonly QidahenMapPopulationRegion[];
    placements: readonly PopulationPlacement[];
    miniature?: boolean;
    protectedRegionIds?: readonly string[];
    candidateRegionIds?: readonly string[];
    reservedAreas?: readonly { left: number; top: number; width: number; height: number }[];
}> = ({ regions, placements, miniature=false, protectedRegionIds = [], candidateRegionIds = [], reservedAreas = [] }) => {
    const populationMaskId = React.useId().replace(/:/g, '');
    const regionById = new Map(regions.map(region => [region.id, region]));
    return (
    <>
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${QIDAHEN_MAP_WIDTH} ${QIDAHEN_MAP_HEIGHT}`} aria-hidden="true" style={{ zIndex: 13 }}>
            <defs><mask id={populationMaskId} maskUnits="userSpaceOnUse"><rect width={QIDAHEN_MAP_WIDTH} height={QIDAHEN_MAP_HEIGHT} fill="white" />
                {reservedAreas.map((area, index) => <rect key={index} x={area.left} y={area.top} width={area.width} height={area.height} fill="black" />)}
            </mask></defs>
            {placements.filter(placement => placement.callout).map(({ regionId, point, anchor }) => (
                <g key={regionId} stroke="#1a1208" strokeWidth={2} mask={`url(#${populationMaskId})`}>
                    <path data-testid={`qidahen-population-callout-${regionId}`} d={`M ${anchor.x} ${anchor.y} L ${point.x} ${point.y}`} />
                    <circle cx={anchor.x} cy={anchor.y} r={3} fill="#ffe566" />
                </g>
            ))}
        </svg>
        {placements.map(({ regionId, point, anchor, callout, size = QIDAHEN_POPULATION_SIZE }) => {
            const region = regionById.get(regionId)!;
            return (
                <div
                    key={region.id}
                    className="pointer-events-none absolute flex items-center justify-center font-bold tabular-nums"
                    data-testid={`qidahen-map-population-${region.id}`}
                    data-qidahen-map-population="true" data-population-model={miniature ? "farmer" : undefined}
                    data-qidahen-map-population-faction={region.controller}
                    data-qidahen-map-population-region={region.id}
                    data-qidahen-map-protected-population={protectedRegionIds.includes(region.id) ? 'true' : undefined}
                    data-qidahen-candidate-object={candidateRegionIds.includes(region.id) ? 'true' : undefined}
                    data-population={String(region.population)}
                    data-population-placement={callout ? 'callout' : 'interior'}
                    data-population-anchor-x={anchor.x}
                    data-population-anchor-y={anchor.y}
                    aria-label={`人口 ${region.population}`}
                    style={{
                        left: point.x,
                        top: point.y,
                        width: size,
                        height: size * .7,
                        transform: 'translate(-50%, -50%)',
                        border: miniature ? undefined : '0.6px solid #e2c995',
                        borderRadius: '9999px',
                        background: miniature ? undefined : 'rgba(17, 38, 37, .91)',
                        color: '#ffedc1',
                        fontSize: miniature ? size*.4 : 12.8 * size / QIDAHEN_POPULATION_SIZE,
                        paddingLeft: miniature ? size*.64 : 0,
                        lineHeight: 1,
                        boxShadow: miniature ? undefined : '0 1px 3px #0e080380',
                        zIndex: 14,
                    }}
                >
                    {!miniature && <svg aria-hidden="true" viewBox="0 0 10 14" style={{ width: size * 10 / QIDAHEN_POPULATION_SIZE, height: size * 14 / QIDAHEN_POPULATION_SIZE, flex: 'none' }}>
                        <circle cx="3.3" cy="3" r="2" fill="currentColor" />
                        <circle cx="7.4" cy="3.8" r="1.5" fill="currentColor" />
                        <path d="M.5 11c0-2.8 1-4.7 2.8-4.7S6.1 8.2 6.1 11v1H.5zm5.6 1v-1c0-1.3-.2-2.5-.7-3.3.5-.5 1.1-.7 1.8-.7C9 7 9.7 8.5 9.7 11v1z" fill="currentColor" />
                    </svg>}
                    <span style={miniature ? {
                        background: '#192826', borderRadius: '50%', minWidth: '1.28em', lineHeight: 1.28, textAlign: 'center',
                        boxShadow: '0 0 0 1px #dfc38d, 0 2px 3px #26180890',
                    } : undefined}>{region.population}</span>
                </div>
            );
        })}
    </>
    );
};
