import type { CategoryId, Difficulty, Settings } from "./types";
import { cleanWord, normalize } from "./text";
import { shuffle } from "./rules";

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  emoji: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: "animals", label: "Animals", emoji: "🐾" },
  { id: "food", label: "Food & Drink", emoji: "🍕" },
  { id: "objects", label: "Everyday Objects", emoji: "🧸" },
  { id: "office", label: "Office & Tech", emoji: "💻" },
  { id: "nature", label: "Nature & Weather", emoji: "🌿" },
  { id: "places", label: "Places", emoji: "🏰" },
  { id: "sports", label: "Sports & Hobbies", emoji: "⚽" },
  { id: "transport", label: "Transport", emoji: "🚲" },
  { id: "actions", label: "Actions", emoji: "🏃" },
  { id: "fantasy", label: "Fantasy & Fun", emoji: "🐉" },
];

type Bank = Record<Difficulty, string>;

// Comma-separated for compactness; parsed once below.
const BANK: Record<CategoryId, Bank> = {
  animals: {
    easy: "cat, dog, fish, bird, snake, cow, pig, duck, bee, spider, frog, mouse, horse, sheep, lion, rabbit, bear, turtle, snail, chicken, owl, whale",
    medium: "giraffe, elephant, penguin, octopus, kangaroo, crocodile, zebra, dolphin, butterfly, squirrel, camel, flamingo, shark, monkey, peacock, hedgehog, jellyfish, parrot",
    hard: "chameleon, platypus, seahorse, armadillo, porcupine, sloth, woodpecker, scorpion, walrus, lobster, koala, narwhal, stingray, caterpillar",
  },
  food: {
    easy: "apple, banana, pizza, cake, egg, bread, cheese, carrot, ice cream, cookie, grapes, burger, cherry, donut, lemon, milk, pear, corn",
    medium: "spaghetti, sandwich, popcorn, pancake, watermelon, pineapple, hot dog, taco, sushi, broccoli, cupcake, french fries, lollipop, coconut, pretzel, avocado",
    hard: "lasagna, croissant, dumpling, burrito, smoothie, birthday cake, fortune cookie, gingerbread man, cotton candy, chocolate fountain, kebab, nachos",
  },
  objects: {
    easy: "chair, cup, book, key, lamp, clock, ball, bed, door, hat, shoe, sock, glasses, spoon, umbrella, candle, box, star, balloon, kite",
    medium: "scissors, toothbrush, backpack, hammer, ladder, mirror, pillow, guitar, camera, envelope, magnet, wallet, bucket, broom, anchor, trophy, crown",
    hard: "hourglass, telescope, chandelier, microscope, compass, thermometer, stethoscope, padlock, typewriter, accordion, harmonica, boomerang",
  },
  office: {
    easy: "laptop, phone, pen, paper, desk, mouse pad, printer, coffee, email, calendar, folder, stapler",
    medium: "keyboard, headphones, webcam, sticky note, paper clip, whiteboard, presentation, meeting, coffee break, password, battery, charger",
    hard: "spreadsheet, deadline, video call, firewall, cloud computing, org chart, brainstorm, inbox zero, mute button, screen share, wifi, bug report",
  },
  nature: {
    easy: "sun, moon, tree, flower, rain, cloud, snow, rainbow, leaf, mountain, fire, grass, rock, wave",
    medium: "volcano, tornado, cactus, lightning, waterfall, mushroom, island, snowman, sunflower, palm tree, river, desert, iceberg",
    hard: "avalanche, eclipse, northern lights, coral reef, earthquake, glacier, hurricane, quicksand, solar system, constellation, tsunami",
  },
  places: {
    easy: "house, school, beach, park, farm, zoo, castle, shop, bridge, tent",
    medium: "lighthouse, hospital, airport, library, pyramid, igloo, museum, stadium, playground, bakery, treehouse, windmill",
    hard: "eiffel tower, haunted house, space station, submarine base, roller coaster, skyscraper, observatory, amusement park, jungle gym",
  },
  sports: {
    easy: "football, tennis, golf, run, skate, dance, chess, yoga, ski",
    medium: "basketball, baseball, bowling, surfing, karate, archery, fishing, camping, painting, juggling, cycling, gardening",
    hard: "skydiving, snorkeling, weightlifting, gymnastics, trampoline, rock climbing, hula hoop, origami, knitting, ping pong, scuba diving",
  },
  transport: {
    easy: "car, bus, train, boat, plane, bike, truck, ship, taxi, rocket",
    medium: "helicopter, motorcycle, scooter, tractor, ambulance, sailboat, fire truck, skateboard, police car, canoe",
    hard: "hot air balloon, submarine, unicycle, bulldozer, cable car, spaceship, steam engine, wheelchair, gondola, jet ski",
  },
  actions: {
    easy: "sleep, eat, jump, cry, laugh, sing, read, swim, drink, kick",
    medium: "sneeze, whisper, dream, cook, climb, think, shout, yawn, clap, paint, hug, fall",
    hard: "sleepwalk, procrastinate, multitask, meditate, hiccup, celebrate, daydream, tiptoe, shiver, stretch",
  },
  fantasy: {
    easy: "ghost, robot, alien, king, queen, magic, pirate, monster, angel, witch",
    medium: "dragon, unicorn, wizard, mermaid, vampire, zombie, superhero, treasure, fairy, ninja, knight, genie",
    hard: "time machine, werewolf, magic carpet, crystal ball, phoenix, invisible man, flying saucer, haunted castle, centaur, leprechaun",
  },
};

