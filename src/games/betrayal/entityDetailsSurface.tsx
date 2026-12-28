import React from "react";
import { X, MapPin, BookOpen, Activity, Backpack, Footprints, Hand, Sparkles, Swords } from "lucide-react";
import { monsterArt, scenarioArt } from "./scenarioArt";
import type { HauntDossierId } from "./scenarioReader";
import { resolvePossessionAtlasVisual } from "./possessionAtlas";
import { DiscoveryCard } from "./discoveryCard";
import "./manor/fieldGuide.css";
import { useTranslation } from "react-i18next";
import { UI_Z_INDEX } from "../../core";
import { OptimizedImage } from "../../components/common/media/OptimizedImage";
import type {
  BetrayalExplorerSummary,
  BetrayalMonsterStatusSummary,
  BetrayalMonsterSummary,
  BetrayalTraitKey,
} from "./game";
import {
  MONSTER_DETAIL_TRAIT_ORDER,
  resolveMonsterTraitValue,
} from "./entityPresentation";
import {
  ExplorerTraitTrackRail,
  TRAIT_LABEL_LOCAL,
  TRAIT_VALUE_TEXT_CLASS,
} from "./traitTrackSurface";

function isMummyMonsterSummary(monster: BetrayalMonsterSummary): boolean {
  return monster.definitionId === "mummy" || monster.id === "mummy";
}

