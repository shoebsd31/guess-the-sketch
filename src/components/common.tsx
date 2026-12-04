import { motion } from "framer-motion";
import type { Avatar } from "../game/types";

export function AvatarBadge({ avatar, size = 40, ring, dim }: { avatar: Avatar; size?: number; ring?: string; dim?: boolean }) {
  return (
    <span
      className={`avatar ${dim ? "dim" : ""}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.55,
        background: `${avatar.color}22`,
        boxShadow: ring ? `0 0 0 2px var(--colorNeutralBackground1), 0 0 0 4px ${ring}` : `inset 0 0 0 2px ${avatar.color}55`,
      }}
      aria-hidden
    >
      {avatar.emoji}
    </span>
  );
}

/** Circular countdown ring. `total` and `remaining` in ms. */
export function TimerRing({ remaining, total, size = 52 }: { remaining: number; total: number; size?: number }) {
  const secs = Math.max(0, Math.ceil(remaining / 1000));
  const frac = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const urgent = secs <= 10;
  return (
    <div className={`timer ${urgent ? "urgent" : ""}`} style={{ width: size, height: size }} role="timer" aria-label={`${secs} seconds left`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} className="timer-track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="timer-bar"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <motion.span key={urgent ? secs : "n"} initial={urgent ? { scale: 1.35 } : false} animate={{ scale: 1 }} className="timer-text">
        {secs}
      </motion.span>
    </div>
  );
}

/** Animated count-up number. */
export function CountUp({ value }: { value: number }) {
  return (
    <motion.span key={value} initial={{ opacity: 0.4, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      {value.toLocaleString()}
    </motion.span>
  );
}
