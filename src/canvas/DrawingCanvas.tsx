import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { CANVAS_H, CANVAS_W, type DrawAction, type InkMsg, type InkOp, type Tool } from "../game/types";
import type { GameSession } from "../live/session";
import { DrawModel, chunkActions } from "./model";
import { BG, clearCanvas, drawAction, drawStroke, rebuild } from "./render";

export interface CanvasHandle {
  undo(): void;
  redo(): void;
  clear(): void;
}

interface Props {
  session: GameSession;
  turnId: string | null;
  canDraw: boolean;
  tool: Tool;
  color: string;
  size: number;
  onHistory?: (h: { canUndo: boolean; canRedo: boolean; empty: boolean }) => void;
}

const FLUSH_MS = 40;
const sid = () => Math.random().toString(36).slice(2, 9);

export const DrawingCanvas = forwardRef<CanvasHandle, Props>(function DrawingCanvas(
  { session, turnId, canDraw, tool, color, size, onHistory },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const model = useRef(new DrawModel());
  const committed = useRef<HTMLCanvasElement>();
  const rendered = useRef(0);
  const queue = useRef<InkOp[]>([]);
  const scale = useRef(1);
  const raf = useRef(0);
  const drawing = useRef<{ id: string; lastX: number; lastY: number } | null>(null);
  const turnRef = useRef(turnId);
  const snapBuf = useRef<DrawAction[]>([]);
  const [hover, setHover] = useState(false);
  const props = useRef({ canDraw, tool, color, size, onHistory });
  props.current = { canDraw, tool, color, size, onHistory };

  /* ---------------- rendering ---------------- */
  const cctx = () => committed.current!.getContext("2d", { willReadFrequently: true })!;

  const schedule = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const view = viewRef.current;
      if (!view || !committed.current) return;
      const ctx = view.getContext("2d")!;
      const k = view.width / CANVAS_W;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(committed.current, 0, 0, view.width, view.height);
      const a = model.current.active;
      if (a) {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        drawStroke(ctx, a.c, a.w, a.p);
      }
    });
  };

  const notify = () => {
    const m = model.current;
    props.current.onHistory?.({ canUndo: m.canUndo, canRedo: m.canRedo, empty: m.isEmpty });
  };

  const applyOp = (op: InkOp) => {
    const res = model.current.apply(op);
    const acts = model.current.actions;
    if (res === "commit") {
      const ctx = cctx();
      for (let i = rendered.current; i < acts.length; i++) drawAction(ctx, acts[i]);
      rendered.current = acts.length;
    } else if (res === "rebuild") {
      rebuild(cctx(), acts);
      rendered.current = acts.length;
    }
    if (res !== "none") {
      schedule();
      if (res !== "active") notify();
    }
  };

  const resetAll = (actions: DrawAction[] = [], redo: DrawAction[] = [], active: DrawAction | null = null) => {
    model.current.reset(actions, redo);
    if (active && active.t === "stroke") model.current.active = { ...active, p: active.p.slice() };
    if (committed.current) {
      rebuild(cctx(), actions);
      rendered.current = actions.length;
    }
    schedule();
    notify();
  };

  /* ---------------- setup ---------------- */
  useLayoutEffect(() => {
    const c = document.createElement("canvas");
    c.width = CANVAS_W;
    c.height = CANVAS_H;
    committed.current = c;
    clearCanvas(c.getContext("2d")!);

    const wrap = wrapRef.current!;
    const ro = new ResizeObserver(() => {
      const view = viewRef.current!;
      const w = wrap.clientWidth;
      const h = Math.round((w * CANVAS_H) / CANVAS_W);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.style.height = `${h}px`;
      view.width = Math.round(w * dpr);
      view.height = Math.round(h * dpr);
      scale.current = w / CANVAS_W;
      schedule();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New turn → clean canvas; viewers ask the drawer for what's already drawn (late join / reconnect).
  useEffect(() => {
    turnRef.current = turnId;
    resetAll();
    drawing.current = null;
    queue.current = [];
    if (!turnId || canDraw) return;
    const t1 = setTimeout(() => session.sendInk({ kind: "syncReq", turnId }), 250);
    return () => clearTimeout(t1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnId]);

  // Incoming ink
  useEffect(() => {
    return session.onInk((msg: InkMsg, fromClient: string) => {
      if (msg.turnId !== turnRef.current) return;
      const me = session.getSnapshot().me;
      if (msg.kind === "ops") {
        if (props.current.canDraw) return; // drawer is the source of truth
        msg.ops.forEach(applyOp);
      } else if (msg.kind === "syncReq") {
        if (!props.current.canDraw) return;
        const m = model.current;
        const chunks = chunkActions(m.actions);
        const total = Math.max(1, chunks.length);
        for (let i = 0; i < total; i++) {
          session.sendInk({
            kind: "snap",
            turnId: msg.turnId,
            to: fromClient,
            seq: i,
            total,
            actions: chunks[i] ?? [],
            redo: i === total - 1 ? m.redo.slice(-20) : [],
            active: i === total - 1 ? m.active : null,
          });
        }
      } else if (msg.kind === "snap") {
        if (props.current.canDraw || msg.to !== me?.clientId) return;
        if (msg.seq === 0) snapBuf.current = [];
        snapBuf.current.push(...msg.actions);
        if (msg.seq === msg.total - 1) resetAll(snapBuf.current, msg.redo, msg.active);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Batch & send local ops
  useEffect(() => {
    if (!canDraw) return;
    const iv = setInterval(() => {
      if (!queue.current.length || !turnRef.current) return;
      const ops = queue.current;
      queue.current = [];
      session.sendInk({ kind: "ops", turnId: turnRef.current, ops });
    }, FLUSH_MS);
    return () => clearInterval(iv);
  }, [canDraw, session]);

  /* ---------------- local drawing ---------------- */
  const local = (op: InkOp) => {
    applyOp(op);
    const q = queue.current;
    const last = q[q.length - 1];
    if (op.t === "a" && last && last.t === "a" && last.id === op.id) last.p.push(...op.p);
    else if (op.t === "a" && last && last.t === "s" && last.id === op.id) last.p.push(...op.p);
    else q.push(op.t === "a" || op.t === "s" ? { ...op, p: op.p.slice() } : op);
  };

  useImperativeHandle(ref, () => ({
    undo: () => props.current.canDraw && local({ t: "u" }),
    redo: () => props.current.canDraw && local({ t: "r" }),
    clear: () => props.current.canDraw && !model.current.isEmpty && local({ t: "x", id: sid() }),
  }));

  const toLogical = (e: { clientX: number; clientY: number }) => {
    const r = viewRef.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * CANVAS_W;
    const y = ((e.clientY - r.top) / r.height) * CANVAS_H;
    return [Math.round(Math.min(CANVAS_W, Math.max(0, x))), Math.round(Math.min(CANVAS_H, Math.max(0, y)))];
  };

  const onDown = (e: React.PointerEvent) => {
    if (!props.current.canDraw || e.button > 0) return;
    e.preventDefault();
    const [x, y] = toLogical(e);
    const { tool, color, size } = props.current;
    if (tool === "fill") {
      local({ t: "f", id: sid(), x, y, c: color });
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const id = sid();
    drawing.current = { id, lastX: x, lastY: y };
    local({ t: "s", id, c: tool === "eraser" ? BG : color, w: tool === "eraser" ? Math.max(size * 1.6, 14) : size, p: [x, y] });
  };

  const onMove = (e: React.PointerEvent) => {
    moveCursor(e);
    const d = drawing.current;
    if (!d) return;
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    const pts: number[] = [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      const [x, y] = toLogical(ev);
      if (Math.hypot(x - d.lastX, y - d.lastY) < 2) continue;
      d.lastX = x;
      d.lastY = y;
      pts.push(x, y);
    }
    if (pts.length) local({ t: "a", id: d.id, p: pts });
  };

  const onUp = () => {
    const d = drawing.current;
    if (!d) return;
    drawing.current = null;
    local({ t: "e", id: d.id });
  };

  const moveCursor = (e: React.PointerEvent) => {
    const el = cursorRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    const r = wrap.getBoundingClientRect();
    el.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
  };

  const { tool: curTool, size: curSize } = props.current;
  const cursorPx = Math.max(6, (curTool === "eraser" ? Math.max(curSize * 1.6, 14) : curSize) * scale.current);

  return (
    <div
      ref={wrapRef}
      className={`canvas-wrap ${canDraw ? "can-draw" : ""} tool-${tool}`}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        onUp();
      }}
    >
      <canvas
        ref={viewRef}
        className="board"
        data-testid="board"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()}
      />
      {canDraw && hover && (
        <div
          ref={cursorRef}
          className={`brush-cursor ${curTool}`}
          style={{ width: cursorPx, height: cursorPx, marginLeft: -cursorPx / 2, marginTop: -cursorPx / 2, borderColor: curTool === "brush" ? color : undefined }}
        />
      )}
    </div>
  );
});
