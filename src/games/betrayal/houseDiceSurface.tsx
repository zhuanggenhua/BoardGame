import React from "react";
import { ThrowingTray } from "./manor/ThrowingTray";
import "./manor/encounter.css";

import type { DiceBoxStyleProfile } from "../../lib/dice-box-threejs/engine";
import { playSound } from "../../lib/audio/useGameAudio";
import {
  BETRAYAL_DICE_MANY_ROLL_KEY,
  BETRAYAL_DICE_ROLL_KEYS,
  BETRAYAL_REROLL_KEY,
} from "./audio.config";
import { DiceBoxPhysicsSource } from "../../lib/dice-physics/DiceBoxPhysicsSource";
import type {
  DicePhysicsHighlightState,
  DicePhysicsState,
} from "../../lib/dice-physics/types";
import type { BetrayalRecentRollState } from "./game";
import {
  BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE,
  BETRAYAL_HOUSE_DICE_FACE_SYSTEM,
  BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
  BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_COLOR,
  BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_OPACITY,
  BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_SCALE,
  BETRAYAL_REROLL_HIGHLIGHT_RENDERER,
  BETRAYAL_REROLL_HIGHLIGHT_SELECTED_COLOR,
  BETRAYAL_REROLL_HIGHLIGHT_SELECTED_OPACITY,
  BETRAYAL_REROLL_HIGHLIGHT_SELECTED_SCALE,
  BETRAYAL_REROLL_TARGET_CANDIDATE_STROKE_WIDTH,
  BETRAYAL_REROLL_TARGET_CENTER_SOURCE,
  BETRAYAL_REROLL_TARGET_OUTLINE_EXPAND_PX,
  BETRAYAL_REROLL_TARGET_OUTLINE_GAP,
  BETRAYAL_REROLL_TARGET_OUTLINE_RENDERER,
  BETRAYAL_REROLL_TARGET_SELECTED_STROKE_WIDTH,
  BETRAYAL_REROLL_VISUAL_CONTRACT,
  createBetrayalHouseDiceSkin,
  getHouseThrowProfile,
  getBetrayalRerollTargetHitSize,
  getBetrayalRerollTargetOutlineGeometry,
  getBetrayalRerollTargetOutlineSize,
  getBetrayalRerollTargetVisualCenter,
  getBetrayalRerollTargetVisualRotation,
  getBetrayalRerollTargetVisibleSize,
  normalizeBetrayalHouseRuleValue,
  resolveBetrayalHouseD6Face,
} from "./houseDicePresentation";
import { buildRecentRollDisplayKey } from "./recentRollPresentation";

export type RecentRollRerollSelection = {
  promptLabel: string;
  allowedDieIndices?: readonly number[];
  selectedDieIndex?: number | null;
  getDieActionLabel: (dieIndex: number) => string;
  onSelectDie: (dieIndex: number) => void;
};

type BetrayalHouseDice3DGroupProps = {
  roll: BetrayalRecentRollState;
  className?: string;
  locale: string;
  canvasTestId: string;
  animateInitialRoll?: boolean;
  animateRerollMotion?: boolean;
  styleProfile?: DiceBoxStyleProfile;
  visualScale?: number;
  rerollSelection?: RecentRollRerollSelection | null;
  onDiceSettledChange?: (rollId: string, settled: boolean) => void;
};

