// Run with Node 24. The game and the review export use the same cue boundaries.
import fs from "node:fs";
import assert from "node:assert/strict";
import { wakingCaptions } from "../../../src/games/betrayal/manor/wakingCaptions.ts";

function reader(object) {
  if (object?.mummyRampage?.reader) return object.mummyRampage.reader;
  if (!object || typeof object !== "object") return;
  for (const child of Object.values(object)) {
    const section = reader(child);
    if (section) return section;
  }
}
function stamp(seconds) {
  return new Date(Math.round(1000 * seconds)).toISOString().slice(11,23).replace(".",",");
}
const normalize = text => text.replace(/\s+/gu, "");
for (const locale of ["zh-CN", "en"]) {
  const original = reader(JSON.parse(fs.readFileSync(new URL(
    "../../../public/locales/" + locale + "/game-betrayal.json", import.meta.url), "utf8")));
  for (const role of ["Heroes", "Traitor"]) {
    const text = original["prologue" + role];
    const cues = wakingCaptions(text);
    assert.equal(normalize(cues.map(c => c.line).join("")), normalize(text));
    assert.equal(cues[0].at, 0);
    assert.equal(cues.find(c => c.vow)?.at, 11);
    const lines = cues.map((cue,i) => {
      const end = cues[i+1]?.at ?? 30;
      assert(end > cue.at);
      return [i + 1, stamp(cue.at) + " --> " + stamp(end), cue.line, ""].join("\n");
    });
    console.log(locale, role, cues.map(c => c.at.toFixed(2)).join(", "));
    if (process.argv[2]) fs.writeFileSync(process.argv[2] + "/" + locale + "-" + role + ".srt", lines.join("\n"));
  }
}
