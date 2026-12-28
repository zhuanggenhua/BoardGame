import React from "react";
import { useTranslation } from "react-i18next";
import type { BetrayalInventoryCard } from "./game";

interface Props {
  item?: BetrayalInventoryCard | null;
  exchange: { partner?: string; give: string; receive: string; committed: boolean } | null;
  onInspect: (id: string) => void;
  onCancel: () => void;
}

export function DecisionSlip({ item, exchange, onInspect, onCancel }: Props) {
  const { t } = useTranslation("game-betrayal");
  if (!exchange && !item) return null;
  return (
    <div className="house-choice" data-testid="betrayal-decision-slip">
      {exchange ? (
        <div className="house-offer" aria-live="polite">
          {item && !exchange.committed ? (
            <button type="button" onClick={() => onInspect(item.id)} data-testid="betrayal-read-held-card">
              <small>{t("study.give")}</small>{exchange.give || item.name}<small>{t("study.inspect")}</small>
            </button>
          ) : <span><small>{t("study.give")}</small>{exchange.give || "—"}</span>}
          <strong><i aria-hidden="true">⇄</i>{exchange.partner || t("study.partner")}</strong>
          <span><small>{t("study.receive")}</small>{exchange.receive || "—"}</span>
        </div>
      ) : item && (
        <button type="button" onClick={() => onInspect(item.id)} data-testid="betrayal-read-held-card">
          <strong>{item.name}</strong><small>{t("study.inspect")}</small>
        </button>
      )}
      {!exchange?.committed && <button type="button" data-testid="betrayal-clear-decision"
        onClick={onCancel} aria-label={t("study.clear")} title={t("study.clear")}>×</button>}
    </div>
  );
}

interface MapFocusProps {
  targets: { id: string; name: string }[];
  onFocus: (id: string) => void;
}

export function MapFocusStrip({ targets, onFocus }: MapFocusProps) {
  const { t } = useTranslation("game-betrayal");
  if (!targets.length) return null;
  return (
    <div className="house-choice house-focus" role="group" aria-label={t("study.locate")}>
      <small>{t("study.locate")}</small>
      {targets.map(({ id, name }) => (
        <button type="button" key={id} onClick={() => onFocus(id)}>{name}</button>
      ))}
    </div>
  );
}