export function BetrayalHouseDice3DGroup({
  roll,
  className = "",
  canvasTestId,
  animateInitialRoll = true,
  animateRerollMotion = true,
  rerollSelection,
  styleProfile = BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
  visualScale = 1,
  onDiceSettledChange,
}: BetrayalHouseDice3DGroupProps) {
  const rollDice = roll.dice;
  const reroll = roll.lastRabbitFootRerollDieIndex != null;
  const trayProfile = React.useMemo(
    () => getHouseThrowProfile(rollDice.length, reroll, styleProfile),
    [rollDice.length, reroll, styleProfile],
  );
  const diceSignature = rollDice.join(",");
  const diceInputs = React.useMemo(
    () =>
      rollDice.map((pip, index) => ({
        id: index + 1,
        value: resolveBetrayalHouseD6Face(pip),
      })),
    [rollDice],
  );
  const physicalD6Faces = React.useMemo(
    () => rollDice.map(resolveBetrayalHouseD6Face),
    [rollDice],
  );
  const dieSkins = React.useMemo(
    () =>
      rollDice.map((pip) =>
        createBetrayalHouseDiceSkin(normalizeBetrayalHouseRuleValue(pip)),
      ),
    [rollDice],
  );
  const rerollingDieIndex = roll.lastRabbitFootRerollDieIndex ?? null;
  const rollMotionId = buildRecentRollDisplayKey(roll) ?? roll.id;
  const consumedRabbitFootSignature = roll.consumedRabbitFootCardIds.join(",");
  const previousRerollDice = roll.lastRabbitFootRerollPreviousDice;
  const previousRerollDiceSignature = previousRerollDice?.join(",") ?? "";
  const previousRerollPhysicalFaces = React.useMemo(
    () => (previousRerollDice ?? []).map(resolveBetrayalHouseD6Face),
    [previousRerollDice],
  );
  const diceMotion = React.useMemo(
    () => {
      if (rerollingDieIndex !== null) {
        if (!animateRerollMotion) {
          return { type: "settled" as const };
        }
        return {
          type: "reroll" as const,
          id: [
            roll.id,
            "rabbit-foot",
            rerollingDieIndex,
            consumedRabbitFootSignature,
            previousRerollDiceSignature,
            diceSignature,
          ].join("::"),
          dieIds: [rerollingDieIndex + 1],
          previousValues:
            previousRerollPhysicalFaces.length === rollDice.length
              ? previousRerollPhysicalFaces
              : undefined,
        };
      }
      if (animateInitialRoll) {
        return { type: "roll" as const, id: rollMotionId };
      }
      return { type: "settled" as const };
    },
    [
      animateInitialRoll,
      animateRerollMotion,
      consumedRabbitFootSignature,
      diceSignature,
      previousRerollDiceSignature,
      previousRerollPhysicalFaces,
      rerollingDieIndex,
      rollDice.length,
      roll.id,
      rollMotionId,
    ],
  );

  const [hasPhysicsState, setHasPhysicsState] = React.useState(false);
  const [physicsStates, setPhysicsStates] = React.useState<DicePhysicsState[]>(
    [],
  );
  const [physicsSettled, setPhysicsSettled] = React.useState(rollDice.length === 0);
  const lastPlayedDiceMotionIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!hasPhysicsState || diceMotion.type === "settled" || rollDice.length === 0) {
      return;
    }
    const motionAudioId = `${diceMotion.type}:${diceMotion.id}`;
    if (lastPlayedDiceMotionIdRef.current === motionAudioId) {
      return;
    }
    lastPlayedDiceMotionIdRef.current = motionAudioId;
    const key =
      diceMotion.type === "reroll"
        ? BETRAYAL_REROLL_KEY
        : rollDice.length >= 5
          ? BETRAYAL_DICE_MANY_ROLL_KEY
          : BETRAYAL_DICE_ROLL_KEYS[rollDice.length % BETRAYAL_DICE_ROLL_KEYS.length];
    playSound(key);
  }, [diceMotion, rollDice.length, hasPhysicsState]);
  React.useEffect(() => {
    setHasPhysicsState(false);
    setPhysicsStates([]);
    setPhysicsSettled(rollDice.length === 0);
  }, [diceSignature, roll.id, rollDice.length]);
  const visibleRuleValues = React.useMemo(
    () =>
      rollDice.map((pip, index) => {
        const physicalValue = physicsStates[index]?.value;
        return physicalValue
          ? (BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[physicalValue] ??
              normalizeBetrayalHouseRuleValue(pip))
          : normalizeBetrayalHouseRuleValue(pip);
      }),
    [physicsStates, rollDice],
  );
  const allowedRerollDieIndices = rerollSelection?.allowedDieIndices;
  const selectableDiceTargets = React.useMemo(() => {
    const allowedDieIndexSet = allowedRerollDieIndices
      ? new Set(allowedRerollDieIndices)
      : null;
    const physicsTargets = physicsStates
      .map((state) => ({
        dieIndex: state.id - 1,
        layout: state.layout,
        source: "physics" as const,
      }))
      .filter(
        (target) =>
          target.dieIndex >= 0 &&
          target.dieIndex < rollDice.length &&
          (!allowedDieIndexSet || allowedDieIndexSet.has(target.dieIndex)),
      );

    if (physicsTargets.length > 0) {
      return physicsTargets;
    }

    const spacing = 82;
    const totalWidth = Math.max(0, (rollDice.length - 1) * spacing);
    return rollDice
      .map((_, dieIndex) => ({
        dieIndex,
        layout: {
          id: dieIndex + 1,
          x: 0,
          y: 0,
          width: 64,
          height: 64,
          minX: 0,
          maxX: 0,
          minY: 0,
          maxY: 0,
          rotateX: 0,
          rotateY: 0,
          rotateZ: 0,
        },
        fallbackStyle: {
          left: `calc(50% + ${dieIndex * spacing - totalWidth / 2}px)`,
          top: "50%",
        },
        source: "fallback-projection" as const,
      }))
      .filter(
        (target) => !allowedDieIndexSet || allowedDieIndexSet.has(target.dieIndex),
      );
  }, [allowedRerollDieIndices, physicsStates, rollDice]);
  const selectedRerollDieIndex = rerollSelection?.selectedDieIndex ?? null;
  const highlightedRerollDice = React.useMemo<DicePhysicsHighlightState[]>(
    () => {
      if (!rerollSelection) return [];
      return selectableDiceTargets.map((target) => {
        const isSelected = selectedRerollDieIndex === target.dieIndex;
        return {
          dieId: target.dieIndex + 1,
          variant: isSelected ? "selected" : "candidate",
          color: isSelected
            ? BETRAYAL_REROLL_HIGHLIGHT_SELECTED_COLOR
            : BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_COLOR,
          scale: isSelected
            ? BETRAYAL_REROLL_HIGHLIGHT_SELECTED_SCALE
            : BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_SCALE,
          opacity: isSelected
            ? BETRAYAL_REROLL_HIGHLIGHT_SELECTED_OPACITY
            : BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_OPACITY,
        };
      });
    },
    [rerollSelection, selectableDiceTargets, selectedRerollDieIndex],
  );
  const handleRerollTargetKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>, dieIndex: number) => {
      if (!rerollSelection) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      rerollSelection.onSelectDie(dieIndex);
    },
    [rerollSelection],
  );

  return (
    <div
      data-dice-view="overhead"
      data-testid="betrayal-house-dice-3d-group"
      data-render-mode="betrayal-house-dice-box-visible"
      data-dice-tray-style="transparent-virtual"
      data-dice-surface-mode={
        styleProfile.surface === "transparent-virtual"
          ? "transparent-virtual"
          : "theme-surface"
      }
      data-dice-physics-ready={hasPhysicsState ? "true" : "false"}
      data-dice-physics-motion={physicsSettled ? "settled" : "rolling"}
      data-dice-preload-state="none"
      data-dice-physics-state-count={physicsStates.length}
      data-dice-count={roll.dice.length}
      data-dice-rule-values={roll.dice.join(",")}
      data-dice-visible-rule-values={visibleRuleValues.join(",")}
      data-dice-rule-subtotal={roll.dice.reduce((sum, pip) => sum + pip, 0)}
      data-dice-physical-d6-faces={physicalD6Faces.join(",")}
      data-dice-rerolling-die-index={rerollingDieIndex ?? undefined}
      data-dice-debug-key={canvasTestId}
      data-dice-boundary-highlight="subtle-open-stage"
      className={`relative min-h-0 bg-transparent ${
        styleProfile.surface === "transparent-virtual"
          ? "overflow-visible rounded-none"
          : "overflow-hidden rounded-[18px]"
      } ${className}`}
      style={
        visualScale !== 1
          ? {
              transform: `scale(${visualScale})`,
              transformOrigin: "center center",
            }
          : undefined
      }
    >
      <div
        aria-hidden="true"
        data-testid="betrayal-house-dice-tray-surface"
        data-dice-tray-surface="transparent"
        className={`pointer-events-none absolute inset-0 z-0 bg-transparent ${
          styleProfile.surface === "transparent-virtual"
            ? "rounded-none"
            : "rounded-[18px]"
        }`}
      />
      <div
        aria-hidden="true"
        data-testid="betrayal-house-dice-boundary-highlight"
        data-dice-boundary-highlight="runtime-visible"
        className="pointer-events-none absolute inset-[10px] z-30 rounded-[28px]"
        style={{
          backgroundImage: "none",
          border: "0",
          boxShadow: "none",
        }}
      />
      <ThrowingTray />
      <DiceBoxPhysicsSource
        dice={diceInputs}
        motion={diceMotion}
        styleProfile={trayProfile}
        dieSkins={dieSkins}
        requireDieSkins
        highlightedDice={highlightedRerollDice}
        settledIdentity={rollMotionId}
        testId="betrayal-house-dice-physics-source"
        canvasTestId={canvasTestId}
        rendererMode="debug-visible"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        dataAttributes={{
          "data-dice-face-system": BETRAYAL_HOUSE_DICE_FACE_SYSTEM,
          "data-dice-model-source":
            "dice-box-d6-with-betrayal-0-0-1-1-2-2-face-skin",
        }}
        onPhysicsStatesChange={(states) => {
          setHasPhysicsState(
            roll.dice.length > 0 && states.length >= roll.dice.length,
          );
          setPhysicsStates(states);
        }}
        onSettledChange={(settled, identity) => {
          if (!identity || identity === rollMotionId) {
            setPhysicsSettled(settled);
          }
          onDiceSettledChange?.(identity ?? rollMotionId, settled);
        }}
      />
      {hasPhysicsState ? (
        <div
          data-testid="betrayal-house-dice-readable-faces"
          data-visual-layer="diagnostic-only"
          className="sr-only"
        >
          {physicsStates.map((state) => {
            const dieIndex = state.id - 1;
            const ruleValue =
              visibleRuleValues[dieIndex] ??
              normalizeBetrayalHouseRuleValue(roll.dice[dieIndex] ?? 0);
            const visualSize = Math.max(
              28,
              Math.min(
                46,
                Math.min(
                  state.layout.visualWidth ?? state.layout.width,
                  state.layout.visualHeight ?? state.layout.height,
                ) * 0.78,
              ),
            );
            const faceText =
              ruleValue === 0 ? "0" : ruleValue === 1 ? "●" : "●●";
            return (
              <span
                key={`${roll.id}-readable-face-${state.id}`}
                data-testid={`betrayal-house-dice-readable-face-${dieIndex}`}
                data-rule-value={ruleValue}
                data-projected-x={Math.round(state.layout.x)}
                data-projected-y={Math.round(state.layout.y)}
                data-projected-size={Math.round(visualSize)}
              >
                {faceText}
              </span>
            );
          })}
        </div>
      ) : null}
      {rerollSelection ? (
        <div
          data-testid="betrayal-rabbit-foot-dice"
          data-reroll-target-count={selectableDiceTargets.length}
          data-reroll-highlight-renderer={BETRAYAL_REROLL_HIGHLIGHT_RENDERER}
          data-reroll-target-outline-renderer={BETRAYAL_REROLL_TARGET_OUTLINE_RENDERER}
          data-reroll-visual-contract={BETRAYAL_REROLL_VISUAL_CONTRACT}
          data-reroll-highlight-candidate-scale={BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_SCALE.toFixed(3)}
          data-reroll-highlight-selected-scale={BETRAYAL_REROLL_HIGHLIGHT_SELECTED_SCALE.toFixed(3)}
          className="pointer-events-none absolute inset-0 z-20"
        >
          {selectableDiceTargets.map((target) => {
            const isSelectedRerollTarget =
              rerollSelection.selectedDieIndex === target.dieIndex;
            const targetVisibleSize = getBetrayalRerollTargetVisibleSize(
              target.layout,
            );
            const targetOutlineSize = getBetrayalRerollTargetOutlineSize(
              target.layout,
            );
            const targetOutlineGeometry =
              getBetrayalRerollTargetOutlineGeometry(target.layout);
            const targetHitSize = getBetrayalRerollTargetHitSize(target.layout);
            const targetVisualCenter = getBetrayalRerollTargetVisualCenter(
              target.layout,
            );
            const targetVisualRotation =
              getBetrayalRerollTargetVisualRotation(target.layout);
            const targetProjectedWidth = Math.max(
              1,
              "visualWidth" in target.layout
                ? target.layout.visualWidth ?? target.layout.width
                : target.layout.width,
            );
            const targetProjectedHeight = Math.max(
              1,
              "visualHeight" in target.layout
                ? target.layout.visualHeight ?? target.layout.height
                : target.layout.height,
            );
            const targetWidth = Math.max(1, targetHitSize.width);
            const targetHeight = Math.max(1, targetHitSize.height);
            const targetMaxSize = Math.max(
              targetOutlineSize.width,
              targetOutlineSize.height,
            );
            const targetOutlineStrokeWidth = isSelectedRerollTarget
              ? BETRAYAL_REROLL_TARGET_SELECTED_STROKE_WIDTH
              : BETRAYAL_REROLL_TARGET_CANDIDATE_STROKE_WIDTH;
            const targetOutlineColor = isSelectedRerollTarget
              ? "#ff2dfb"
              : "#00e7ff";
            const targetOutlineOpacity = isSelectedRerollTarget ? 0.98 : 0.88;
            const targetOutlineGlow = isSelectedRerollTarget
              ? "drop-shadow(0 0 7px rgba(255,45,251,0.78))"
              : "drop-shadow(0 0 5px rgba(0,231,255,0.62))";
            const targetOutlinePoints = targetOutlineGeometry.absolutePoints
              .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
              .join(" ");
            return (
              <div
                key={`${roll.id}-reroll-target-${target.dieIndex}`}
                role="button"
                tabIndex={0}
                aria-pressed={isSelectedRerollTarget}
                aria-label={rerollSelection.getDieActionLabel(target.dieIndex)}
                title={rerollSelection.getDieActionLabel(target.dieIndex)}
                data-testid={`betrayal-house-dice-reroll-target-${target.dieIndex}`}
                data-reroll-target-rotate-z={targetVisualRotation.toFixed(4)}
                data-reroll-target-outline-rotate-z={targetVisualRotation.toFixed(4)}
                data-reroll-target-source={target.source}
                data-reroll-target-center-source={BETRAYAL_REROLL_TARGET_CENTER_SOURCE}
                data-reroll-target-shape="die-face"
                data-reroll-target-selected={isSelectedRerollTarget ? "true" : "false"}
                data-reroll-target-box-size={targetMaxSize.toFixed(2)}
                data-reroll-target-hit-width={targetWidth.toFixed(2)}
                data-reroll-target-hit-height={targetHeight.toFixed(2)}
                data-reroll-target-visual-width={targetVisibleSize.width.toFixed(2)}
                data-reroll-target-visual-height={targetVisibleSize.height.toFixed(2)}
                data-reroll-target-projected-width={targetProjectedWidth.toFixed(2)}
                data-reroll-target-projected-height={targetProjectedHeight.toFixed(2)}
                data-reroll-target-outline-width={targetOutlineSize.width.toFixed(2)}
                data-reroll-target-outline-height={targetOutlineSize.height.toFixed(2)}
                data-reroll-target-outline-gap={BETRAYAL_REROLL_TARGET_OUTLINE_GAP.toFixed(2)}
                data-reroll-target-outline-expand-px={BETRAYAL_REROLL_TARGET_OUTLINE_EXPAND_PX.toFixed(2)}
                data-reroll-target-outline-paint={BETRAYAL_REROLL_TARGET_OUTLINE_RENDERER}
                data-reroll-target-outline-point-count={targetOutlineGeometry.absolutePoints.length}
                data-reroll-target-outline-points={targetOutlinePoints}
                data-reroll-target-highlight-renderer={BETRAYAL_REROLL_HIGHLIGHT_RENDERER}
                data-reroll-target-visual-contract={BETRAYAL_REROLL_VISUAL_CONTRACT}
                data-reroll-target-visual-layer="transparent-hitbox-only"
                className="group pointer-events-auto absolute outline-none"
                style={{
                  left:
                    target.source === "fallback-projection"
                      ? target.fallbackStyle.left
                      : `${targetVisualCenter.x}px`,
                  top:
                    target.source === "fallback-projection"
                      ? target.fallbackStyle.top
                      : `${targetVisualCenter.y}px`,
                  width: `${targetWidth}px`,
                  height: `${targetHeight}px`,
                  transform: "translate(-50%, -50%)",
                  transformOrigin: "center center",
                }}
                onClick={() => rerollSelection.onSelectDie(target.dieIndex)}
                onKeyDown={(event) => {
                  handleRerollTargetKeyDown(event, target.dieIndex);
                }}
              >
                <span className="sr-only">
                  {rerollSelection.getDieActionLabel(target.dieIndex)}
                </span>
                <svg
                  aria-hidden="true"
                  data-testid={`betrayal-house-dice-reroll-outline-${target.dieIndex}`}
                  data-reroll-target-face-outline="true"
                  data-reroll-target-outline-state={
                    isSelectedRerollTarget ? "selected" : "candidate"
                  }
                  data-reroll-target-outline-renderer={BETRAYAL_REROLL_TARGET_OUTLINE_RENDERER}
                  className="pointer-events-none absolute inset-0 overflow-visible"
                  viewBox={`0 0 ${targetOutlineGeometry.width.toFixed(2)} ${targetOutlineGeometry.height.toFixed(2)}`}
                  style={{
                    filter: targetOutlineGlow,
                  }}
                >
                  <path
                    data-reroll-target-outline-stroke="true"
                    d={targetOutlineGeometry.path}
                    fill="none"
                    fillOpacity={0}
                    stroke={targetOutlineColor}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={targetOutlineStrokeWidth}
                    opacity={targetOutlineOpacity}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="sr-only">
        {roll.dice.map((pip, dieIndex) => (
          <span
            key={`${roll.id}-${dieIndex}`}
            data-testid={`betrayal-recent-roll-die-${dieIndex}`}
            data-render-mode="betrayal-house-die-dice-box-visible"
            data-dice-physics-source={
              hasPhysicsState ? "dice-box-threejs" : "pending"
            }
            data-rule-value={pip}
            data-physical-d6-face={physicalD6Faces[dieIndex]}
          >
            {pip}
          </span>
        ))}
      </div>
    </div>
  );
}