export interface WordEntry {
  word: string;
  category: CategoryId | "custom";
  difficulty: Difficulty;
}

const parse = (s: string) => s.split(",").map((w) => w.trim()).filter(Boolean);

export const WORDS: WordEntry[] = (Object.keys(BANK) as CategoryId[]).flatMap((cat) =>
  (["easy", "medium", "hard"] as Difficulty[]).flatMap((d) =>
    parse(BANK[cat][d]).map((word) => ({ word, category: cat, difficulty: d })),
  ),
);

export function wordCount(categories: CategoryId[]): number {
  return WORDS.filter((w) => categories.includes(w.category as CategoryId)).length;
}

/** Parse the host's free-text custom words input (commas or new lines). */
export function parseCustomWords(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(/[,\n]/)) {
    const w = cleanWord(raw);
    const n = normalize(w);
    if (n.length < 2 || seen.has(n)) continue;
    seen.add(n);
    out.push(w);
    if (out.length >= 200) break;
  }
  return out;
}

function customDifficulty(word: string): Difficulty {
  const n = normalize(word).length;
  return n <= 5 ? "easy" : n <= 9 ? "medium" : "hard";
}

/**
 * Pick 3 word options for the drawer: one per difficulty when possible,
 * skipping words already used this game.
 */
export function pickOptions(settings: Settings, used: string[], rnd: () => number = Math.random): WordEntry[] {
  const usedSet = new Set(used.map(normalize));
  const custom: WordEntry[] = settings.customWords.map((w) => ({ word: w, category: "custom", difficulty: customDifficulty(w) }));
  const builtIn = settings.customOnly && custom.length > 0 ? [] : WORDS.filter((w) => settings.categories.includes(w.category as CategoryId));
  let pool = [...builtIn, ...custom];
  if (pool.length === 0) pool = WORDS; // safety net: never get stuck without words
  let fresh = pool.filter((w) => !usedSet.has(normalize(w.word)));
  if (fresh.length < 3) fresh = pool; // allow repeats once the pool is exhausted

  const shuffled = shuffle(fresh, rnd);
  const picks: WordEntry[] = [];
  // Prefer custom words a bit when present, so host in-jokes actually show up.
  const customFirst = shuffled.find((w) => w.category === "custom");
  if (customFirst && rnd() < 0.5) picks.push(customFirst);
  for (const d of ["easy", "medium", "hard"] as Difficulty[]) {
    if (picks.length >= 3) break;
    if (picks.some((p) => p.difficulty === d)) continue;
    const w = shuffled.find((x) => x.difficulty === d && !picks.includes(x));
    if (w) picks.push(w);
  }
  for (const w of shuffled) {
    if (picks.length >= 3) break;
    if (!picks.includes(w)) picks.push(w);
  }
  const order: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };
  return picks.sort((a, b) => order[a.difficulty] - order[b.difficulty]);
}
