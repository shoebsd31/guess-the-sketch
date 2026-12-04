import { useEffect, useRef, useState } from "react";
import type { GameSession, Snapshot } from "../live/session";
import type { Tool } from "../game/types";
import { DrawingCanvas, type CanvasHandle } from "../canvas/DrawingCanvas";
import { PlayerList } from "./PlayerList";
import { WordBar } from "./WordBar";
import { Toolbar, PALETTE, SIZES } from "./Toolbar";
import { Chat } from "./Chat";
import { Overlays } from "./Overlays";
import { TimerRing } from "./common";
import { useNow } from "./GameRoot";

export function GameScreen({ session, snap, compact }: { session: GameSession; snap: Snapshot; compact: boolean }) {
  const now = useNow(session, 200);
  const canvas = useRef<CanvasHandle>(null);
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState(PALETTE[0]);
  const [size, setSize] = useState(SIZES[1]);
  const [hist, setHist] = useState({ canUndo: false, canRedo: false, empty: true });
  const s = snap.state;
  const t = s.turn;
  const canDraw = snap.isActiveDrawer && s.phase === "drawing";
  const areaRef = useRef<HTMLDivElement>(null);
  const box = useFitBox(areaRef, !compact);

  // Reset tools to defaults at the start of each of my turns
  useEffect(() => {
    if (canDraw) {
      setTool("brush");
      setColor(PALETTE[0]);
      setSize(SIZES[1]);
    }
  }, [canDraw, t?.id]);

  // Keyboard shortcuts for the drawer
  useEffect(() => {
    if (!canDraw) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) canvas.current?.redo();
        else canvas.current?.undo();
      } else if ((e.ctrlKey || e.metaKey) && k === "y") {
        e.preventDefault();
        canvas.current?.redo();
      } else if (k === "b") setTool("brush");
      else if (k === "e") setTool("eraser");
      else if (k === "f") setTool("fill");
      else if (k === "[") setSize((v) => SIZES[Math.max(0, SIZES.indexOf(v) - 1)]);
      else if (k === "]") setSize((v) => SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(v) + 1)]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canDraw]);

  const timed = s.phase === "drawing" && s.phaseEndsAt;
  const remaining = timed ? s.phaseEndsAt! - now : 0;

  return (
    <div className={`game ${compact ? "compact" : ""}`}>
      {!compact && (
        <aside className="game-left">
          <PlayerList snap={snap} compact={false} />
        </aside>
      )}
      <div className="game-center">
        <div className="word-row">
          {s.phase === "gameOver" ? (
            <div className="wordbar"><span className="word-secret">🏁 Final results</span></div>
          ) : (
            <WordBar snap={snap} />
          )}
          <div className="timer-slot">{timed ? <TimerRing remaining={remaining} total={s.settings.drawTime * 1000} /> : null}</div>
        </div>
        {compact && <PlayerList snap={snap} compact />}
        <div className="board-area" ref={areaRef}>
          <div className="board-frame" style={{ width: box.w || "100%" }}>
            <DrawingCanvas ref={canvas} session={session} turnId={t?.id ?? null} canDraw={canDraw} tool={tool} color={color} size={size} onHistory={setHist} />
            <Overlays session={session} snap={snap} now={now} />
            {canDraw && hist.empty && <div className="board-hint">Start drawing! ✏️<br />No letters or numbers</div>}
          </div>
        </div>
        {canDraw && (
          <Toolbar
            tool={tool}
            color={color}
            size={size}
            canUndo={hist.canUndo}
            canRedo={hist.canRedo}
            empty={hist.empty}
            compact={compact}
            onTool={setTool}
            onColor={setColor}
            onSize={setSize}
            onUndo={() => canvas.current?.undo()}
            onRedo={() => canvas.current?.redo()}
            onClear={() => canvas.current?.clear()}
          />
        )}
      </div>
      <aside className="game-right">
        <Chat session={session} snap={snap} />
      </aside>
    </div>
  );
}

/** Largest 4:3 box that fits the board area (wide layout); full width in compact layout. */
function useFitBox(ref: React.RefObject<HTMLDivElement>, fit: boolean) {
  const [box, setBox] = useState({ w: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      const w = fit && H > 0 ? Math.min(W, Math.floor((H * 4) / 3)) : W;
      setBox((b) => (b.w === w ? b : { w }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fit]);
  return box;
}
