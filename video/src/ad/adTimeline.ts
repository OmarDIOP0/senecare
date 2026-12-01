import type { AdCut, AdScene } from "../../ads/ad.ts";
import { chunkSentence, type Chunk } from "../subtitles.ts";
// Tighter than the tutorial: an ad keeps moving.
export const AD_LEAD = 0.15;
const AD_TAIL = 0.3;

export type TimedAdScene = AdScene & { start: number; duration: number; voiceDuration: number; index: number };

/** What the voice says in a scene: the title, then the line (unless the line only shows). */
export const spoken = (scene: AdScene) => scene.say ?? [scene.title, scene.silentLine ? undefined : scene.line].filter(Boolean).join(" ");

/** Scene starts and lengths (seconds): each lasts its voice, never less than its storyboard minimum. */
export function adTimeline(cut: AdCut, voice: Record<string, number>): { scenes: TimedAdScene[]; total: number } {
  let start = 0;
  const scenes = cut.scenes.map((scene, index) => {
    const voiceDuration = voice[scene.voice] ?? 3;
    const duration = Math.max(AD_LEAD + voiceDuration + AD_TAIL, scene.minSeconds ?? 0);
    const timed = { ...scene, start, duration, voiceDuration, index };
    start += duration;
    return timed;
  });
  return { scenes, total: start };
}

/** Subtitle-pill chunks of the whole video (the line of each scene; the call to action has none). */
export function adSubtitles(scenes: TimedAdScene[]): Chunk[] {
  const chunks = scenes.flatMap((s) => {
    if (!s.line || s.kind === "cta") return [];
    if (s.silentLine) {
      // The hook's line: shown after the title has landed, until the end of the scene.
      return [{ lines: chunkSentence(s.line, s.gold ?? [], 1)[0].lines, start: s.start + 1.1, end: s.start + s.duration - 0.1 }];
    }
    // The title is spoken first: the line starts after its share of the audio.
    const all = spoken(s).length;
    const titleShare = s.title ? (s.title.length + 1) / all : 0;
    const offset = AD_LEAD + s.voiceDuration * titleShare;
    return chunkSentence(s.line, s.gold ?? [], s.voiceDuration * (1 - titleShare)).map((c) => ({
      ...c,
      start: c.start + s.start + offset,
      end: c.end + s.start + offset,
    }));
  });
  return chunks.map((c, i) => ({ ...c, end: Math.min(Math.max(c.end + 0.35, c.end), chunks[i + 1]?.start ?? c.end + 0.35) }));
}

/** .srt cues: every spoken sentence (titles included), so the captions file matches the voice. */
export function adCaptions(scenes: TimedAdScene[]): Chunk[] {
  const chunks = scenes.flatMap((s) =>
    chunkSentence(spoken(s), [], s.voiceDuration).map((c) => ({ ...c, start: c.start + s.start + AD_LEAD, end: c.end + s.start + AD_LEAD })),
  );
  return chunks.map((c, i) => ({ ...c, end: Math.min(c.end + 0.35, chunks[i + 1]?.start ?? c.end + 0.35) }));
}
