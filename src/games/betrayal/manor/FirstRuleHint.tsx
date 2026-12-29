import React from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import "./lesson.css";

type Topic = "trade" | "attack" | "monster";
const shown = new Set<Topic>();

export function FirstRuleHint({ topic }: { topic: Topic | null }) {
    return topic ? <Hint key={topic} topic={topic} /> : null;
}

function Hint({ topic }: { topic: Topic }) {
    const { t } = useTranslation("game-betrayal");
    const key = "betrayal:rule-hint:v1:" + topic;
    const [open, setOpen] = React.useState(() => {
        if (shown.has(topic)) return false;
        try { return !localStorage.getItem(key); } catch { return true; }
    });
    const dismiss = React.useCallback(() => {
        shown.add(topic);
        try { localStorage.setItem(key, "1"); } catch { /* Session only. */ }
        setOpen(false);
    }, [key, topic]);
    React.useEffect(() => {
        if (!open) return;
        const timer = window.setTimeout(dismiss, 10000);
        return () => window.clearTimeout(timer);
    }, [open, dismiss]);
    if (!open) return null;
    return <aside className="manor-tip" role="status">
        {t(`tutorial.hints.${topic}`)}
        <button type="button" aria-label={t("tutorial.hints.close")} onClick={dismiss}><X size={18} /></button>
    </aside>;
}
