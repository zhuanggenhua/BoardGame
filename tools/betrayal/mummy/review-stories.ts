import { createRequire as artifactRequire } from 'node:module';
import { fileURLToPath as artifactPath } from 'node:url';
import { existsSync as artifactInstalled } from 'node:fs';
if (process.platform === 'win32' && artifactInstalled('D:/codex-home/tools/artifact_entry.cjs')) {
    artifactRequire(import.meta.url)('D:/codex-home/tools/artifact_entry.cjs')(artifactPath(import.meta.url));
}
import { filmCaptions, filmSeconds, scenarioFilm } from "../../../src/games/betrayal/scenarioFilms";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const stage = process.env.CODEX_ARTIFACT_DIR!;
const out = resolve("artifacts/betrayal-mummy/Current");
mkdirSync(out, {recursive:true});
const stamp = (seconds:number) => new Date(Math.round(seconds*1000)).toISOString().slice(11,23).replace(".",",");
const normalize = (line:string) => line.replace(/\s+/gu, "");
for (const locale of ["en","zh-CN"]) {
  const stories = JSON.parse(readFileSync("public/locales/"+locale+"/game-betrayal.json","utf8")).board.haunts;
  for(const id of ["bloodFromStone","uponReflection","mummyRampage"] as const) {
    for(const section of ["opening","endingHeroes","endingTraitor","endingSurvivors","endingHaunt"]) {
      const film = scenarioFilm(id,section);
      if (!film || film==="waking" || (process.argv[2] && film!==process.argv[2])) continue;
      const text = stories[id].reader[section==="opening"?"prologue":section];
      const cues = filmCaptions(film,text);
      assert.equal(normalize(cues.map(c=>c.line).join("")),normalize(text));
      if (locale!=="zh-CN") continue;
      const lines = cues.map((cue,i)=>{
        const until = cues[i+1]?.at ?? filmSeconds(film);
        assert(until > cue.at);
        return [i+1,stamp(cue.at)+" --> "+stamp(until),cue.line,""].join("\n");
      });
      console.log(film, cues.map(c=>c.at.toFixed(1)).join("/"));
      writeFileSync(resolve(stage,"captions.txt"),lines.join("\n"));
      execFileSync("ffmpeg",["-n","-v","error","-i",resolve("public/assets/betrayal/films/"+film+".mp4"),
        "-vf","subtitles=captions.txt:force_style='FontName=Microsoft YaHei,FontSize=17,PrimaryColour=&H00D8EDFF,OutlineColour=&H80000000,Outline=1,MarginV=22'",
        "-c:v","h264_nvenc","-preset","p5","-cq","18","-c:a","copy","-movflags","+faststart",resolve(out,film+".mp4")],{cwd:stage});
    }
  }
}
