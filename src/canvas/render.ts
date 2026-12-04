import { CANVAS_H, CANVAS_W, type DrawAction } from "../game/types";
import { floodFill, hexToRgb } from "./floodFill";

export const BG = "#ffffff";

/** Smooth stroke through points using quadratic curves between midpoints. */
export function drawStroke(ctx: CanvasRenderingContext2D, color: string, width: number, p: number[]) {
  if (p.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (p.length === 2) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  if (p.length === 4) {
    ctx.lineTo(p[2], p[3]);
  } else {
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2;
      const my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i], p[i + 1], mx, my);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawAction(ctx: CanvasRenderingContext2D, a: DrawAction) {
  switch (a.t) {
    case "stroke":
      drawStroke(ctx, a.c, a.w, a.p);
      break;
    case "clear":
      clearCanvas(ctx);
      break;
    case "fill": {
      const img = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
      floodFill(img.data, CANVAS_W, CANVAS_H, a.x, a.y, hexToRgb(a.c));
      ctx.putImageData(img, 0, 0);
      break;
    }
  }
}

export function clearCanvas(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.restore();
}

export function rebuild(ctx: CanvasRenderingContext2D, actions: DrawAction[]) {
  clearCanvas(ctx);
  // start from the last clear for speed
  let start = 0;
  for (let i = actions.length - 1; i >= 0; i--) if (actions[i].t === "clear") { start = i + 1; break; }
  for (let i = start; i < actions.length; i++) drawAction(ctx, actions[i]);
}
