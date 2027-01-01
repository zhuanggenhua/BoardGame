import React from "react";
import { ShieldCheck, Skull } from "lucide-react";
import { useTranslation } from "react-i18next";

export const PublicTraitor = React.createContext<string | null>(null);

export function SideMark({ playerId, traitorOnly = false }: { playerId: string; traitorOnly?: boolean }) {
  const id = React.useContext(PublicTraitor);
  const { t } = useTranslation("game-betrayal");
  if (!id || (traitorOnly && id !== playerId)) return null;
  const hostile = id === playerId;
  const Icon = hostile ? Skull : ShieldCheck;
  return (
    <span className="manor-side" data-side={hostile ? "traitor" : "hero"}>
      <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
      {t(hostile ? "board.hud.traitorSide" : "board.hud.heroSide")}
    </span>
  );
}