export function MonsterDetailsDialog({
  monster,
  status,
  locale,
  roomName,
  onClose,
}: {
  monster: BetrayalMonsterSummary;
  status: BetrayalMonsterStatusSummary | null;
  locale: string;
  roomName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const detailsLabel = t("board.monster.detailsAria", {
    monster: monster.name,
  });
  const defaultAttackTrait = status?.defaultAttackTrait ?? "might";
  const traitEntries = MONSTER_DETAIL_TRAIT_ORDER.map((trait) => ({
    trait,
    value: resolveMonsterTraitValue(monster, trait),
  })).filter((entry): entry is { trait: BetrayalTraitKey; value: number } =>
    entry.value !== null,
  );

  const mummy = isMummyMonsterSummary(monster);
  const stone = monster.definitionId === "blood-from-stone-stone-cherub";
  const mirror = monster.definitionId === "upon-reflection-mirror-being";
  const portrait = monsterArt(mummy ? "mummy" : monster.definitionId ?? undefined);
  const rule = (key: string) => t(`board.monster.mummyRules.${key}`);
  return (
    <div className="field-shade" data-testid="betrayal-monster-detail-overlay"
      style={{ zIndex: UI_Z_INDEX.modalOverlay }} onClick={onClose}>
      <section className="field-guide" role="dialog" aria-modal="true" aria-label={detailsLabel}
        data-testid="betrayal-monster-detail-dialog" data-monster-id={monster.id}
        data-monster-definition-id={monster.definitionId ?? ""} data-portrait-asset={monster.portraitAsset}
        data-layout-variant="open-single-portrait" onClick={event => event.stopPropagation()}>
        <button type="button" autoFocus className="field-close" data-testid="betrayal-monster-detail-close"
          aria-label={t("board.monster.closeDetails")} onClick={onClose}><X /></button>
        <div className="field-scene">
          {portrait ? <img src={portrait} alt=""
            data-testid="betrayal-monster-detail-portrait" draggable={false} /> :
            <OptimizedImage src={monster.portraitAsset} locale={locale}
              alt={t("board.monster.portraitAlt", { monster: monster.name })}
              data-testid="betrayal-monster-detail-portrait" draggable={false} />}
          <h2 data-testid="betrayal-monster-detail-name">{monster.name}</h2>
          <p data-testid="betrayal-monster-detail-room"><MapPin size={18}/>{roomName}</p>
          <div className="field-stats" data-testid="betrayal-monster-detail-traits">
            {traitEntries.map(({trait, value}) => (
              <span key={trait} data-testid={`betrayal-monster-detail-trait-${trait}`}>
                {TRAIT_LABEL_LOCAL[trait]}<b className={TRAIT_VALUE_TEXT_CLASS[trait]}>{value}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="field-notes" data-testid="betrayal-monster-detail-rules">
          {mummy && <article>
            <h3><Sparkles/>{rule("banishTitle")}</h3>
            <p>{rule("victory")}</p>
          </article>}
          {!stone && <article data-testid="betrayal-monster-detail-attack">
            <h3><Swords/>{t("board.monster.attack")}</h3>
            <strong>{t("board.monster.defaultAttack", {trait: TRAIT_LABEL_LOCAL[defaultAttackTrait]})}
              {"　·　"}{t("board.monster.damage", {value: monster.damage})}</strong>
            {mummy && <p>{rule("attack")}</p>}
          </article>}
          {stone || mirror ? <>
            <article><h3><Footprints/>{t("board.monster.motion")}</h3>
              <p>{t(stone ? "board.monster.stoneMotion" : "board.monster.mirrorMotion")}</p>
            </article>
            <article><h3><Sparkles/>{t(stone ? "board.haunts.bloodFromStone.reader.specialLabel" : "board.haunts.uponReflection.reader.heroesLabel")}</h3>
              <p>{t(stone ? "board.haunts.bloodFromStone.reader.heroes" : "board.haunts.uponReflection.reader.heroes")}</p>
            </article>
          </> : mummy ? <>
            <article><h3><Footprints/>{rule("moveTitle")}</h3><p>{rule("movement")}</p></article>
            <article><h3><Hand/>{rule("stealTitle")}</h3><p>{rule("steal")}</p></article>
          </> : <article><h3>{t("board.monster.rules")}</h3>
            {status?.ruleNotes?.map(note => <p key={note}>{note}</p>)}</article>}
        </div>
      </section>
    </div>
  );
}

export function ExplorerDetailsDialog({
  dossierId,
  explorer,
  locale,
  playerName,
  roomName,
  abilityName,
  abilityText,
  onClose,
}: {
  dossierId?: HauntDossierId;
  explorer: BetrayalExplorerSummary;
  locale: string;
  playerName: string;
  roomName: string;
  abilityName: string;
  abilityText: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const tokenAsset = explorer.tokenAsset;
  const detailsLabel = t("board.players.detailsAria", { player: playerName });

  const [selected, select] = React.useState<string | null>(null);
  const held = explorer.inventory.find(card => card.id === selected);
  const face = held && resolvePossessionAtlasVisual(held);
  return (
    <div data-testid="betrayal-explorer-detail-overlay" className="field-shade"
      style={{ zIndex: UI_Z_INDEX.modalOverlay }} onClick={onClose}>
      <section className="field-guide" role="dialog" aria-modal="true" aria-label={detailsLabel}
        data-testid={`betrayal-explorer-detail-dialog-${explorer.playerId}`}
        data-player-id={explorer.playerId} data-explorer-id={explorer.explorerId} data-token-asset={tokenAsset}
        style={{ "--hall": `url("${scenarioArt(dossierId)}")` } as React.CSSProperties}
        onClick={event => event.stopPropagation()}>
        <button type="button" className="field-close" data-testid="betrayal-explorer-detail-close"
          aria-label={t("board.players.closeDetails")} onClick={onClose} autoFocus><X/></button>
        <div className="field-scene" data-person="">
          <div className="field-portrait">
            <OptimizedImage src={explorer.portraitAsset} locale={locale} alt="" draggable={false}/>
          </div>
          {playerName !== explorer.displayName && <small>{playerName}</small>}
          <h2>{explorer.displayName}</h2>
          <p><MapPin size={17}/>{roomName}</p>
          <div className="field-ability"><strong>{abilityName}</strong>{abilityText}</div>
          {held && face && <button className="field-reader" type="button" onClick={() => select(null)}
            aria-label={t("board.players.backToExplorer")}>
            <DiscoveryCard visual={face} presentationId={held.id} locale={locale} alt={held.name} testId="betrayal-detail-possession"/>
            <span>{t("board.players.backToExplorer")}</span>
          </button>}
        </div>
        <div className="field-notes">
          <h3><Activity/>{t("board.players.detailsTitle")}</h3>
          <div className="field-tracks">
            {(["might", "speed", "knowledge", "sanity"] as const).map(trait =>
              <ExplorerTraitTrackRail key={trait} explorer={explorer} trait={trait} locale={locale}
                density="detail" testIdPrefix={`betrayal-explorer-detail-trait-track-${explorer.playerId}`} />)}
          </div>
          <h3><Backpack/>{t("board.players.inventory")} · {explorer.inventory.length}</h3>
          <div className="field-items">
            {explorer.inventory.length ? explorer.inventory.map(card =>
              resolvePossessionAtlasVisual(card) ? <button type="button" key={card.id}
                aria-pressed={selected === card.id} onClick={() => select(selected === card.id ? null : card.id)}>
                <BookOpen size={18}/>{card.name}
              </button> : <span key={card.id}>{card.name}</span>
            ) : t("board.players.emptyInventory")}
          </div>
        </div>
      </section>
    </div>
  );
}
