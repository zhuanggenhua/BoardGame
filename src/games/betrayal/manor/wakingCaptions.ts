export type Caption = { at: number; line: string; vow: boolean };

// The editor and the player use the same source. Keep narration in the viewer's
// own dossier, including the different last words for the two sides.
export function wakingCaptions(text: string): Caption[] {
  const words = text.trim();
  const quote = words.match(/[“"]([\s\S]+?)[”"]/u);
  const captions: Caption[] = [];
  function span(line: string, from: number, until: number, vow = false) {
    const fragments = line.match(/[^。！？.!?\n]+[。！？.!?]*[”"]*/gu) ?? [];
    const total = fragments.reduce((n, f) => n + f.length, 0);
    let consumed = 0;
    for (const fragment of fragments) {
      if (fragment.trim()) {
        captions.push({ at: from + (until - from) * consumed / total, line: fragment.trim(), vow });
      }
      consumed += fragment.length;
    }
  }
  if (!quote || quote.index === undefined) {
    span(words, 0, 30);
  } else {
    const lead = words.slice(0, quote.index);
    const tail = words.slice(quote.index + quote[0].length).trim();
    const last = Math.max(lead.lastIndexOf("。"), lead.lastIndexOf(".")) + 1;
    const shift = tail ? 8.8 : 8.5;
    span(lead.slice(0, last), 0, shift);
    span(lead.slice(last), shift, 11);
    const lines = quote[0].match(/[^。！？.!?\n]+[。！？.!?]*[”"]*/gu) ?? [];
    const cuts = tail ? [11, 13.55, 16.8, 19.3, 21] : [11, 14.35, 19, 22.4, 25];
    // In English the two halves of the vow are separate sentences.
    if (lines.length === 4) cuts.splice(3, 1);
    lines.forEach((line, index) => captions.push({
      at: lines.length === cuts.length ? cuts[index]! : 11 + index / lines.length * (tail ? 11 : 19),
      line: line.trim(), vow: true,
    }));
    if (tail) span(tail, 22.25, 30);
  }
  return captions.length ? captions : [{ at: 0, line: text, vow: false }];
}
