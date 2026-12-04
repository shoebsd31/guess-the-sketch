import type { Avatar } from "./types";

export const EMOJIS = ["🦊", "🐼", "🐸", "🐙", "🦄", "🐯", "🐨", "🐵", "🦁", "🐧", "🐢", "🦉", "🐳", "🦋", "🐝", "🐹", "🐰", "🦖", "🐶", "🐱", "🐷", "🦩", "🦔", "🐞"];
export const COLORS = ["#5B5FC7", "#E3008C", "#00A36C", "#F7630C", "#0078D4", "#8764B8", "#C239B3", "#13A10E", "#D13438", "#038387", "#CA5010", "#4F6BED"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function avatarFor(seed: string): Avatar {
  const h = hash(seed);
  return { emoji: EMOJIS[h % EMOJIS.length], color: COLORS[(h >>> 8) % COLORS.length] };
}

export function nextAvatar(a: Avatar): Avatar {
  const i = EMOJIS.indexOf(a.emoji);
  const emoji = EMOJIS[(i + 1) % EMOJIS.length];
  return { emoji, color: COLORS[(COLORS.indexOf(a.color) + 1) % COLORS.length] };
}

const ADJ = ["Swift", "Clever", "Sunny", "Brave", "Witty", "Lucky", "Cosmic", "Jolly", "Zesty", "Mighty", "Sneaky", "Happy"];
const NOUN = ["Panda", "Otter", "Falcon", "Koala", "Tiger", "Pixel", "Doodle", "Comet", "Mango", "Narwhal", "Fox", "Penguin"];
export function randomName(): string {
  const r = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  return `${r(ADJ)} ${r(NOUN)}`;
}
