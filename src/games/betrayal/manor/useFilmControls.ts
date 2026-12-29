import { useEffect, useRef, useState } from "react";
import "./prologue.css";

export function useFilmControls(pinned: boolean) {
  const [visible, setVisible] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function reveal() {
    setVisible(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setVisible(false), 1800);
  }

  return {
    "data-controls": pinned || visible ? "shown" : "hidden",
    onPointerMove: reveal,
    onPointerDown: reveal,
  };
}
