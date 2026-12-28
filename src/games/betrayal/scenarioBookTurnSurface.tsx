import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  isScenarioReaderCinematicSection, resolveScenarioBookSpreadPages, SCENARIO_BOOK_TURN_DURATION_MS,
  type ScenarioBookTurnSnapshot, type ScenarioReaderPage,
} from "./scenarioReader";
import { bendLeaf } from "./manor/bendLeaf";
import "./manor/folio.css";

type Direction = "back" | "forward";
type Spread = ScenarioBookTurnSnapshot["fromPages"];
type Movement = ScenarioBookTurnSnapshot & { direction: Direction };
type LeafProps = {
  page: ScenarioReaderPage | null;
  side: number;
  caption: string;
  offset: React.MutableRefObject<Map<string, number>>;
  copy?: boolean;
};

function Leaf({ page, side, caption, offset, copy }: LeafProps) {
  const { t } = useTranslation("game-betrayal");
  const mark = (name: string) => copy ? undefined : "betrayal-scenario-" + name;
  const scroll = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (page && scroll.current) scroll.current.scrollTop = offset.current.get(page.id) ?? 0;
  }, [page?.id, offset]);
  return (
    <section className="folio-paper" data-side={side}
      data-testid={mark("book-page-" + (page?.id ?? "blank-" + side))}>
      <div className="folio-head">
        <b data-testid={mark("reader-page-label-desktop-" + (side ? "right" : "left"))}>
          {page && String(page.pageNumber).padStart(2,"0")}
        </b>
        <span>{caption}</span>
      </div>
      <div className="folio-scroll" data-testid={page ? mark("reader-body-scroll") : undefined}
        ref={scroll} onScroll={copy ? undefined : e => {
          if (page) offset.current.set(page.id, e.currentTarget.scrollTop);
        }}>
        {page?.sections?.map(section => (
          <section key={section.id} data-testid={mark("book-section-" + section.id)}
            data-cinematic-narration={isScenarioReaderCinematicSection(section.id) ? "opening" : undefined}>
            <h2 data-testid={mark("book-section-title-" + section.id)}>{t(section.labelKey)}</h2>
            {t(section.bodyKey).split(/\n\s*\n/).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
        ))}
        {!page && <div className="folio-end" aria-hidden="true">❦</div>}
      </div>
      <div className="folio-tail" aria-hidden="true">◆</div>
    </section>
  );
}

const segments = 26;
type Motion = { amount: number; returning: boolean; dragging: boolean };

