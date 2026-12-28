import { getDirectAssetPath } from "../../core/AssetLoader";
import React from "react";
import { BookOpen, ChevronRight, Eye, EyeOff, House, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ManorImage } from "./atlasFrameSurface";
import type { MatchPlayerInfo } from "../../engine/transport/protocol";
import { buildBoardShellScreenPixelValue } from "../../shared/runtimeLayoutUnits";
import type { BetrayalCore, BetrayalTraitKey } from "./game";
import { CinematicNarrationPanel } from "./cinematicNarrationSurface";
import {
  resolveEndgameHauntDossier,
  resolveEndgameNarrationSectionId,
} from "./scenarioReader";
import { resolveEndgameExplorerName } from "./playerPresentation";
import { resolveLivingHeroExplorers } from "./hauntScenarioReadModel";
import { resolvePossessionAtlasVisual } from "./possessionAtlas";
import { DiscoveryCard } from "./discoveryCard";
import "./manor/flow.css";

const REPORT_ACTION_CLASS =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border px-4 py-2 text-[15px] font-semibold tracking-wide transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f2cf82]";
const REPORT_PRIMARY_ACTION_CLASS =
  REPORT_ACTION_CLASS + " border-[#e3c58a] bg-[linear-gradient(180deg,#e7cc96,#b99156)] text-[#221b12] shadow-[0_2px_0_#6f5433] enabled:hover:brightness-110 enabled:active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60";
const REPORT_SECONDARY_ACTION_CLASS =
  REPORT_ACTION_CLASS + " border-[#7d643a] bg-[#111c17] text-[#e6c995] hover:border-[#ddb774] hover:text-[#f2dfb5]";
const REPORT_ACTION_SIZE: React.CSSProperties = {
  minHeight: buildBoardShellScreenPixelValue(44),
  minWidth: buildBoardShellScreenPixelValue(44),
  fontSize: "max(15px, " + buildBoardShellScreenPixelValue(13) + ")",
};
const REPORT_PRIMARY_ACTION_SIZE = { ...REPORT_ACTION_SIZE, minWidth: "max(9rem, " + REPORT_ACTION_SIZE.minWidth + ")" };
const REPORT_ACTION_ICON_SIZE = "max(17px, " + buildBoardShellScreenPixelValue(13) + ")";
const REPORT_ACTION_ICON_STYLE = { width: REPORT_ACTION_ICON_SIZE, height: REPORT_ACTION_ICON_SIZE, flexShrink: 0 };

export interface BetrayalEndgameRematchAction {
  /** 按钮文案（单人=再来一局，多人=投票/取消投票/重开中） */
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** 辅助提示，如「等待对手确认…」 */
  hint?: string;
}

