import { getDirectAssetPath } from "../../core/AssetLoader";
import type { HauntDossierId } from "./scenarioReader";

const scenes = {
  mummyRampage: { cover: "crypt", victory: "waking" },
  bloodFromStone: { cover: "cherubs" },
  uponReflection: { cover: "mirror" },
} satisfies Partial<Record<HauntDossierId, { cover: string; victory?: string }>>;

function plate(name: string) {
  return getDirectAssetPath("betrayal/films/compressed/" + name + ".webp");
}

// Public surfaces pass no dossier until the haunt is revealed.
export function scenarioArt(id?: HauntDossierId, survivorsWon = false) {
  if (!id || !Object.hasOwn(scenes, id)) return plate("hall");
  const scene = scenes[id as keyof typeof scenes];
  return plate(survivorsWon && "victory" in scene ? scene.victory : scene.cover);
}

export function monsterArt(definition?: string) {
  switch (definition) {
    case "mummy": return plate("wrath");
    case "blood-from-stone-stone-cherub": return scenarioArt("bloodFromStone");
    case "upon-reflection-mirror-being": return scenarioArt("uponReflection");
  }
}
