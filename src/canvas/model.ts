import type { DrawAction, InkOp } from "../game/types";

/**
 * Pure drawing document: committed actions + redo stack + the stroke in progress.
 * Both the drawer and viewers feed InkOps into the same model, so all screens converge.
 */
export class DrawModel {
  actions: DrawAction[] = [];
  redo: DrawAction[] = [];
  active: Extract<DrawAction, { t: "stroke" }> | null = null;

  reset(actions: DrawAction[] = [], redo: DrawAction[] = []) {
    this.actions = actions;
    this.redo = redo;
    this.active = null;
  }

  /**
   * Applies an op. Returns what the renderer needs to do:
   * "active" → only the in-progress stroke changed (cheap);
   * "commit" → new action(s) appended to history (render them incrementally);
   * "rebuild" → history changed (undo/redo), re-render everything.
   */
  apply(op: InkOp): "none" | "active" | "commit" | "rebuild" {
    switch (op.t) {
      case "s": {
        const committed = this.endActive();
        this.active = { t: "stroke", id: op.id, c: op.c, w: op.w, p: op.p.slice() };
        this.redo = [];
        return committed ? "commit" : "active";
      }
      case "a":
        if (this.active && this.active.id === op.id) {
          for (const v of op.p) this.active.p.push(v);
          return "active";
        }
        return "none";
      case "e":
        return this.active && this.active.id === op.id && this.endActive() ? "commit" : "none";
      case "f":
        this.endActive();
        this.actions.push({ t: "fill", id: op.id, x: op.x, y: op.y, c: op.c });
        this.redo = [];
        return "commit";
      case "x":
        this.endActive();
        this.actions.push({ t: "clear", id: op.id });
        this.redo = [];
        return "commit";
      case "u": {
        this.endActive();
        const a = this.actions.pop();
        if (!a) return "none";
        this.redo.push(a);
        return "rebuild";
      }
      case "r": {
        this.endActive();
        const a = this.redo.pop();
        if (!a) return "none";
        this.actions.push(a);
        return "rebuild";
      }
    }
  }

  /** Moves the active stroke into history. Returns true if something was committed. */
  endActive(): boolean {
    if (!this.active) return false;
    this.actions.push(this.active);
    this.active = null;
    return true;
  }

  get canUndo() {
    return this.actions.length > 0 || !!this.active;
  }
  get canRedo() {
    return this.redo.length > 0;
  }
  get isEmpty() {
    return this.visibleActions().length === 0 && !this.active;
  }

  /** Actions after the last clear — what's actually visible. */
  visibleActions(): DrawAction[] {
    let start = 0;
    for (let i = this.actions.length - 1; i >= 0; i--) {
      if (this.actions[i].t === "clear") {
        start = i + 1;
        break;
      }
    }
    return this.actions.slice(start);
  }
}

/** Split actions into JSON chunks below `maxBytes` for signal-size-safe transfer. */
export function chunkActions(actions: DrawAction[], maxBytes = 12000): DrawAction[][] {
  const chunks: DrawAction[][] = [];
  let cur: DrawAction[] = [];
  let size = 0;
  for (const a of actions) {
    const s = JSON.stringify(a).length;
    if (s > maxBytes && a.t === "stroke") {
      // very long stroke: split into several strokes with overlapping endpoints
      const pts = a.p;
      const per = Math.max(4, Math.floor((maxBytes / s) * pts.length) & ~1);
      for (let i = 0; i < pts.length; i += per - 2) {
        const part = { ...a, id: `${a.id}.${i}`, p: pts.slice(i, i + per) };
        if (cur.length) chunks.push(cur);
        chunks.push([part]);
        cur = [];
        size = 0;
        if (i + per >= pts.length) break;
      }
      continue;
    }
    if (size + s > maxBytes && cur.length) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(a);
    size += s;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}