export function EndgameScreen({
  core,
  viewerPlayerId,
  matchData,
  effectiveLocale,
  rematch,
  onBackToLobby,
}: {
  core: BetrayalCore;
  viewerPlayerId: string | null;
  matchData?: MatchPlayerInfo[];
  effectiveLocale: string;
  /** 重赛操作；传 null 表示当前视角不可重赛（如旁观者），此时隐藏重赛按钮 */
  rematch?: BetrayalEndgameRematchAction | null;
  onBackToLobby?: () => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const result = core.endgameResult;
  const endgameDossier = resolveEndgameHauntDossier(core);
  const allExplorers = [core.currentExplorer, ...core.otherExplorers];
  const survivorsWon =
    result?.outcome === "survivors" || result?.outcome === "solo";
  const hauntWon = result?.outcome === "haunt";
  const survivors = result
    ? allExplorers.filter((explorer) =>
        result.survivorsEscaped.includes(explorer.playerId),
      )
    : allExplorers.slice(0, Math.max(1, allExplorers.length - 1));
  const survivorRoster = result?.hauntId === "mummy-rampage"
    ? resolveLivingHeroExplorers(core)
    : survivors;
  const traitor = result && !hauntWon
    ? allExplorers.find(explorer => explorer.playerId === result.traitorPlayerId)
    : null;
  const outcomeSubtitle = hauntWon
    ? t("board.endgame.hauntSucceeded")
    : survivorsWon
    ? t("board.endgame.survivorsEscaped")
    : t("board.endgame.traitorSucceeded");
  const viewerWon = result && viewerPlayerId !== null
    ? result.winners.includes(viewerPlayerId)
    : null;
  const outcomeTitle = viewerWon === null
    ? outcomeSubtitle
    : t(viewerWon ? "board.endgame.victory" : "board.endgame.defeat");
  const survivorsTitle = survivorsWon
    ? t("board.endgame.survivorsStatusWin")
    : t("board.endgame.survivorsStatusLose");
  const antagonistLabel = hauntWon
    ? t("board.endgame.haunt")
    : t("board.endgame.traitor");
  const antagonistTitle = hauntWon
    ? t("board.endgame.hauntStatusWin")
    : survivorsWon
    ? t("board.endgame.traitorStatusLose")
    : t("board.endgame.traitorStatusWin");
  const endgameTraitOrder = [
    "might",
    "speed",
    "knowledge",
    "sanity",
  ] as BetrayalTraitKey[];
  const roomsExploredCount =
    result?.stats.roomsExplored ??
    core.rooms.filter((room) => room.state === "discovered").length;
  const omensDrawnCount = result?.stats.omensDrawn ?? 0;
  const eventsDrawnCount = result?.stats.eventsDrawn ?? 0;
  const endgameNarrationSectionId = resolveEndgameNarrationSectionId(
    endgameDossier,
    result?.outcome,
  );
  const endgameNarrationKey = `board.haunts.${endgameDossier.id}.reader.${endgameNarrationSectionId}`;
  const endgameNarrationVariant =
    result?.outcome === "haunt"
      ? "ending-haunt"
      : result?.outcome === "traitor"
        ? "ending-traitor"
        : "ending-survivors";
  const endgameNarrationIdentity = `${endgameDossier.id}:${result?.outcome ?? "unknown"}:${result?.traitorPlayerId ?? "none"}`;
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const [readId, setReadId] = React.useState<string | null>(null);
  const focus = allExplorers.find(person => person.playerId === (focusId ?? viewerPlayerId)) ?? core.currentExplorer;
  const held = focus.inventory.find(card => card.id === readId) ?? focus.inventory[0];
  const visual = held && resolvePossessionAtlasVisual(held);
  const [endingNarrationOpen, setEndingNarrationOpen] =
    React.useState(true);
  const [isCollapsed, setIsCollapsed] =
    React.useState(false);

  React.useEffect(() => {
    setFocusId(null);
    setReadId(null);
    setEndingNarrationOpen(true);
    setIsCollapsed(false);
  }, [endgameNarrationIdentity]);

  React.useEffect(() => {
    if (typeof document === "undefined") {
      return undefined;
    }
    if (!endingNarrationOpen || isCollapsed) {
      return undefined;
    }
    const root = document.documentElement;
    const attrName = "data-betrayal-cinematic-stage";
    root.setAttribute(attrName, "true");
    return () => {
      root.removeAttribute(attrName);
    };
  }, [endingNarrationOpen, isCollapsed]);

  if (isCollapsed) {
    return (
      <div
        data-testid="betrayal-endgame-collapsed-bar"
        className="pointer-events-none fixed inset-x-0 top-3 z-[240] flex justify-end pr-[4.75rem]"
      >
        <button
          type="button"
          data-testid="endgame-overlay-expand"
          onClick={() => setIsCollapsed(false)}
          className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[#ddb774]/75 bg-[#0d1714]/92 px-4 py-2 text-xs font-bold tracking-wider text-[#f3e6c9] shadow-[0_12px_28px_rgba(0,0,0,0.48)] backdrop-blur-md transition hover:border-[#f2cf82] hover:bg-[#14231e]"
        >
          <Eye size={16} aria-hidden="true" />
          <span>{t("board.endgame.showOverlay")}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="betrayal-endgame-screen"
      data-tutorial-id="betrayal-endgame-screen"
      className="absolute inset-0 z-[240] flex h-full min-h-full flex-col overflow-hidden bg-transparent text-[#f1e8d4]"
      style={
        endingNarrationOpen
          ? undefined
          : {
              backgroundImage: [
                "radial-gradient(circle at 50% 10%, rgba(156,203,77,0.14), transparent 24%)",
                "repeating-linear-gradient(90deg, rgba(45,61,50,0.04) 0 2px, rgba(0,0,0,0) 2px 22px)",
                "repeating-linear-gradient(0deg, rgba(37,52,42,0.03) 0 2px, rgba(0,0,0,0) 2px 24px)",
                "linear-gradient(180deg, #0d1714 0%, #07100e 100%)",
              ].join(","),
            }
      }
    >
      {endingNarrationOpen ? (
        <section
          data-testid="betrayal-endgame-ending-stage"
          className="relative flex h-full min-h-full w-full flex-col overflow-hidden bg-[rgba(0,0,0,0.36)] backdrop-blur-[1px]"
        >
          <CinematicNarrationPanel
            testId="betrayal-endgame-ending-narration"
            backdrop={endgameDossier.id === "mummyRampage"
              ? getDirectAssetPath(survivorsWon ? "betrayal/films/waking.webp" : "betrayal/films/crypt.webp")
              : undefined}
            label={t("board.endgame.endingNarrationLabel")}
            text={t(endgameNarrationKey)}
            variant={endgameNarrationVariant}
            presentation="stage"
            actionSlot={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-testid="endgame-overlay-collapse"
                  onClick={() => setIsCollapsed(true)}
                  style={REPORT_ACTION_SIZE}
                  className={REPORT_SECONDARY_ACTION_CLASS}
                >
                  <EyeOff style={REPORT_ACTION_ICON_STYLE} aria-hidden="true" />
                  <span>{t("board.endgame.hideOverlay")}</span>
                </button>
                <button
                  type="button"
                  data-testid="betrayal-endgame-ending-continue"
                  onClick={() => setEndingNarrationOpen(false)}
                  style={{ ...REPORT_ACTION_SIZE, minWidth: "max(168px, " + REPORT_ACTION_SIZE.minWidth + ")" }}
                  className="inline-flex items-center justify-center gap-2 border border-[rgba(242,207,130,0.42)] bg-[rgba(8,10,9,0.82)] px-6 font-black uppercase tracking-[0.14em] text-[#f5e6c7] shadow-[0_16px_38px_rgba(0,0,0,0.58)] transition hover:border-[#f2cf82] hover:bg-[rgba(18,20,16,0.92)]"
                >
                  {t("board.endgame.continueToReport")}
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            }
            className="h-full min-h-full w-full"
          />
        </section>
      ) : (
        <div className="house-report" style={{ backgroundImage: `linear-gradient(90deg,#020a10fa,#071a1bea 48%,#04101588),url("${getDirectAssetPath(survivorsWon ? "betrayal/films/waking.webp" : "betrayal/films/crypt.webp")}")` }} data-testid="betrayal-endgame-result-report">
          <header>
            <div><small>{t("board.endgame.title")}</small><h2>{result?.hauntTitle ?? t(endgameDossier.titleKey)}</h2></div>
            <h1 data-testid="betrayal-endgame-outcome" data-lost={viewerWon === false}>{outcomeTitle}</h1>
            <div className="house-stats">
              <span>{t("board.endgame.roomsStat")} <b>{roomsExploredCount}</b></span>
              <span>{t("board.endgame.omensStat")} <b>{omensDrawnCount}</b></span>
              <span>{t("board.endgame.eventsStat")} <b data-testid="betrayal-endgame-events-drawn">{eventsDrawnCount}</b></span>
            </div>
          </header>
          <main>
            <nav aria-label={t("study.witness")}>
              {allExplorers.map(person => {
                const survivor = survivorRoster.some(hero => hero.playerId === person.playerId);
                const antagonist = traitor?.playerId === person.playerId;
                return <button key={person.playerId} type="button"
                  data-testid={"betrayal-endgame-" + (survivor ? "survivor-" : "explorer-") + person.playerId}
                  aria-pressed={focus.playerId === person.playerId}
                  onClick={() => { setFocusId(person.playerId); setReadId(null); }}>
                  <span className="report-medallion"><ManorImage src={person.portraitAsset} locale={effectiveLocale} alt="" /></span>
                  <span>{resolveEndgameExplorerName(person, matchData)}
                    <small>{antagonist ? antagonistLabel : survivor ? t("board.endgame.survivors") : person.displayName}</small>
                  </span>
                  {viewerPlayerId === person.playerId && viewerWon !== null && <small>{outcomeTitle}</small>}
                </button>;
              })}
            </nav>
            <section key={focus.playerId} className="house-dossier" data-equipped={!!held} data-testid="betrayal-final-explorer">
              <div><span className="report-medallion"><ManorImage src={focus.portraitAsset} alt="" locale={effectiveLocale} /></span>
                <small>{viewerWon !== null ? outcomeSubtitle : t("board.endgame.resultLabel")}</small>
                <h2>{focus.displayName}</h2>
                <p>{core.rooms.find(room => room.id === focus.roomId)?.name}</p>
                <div className="house-traits">{endgameTraitOrder.map(trait =>
                  <span key={trait}>{t(`board.traits.${trait}`)}<strong data-trait-value-shape="square">{focus.traits[trait]}</strong></span>)}</div>
                <h3>{t("study.belongings")}<span className="ms-[1em]">{focus.inventory.length}</span></h3>
                <div className="house-picks">{focus.inventory.map(card =>
                  <button key={card.id} type="button" aria-pressed={card.id === held?.id}
                    onClick={() => setReadId(card.id)}>{card.name}</button>)}</div>
              </div>
              <aside>{held && visual ? <DiscoveryCard visual={visual} alt={held.name} locale={effectiveLocale}
                presentationId={held.id} testId="betrayal-endgame-held-card" /> :
                <small>{held?.name ?? t("study.noCards")}</small>}
              </aside>
            </section>
          </main>
          <div className="house-verdict">
            <span>{t("board.endgame.survivors")} · {survivorsTitle}</span>
            {result?.reward && <span>{t("board.endgame.rewardsLabel")}
              <span className="ms-[1em]">★ {result.reward.stars}</span>
              <span className="ms-[1em]">◇ {result.reward.omens}</span>
              <BookOpen className="ms-[1em]" size={14} /> {result.reward.logs}</span>}
            <span>{antagonistLabel} · {antagonistTitle}</span>
          </div>
              <footer className="flex w-full max-w-[728px] shrink-0 flex-col items-center gap-2 border-t border-[#7d643a]/40 px-3 pb-2 pt-3">
                <div className="flex flex-wrap justify-center gap-2">
                  {rematch !== null ? (
                    <button
                      type="button"
                      data-testid="betrayal-endgame-rematch"
                      onClick={rematch?.onClick}
                      disabled={rematch?.disabled}
                      style={REPORT_PRIMARY_ACTION_SIZE}
                      className={REPORT_PRIMARY_ACTION_CLASS}
                    >
                      <RotateCcw style={REPORT_ACTION_ICON_STYLE} aria-hidden="true" />
                      <span>{rematch?.label ?? t("board.endgame.rematch")}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="betrayal-endgame-lobby"
                    onClick={onBackToLobby}
                    style={REPORT_ACTION_SIZE}
                    className={REPORT_SECONDARY_ACTION_CLASS}
                  >
                    <House style={REPORT_ACTION_ICON_STYLE} aria-hidden="true" />
                    <span>{t("board.endgame.lobby")}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="betrayal-endgame-logs"
                    onClick={() => {
                      setIsCollapsed(false);
                      setEndingNarrationOpen(true);
                    }}
                    style={REPORT_ACTION_SIZE}
                    className={REPORT_SECONDARY_ACTION_CLASS}
                  >
                    <BookOpen style={REPORT_ACTION_ICON_STYLE} aria-hidden="true" />
                    <span>{t("board.endgame.logs")}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="endgame-overlay-collapse"
                    onClick={() => setIsCollapsed(true)}
                    style={REPORT_ACTION_SIZE}
                    className={REPORT_SECONDARY_ACTION_CLASS}
                  >
                    <EyeOff style={REPORT_ACTION_ICON_STYLE} aria-hidden="true" />
                    <span>{t("board.endgame.hideOverlay")}</span>
                  </button>
                </div>
                {rematch?.hint ? (
                  <div role="status" data-testid="betrayal-endgame-rematch-hint" className="text-center text-sm text-[#ddcbaa]">
                    {rematch.hint}
                  </div>
                ) : null}
              </footer>
        </div>
      )}
    </div>
  );
}
