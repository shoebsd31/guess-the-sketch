import { Button, Divider, Tooltip } from "@fluentui/react-components";
import {
  ArrowRedoRegular,
  ArrowUndoRegular,
  DeleteRegular,
  EraserRegular,
  PaintBucketRegular,
  PenRegular,
} from "@fluentui/react-icons";
import type { Tool } from "../game/types";

export const PALETTE = [
  "#1b1b1f", "#5f6368", "#a0a4ab", "#ffffff",
  "#e53935", "#fb8c00", "#fdd835", "#7cb342",
  "#2e7d32", "#00acc1", "#64b5f6", "#1e40af",
  "#8e24aa", "#f06292", "#8d5524", "#f5d6b4",
];
export const SIZES = [4, 10, 20, 40];

interface Props {
  tool: Tool;
  color: string;
  size: number;
  canUndo: boolean;
  canRedo: boolean;
  empty: boolean;
  compact: boolean;
  onTool: (t: Tool) => void;
  onColor: (c: string) => void;
  onSize: (s: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}

export function Toolbar(p: Props) {
  const tools: { id: Tool; icon: JSX.Element; label: string; key: string }[] = [
    { id: "brush", icon: <PenRegular />, label: "Brush", key: "B" },
    { id: "eraser", icon: <EraserRegular />, label: "Eraser", key: "E" },
    { id: "fill", icon: <PaintBucketRegular />, label: "Fill", key: "F" },
  ];
  return (
    <div className={`toolbar ${p.compact ? "compact" : ""}`} role="toolbar" aria-label="Drawing tools" data-testid="toolbar">
      <div className="tool-group">
        {tools.map((t) => (
          <Tooltip key={t.id} content={`${t.label} (${t.key})`} relationship="label">
            <Button
              appearance={p.tool === t.id ? "primary" : "subtle"}
              icon={t.icon}
              aria-pressed={p.tool === t.id}
              onClick={() => p.onTool(t.id)}
              data-testid={`tool-${t.id}`}
            />
          </Tooltip>
        ))}
      </div>
      <Divider vertical className="tb-divider" />
      <div className="palette" role="radiogroup" aria-label="Colors">
        {PALETTE.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={p.color === c}
            aria-label={c}
            className={`swatch ${p.color === c ? "sel" : ""}`}
            style={{ background: c }}
            onClick={() => {
              p.onColor(c);
              if (p.tool === "eraser") p.onTool("brush");
            }}
          />
        ))}
      </div>
      <Divider vertical className="tb-divider" />
      <div className="sizes" role="radiogroup" aria-label="Brush size">
        {SIZES.map((s) => (
          <Tooltip key={s} content={`Size ${s}  ([ / ])`} relationship="label">
            <button role="radio" aria-checked={p.size === s} className={`size-btn ${p.size === s ? "sel" : ""}`} onClick={() => p.onSize(s)}>
              <span style={{ width: Math.max(4, s / 2.2), height: Math.max(4, s / 2.2), background: p.tool === "eraser" ? "var(--colorNeutralForeground3)" : p.color }} />
            </button>
          </Tooltip>
        ))}
      </div>
      <Divider vertical className="tb-divider" />
      <div className="tool-group">
        <Tooltip content="Undo (Ctrl+Z)" relationship="label">
          <Button appearance="subtle" icon={<ArrowUndoRegular />} disabled={!p.canUndo} onClick={p.onUndo} data-testid="undo" />
        </Tooltip>
        <Tooltip content="Redo (Ctrl+Y)" relationship="label">
          <Button appearance="subtle" icon={<ArrowRedoRegular />} disabled={!p.canRedo} onClick={p.onRedo} />
        </Tooltip>
        <Tooltip content="Clear canvas" relationship="label">
          <Button appearance="subtle" icon={<DeleteRegular />} disabled={p.empty} onClick={p.onClear} data-testid="clear" />
        </Tooltip>
      </div>
    </div>
  );
}