// Only the turning leaf bends. Its recto and verso come from the same
// filtered spreads as the two flat pages. No alternate text layout.
function TurningLeaf({ movement, caption, offset, motion, finish }: {
  movement: Movement; caption: string; offset: LeafProps["offset"];
  motion: React.MutableRefObject<Motion>; finish: () => void;
}) {
  const { direction, fromPages, toPages } = movement;
  const face = direction === "forward" ? 1 : 0;
  const sign = face === 1 ? 1 : -1;
  const stage = React.useRef<HTMLDivElement>(null);
  const end = React.useRef(finish);
  React.useLayoutEffect(() => { end.current = finish; });
  React.useLayoutEffect(() => {
    const scene = stage.current!;
    const casts = scene.querySelectorAll<HTMLElement>(".folio-strip");
    const shadow = scene.querySelector<HTMLElement>(".folio-shadow")!;
    const state = motion.current;
    let width = 0, eye = 0;
    const resize = () => {
      width = scene.clientWidth / 2;
      // The raised edge can reach one page width above the desk. Keep its
      // projected top and bottom within the binding, even on tall pages.
      const margin = scene.closest<HTMLElement>(".folio-desk")!.offsetTop;
      eye = width * (1 + scene.clientHeight * .53 / Math.max(1, margin - 1));
      scene.style.perspective = eye + "px";
    };
    resize();
    window.addEventListener("resize", resize);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    function paint(t: number) {
      const lift = Math.sin(t * Math.PI);
      const shape = bendLeaf(t, segments, width);
      const spread = width / segments;
      scene.dataset.flipProgressRaw = t.toFixed(4);
      scene.dataset.turnReady = "true";
      scene.dataset.turnAnimating = String(t > 0 && t < 1);
      for (let i = 0; i < segments; i++) {
        const { x, z, angle } = shape[i];
        const strip = casts[i];
        const normal = Math.cos(angle) * (eye - z) + x * Math.sin(angle);
        strip.style.transform = "translate3d(" + sign * x + "px,0," + z + "px) rotateY(" +
          -sign * angle + "rad) translateX(" + (face ? 0 : -spread) + "px)";
        const shade = Math.min(.56, .57 * (1 - Math.abs(normal / eye))) * lift;
        strip.style.setProperty("--dim", String(shade));
        strip.style.setProperty("--gleam", String(.16 * lift * Math.pow(Math.cos(angle - 1.05), 12)));
      }
      const edge = shape[segments - 1];
      const reach = Math.min(width, Math.abs(edge.x) + width * (.18 * lift + 1 / segments));
      shadow.style.transform = "scaleX(" + (edge.x * sign < 0 ? -1 : 1) + ")";
      shadow.style.width = reach + "px";
      shadow.style.opacity = String(lift * .64);
    }
    let frame = 0, origin = state.amount, start = -1;
    const tick = (now: number) => {
      const hold = (window as Window & { __BG_HOME_V2_E2E_HOLD_PROGRESS__?: number }).__BG_HOME_V2_E2E_HOLD_PROGRESS__;
      if (state.dragging || typeof hold === "number") {
        if (typeof hold === "number") state.amount = Math.min(.99, Math.max(.01, hold));
        origin = state.amount;
        start = -1;
      } else {
        if (start < 0) start = now;
        const target = state.returning ? 0 : 1;
        const length = Math.max(110, Math.abs(target - origin) * SCENARIO_BOOK_TURN_DURATION_MS);
        const t = reduced ? 1 : Math.min(1, (now - start) / length);
        const ease = origin ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
        state.amount = origin + (target - origin) * ease;
        if (t === 1) { end.current(); return; }
      }
      paint(state.amount);
      frame = requestAnimationFrame(tick);
    };
    paint(state.amount);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); };
  }, [motion, sign, face]);
  const common = { caption, offset, copy: true };
  return (
    <div className="folio-motion" aria-hidden="true"
      data-testid="betrayal-scenario-book-turning-sheet" data-flip-direction={direction}
      data-flip-implementation="bound-leaf" data-flip-from-page={fromPages.map(p=>p?.id).join(",")}
      data-flip-to-page={toPages.map(p=>p?.id).join(",")}>
      {[0, 1].map(side => <Leaf {...common} key={side} side={side}
        page={side === face ? toPages[side] : fromPages[side]} />)}
      <div ref={stage} className="folio-mesh" data-testid="betrayal-scenario-book-real-flip-stage">
        <div className="folio-shadow" />
        {Array.from({length:segments}, (_, index) => (
          <div className="folio-strip" key={index} style={{width: "calc(" + 50 / segments + "% + .8px)"}}>
            {[face, 1-face].map(side => (
              <div className="folio-slice" key={side} data-reverse={side !== face}>
                <div style={{ width: "calc(" + segments * 100 + "% - " + segments * .8 + "px)",
                  transform: "translateX(" + -100 * (side ? index : segments - 1 - index) / segments + "%)" }}>
                  {side === face && !fromPages.some(Boolean)
                    ? <div className="folio-cover"><span>✧</span>{caption}</div>
                    : <Leaf {...common} side={side} page={side === face ? fromPages[side] : toPages[side]} />}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function idle(): Motion { return { amount: 0, dragging: false, returning: false }; }

export function ScenarioFolio({ pages, current, caption, direction, snapshot, canGoBack, canAdvance, turn, complete }: {
  pages: ScenarioReaderPage[]; current: Spread; caption: string;
  direction: Direction | null; snapshot: ScenarioBookTurnSnapshot | null;
  canGoBack: boolean; canAdvance: boolean; turn: (direction: Direction) => void; complete?: () => void;
}) {
  const { t } = useTranslation("game-betrayal");
  const motion = React.useRef<Motion>(idle());
  const offset = React.useRef(new Map<string, number>());
  const [preview, setPreview] = React.useState<Movement | null>(null);
  const gesture = React.useRef<{ id: number; at: number; span: number } | null>(null);
  const suppressClick = React.useRef(false);
  const active = direction && snapshot ? { direction, ...snapshot } : preview;
  useBookKeys(!active, canGoBack, canAdvance, turn);
  const finish = () => {
    motion.current = idle();
    setPreview(null);
    if (direction) complete?.();
  };
  const release = (e: React.PointerEvent, dir: Direction, aborted = false) => {
    if (e.pointerId !== gesture.current?.id) return;
    gesture.current = null;
    const m = motion.current;
    if (!m.dragging) return;
    m.dragging = false;
    suppressClick.current = true;
    if (aborted || m.amount < .23) m.returning = true;
    else turn(dir);
  };
  return <div className="folio-desk">
    {current.map((page, side) => <Leaf key={page?.id ?? side} {...{page, side, caption, offset}} />)}
    {active && <TurningLeaf movement={active} {...{caption, offset, motion, finish}} />}
    {(["back", "forward"] as const).map((dir, side) => {
      const label = t(side ? "board.scenario.readerNext" : "board.scenario.readerPrev");
      return <button type="button" key={dir} aria-label={label} title={label}
        className={"folio-turn " + dir} data-testid={"betrayal-scenario-reader-" + (side ? "next" : "prev") + "-zone"}
        disabled={!(side ? canAdvance : canGoBack) || !!direction}
        onPointerDown={e => {
          if (active || e.button !== 0 || !e.isPrimary) return;
          suppressClick.current = false;
          gesture.current = {id:e.pointerId, at:e.clientX, span:e.currentTarget.parentElement!.getBoundingClientRect().width};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const drag = gesture.current;
          if (!drag || drag.id !== e.pointerId || direction) return;
          const delta = (drag.at - e.clientX) * (side ? 1 : -1);
          if (!motion.current.dragging && delta < 5) return;
          if (!motion.current.dragging) {
            const position = Math.floor(((current[0]?.pageNumber ?? 1) - 1) / 2);
            setPreview({direction: dir, fromPages: current,
              toPages: resolveScenarioBookSpreadPages(pages, position + (side ? 1 : -1))});
          }
          motion.current.dragging = true;
          motion.current.amount = Math.min(.97, Math.max(0, delta / (drag.span * .76)));
        }}
        onPointerUp={e => release(e, dir)} onPointerCancel={e => release(e, dir, true)}
        onLostPointerCapture={e => release(e, dir, true)}
        onClick={e => {
          if (suppressClick.current && e.detail) { suppressClick.current = false; return; }
          if (!active) turn(dir);
        }}>
        {side ? <ChevronRight /> : <ChevronLeft />}
      </button>;
    })}
  </div>;
}

export function useBookKeys(
  active: boolean, canGoBack: boolean, canAdvance: boolean,
  turn: (direction: "back" | "forward") => void,
) {
  React.useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[contenteditable]")) return;
      const direction = event.key === "ArrowLeft" && canGoBack ? "back"
        : event.key === "ArrowRight" && canAdvance ? "forward" : null;
      if (!direction) return;
      event.preventDefault();
      turn(direction);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, canGoBack, canAdvance, turn]);
}
