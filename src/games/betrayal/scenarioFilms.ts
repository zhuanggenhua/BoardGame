import type { HauntDossierId } from "./scenarioReader";
import { wakingCaptions, type Caption } from "./manor/wakingCaptions";

const films = {
  mummyRampage: { opening: "waking", endingHeroes: "sand-freed", endingTraitor: "sand-lost" },
  bloodFromStone: { opening: "stone-awakens", endingSurvivors: "stone-freed", endingHaunt: "stone-lost" },
  uponReflection: { opening: "mirror-awakens", endingSurvivors: "mirror-freed", endingHaunt: "mirror-lost" },
} as const satisfies Partial<Record<HauntDossierId, Record<string, string>>>;

type Values<T> = T extends unknown ? T[keyof T] : never;
export type Film = Values<Values<typeof films>>;

export function scenarioFilm(id: HauntDossierId, section: string): Film | undefined {
  const cuts: Partial<Record<HauntDossierId, Partial<Record<string, Film>>>> = films;
  return cuts[id]?.[section];
}

export function filmSeconds(film: Film) {
  return film.startsWith("sand-") || film === "waking" ? 30 : 15;
}

// Chinese lines follow the five shot master. English and revised text retain every word.
const cueTimes = {
  "stone-awakens": [0, 4.6, 9.5],
  "mirror-awakens": [0, 5.1, 11],
  "stone-freed": [0, 3, 8],
  "stone-lost": [0, 5, 9.5],
  "mirror-freed": [0, 8],
  "mirror-lost": [0, 8],
  "sand-freed": [0, 5.2, 10.6, 17.5, 24],
  "sand-lost": [0, 4.5, 8, 11, 15, 19, 23, 26.5],
};

export function filmCaptions(film: Film, text: string): Caption[] {
  if (film === "waking") return wakingCaptions(text);
  const zh = /[\u3400-\u9fff]/u.test(text);
  const phrases = text.split(zh ? /(?<=[。！？；])|\n+|(?<=镜中，)|(?<=对望，)|(?<=倒下，)|(?<=面前，)|(?<=女孩，)|(?<=轻唱着。)|(?<=脚下。)/u : /(?<=[.!?])\s+|\n+/u)
    .map(s => s.trim()).filter(Boolean);
  const times = cueTimes[film];
  const total = phrases.reduce((n, s) => n + s.length + 6, 0);
  let offset = 0;
  return phrases.map(line => {
    const at = offset / total * filmSeconds(film);
    offset += line.length + 6;
    return { at, line, vow: false };
  }).map((cue, i) => zh && times.length === phrases.length ? { ...cue, at: times[i] } : cue);
}
