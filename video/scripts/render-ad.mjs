// Renders the SENECARE ad (ads/ad.ts): voice, music, sound effects, subtitles (.srt), MP4s and cover images.
//   npm run render:ad                 # every version
//   npm run render:ad -- ad-A ad-15s  # some versions only
//   npm run render:ad -- check ad-A 2.5 9 20   # still frames at these seconds (out/check-*.png), no video
// Versions: ad-A, ad-B, ad-C (full, 9:16, one per hook), ad-15s (short, 9:16), ad-1x1 (full, hook A, 1:1).
// Screens: the real app screens of TUTO 01 (public/ep01, npm run capture:ep -- 01). Needs the same tools as render.mjs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { EXTRA_BOXES, fullCut, shortCut } from "../ads/ad.ts";
import { adCaptions, adTimeline, spoken } from "../src/ad/adTimeline.ts";
import { plain } from "../src/subtitles.ts";

const root = resolve(import.meta.dirname, "..");
const publicDir = join(root, "public");
const voDir = join(publicDir, "ad", "vo");
const sfxDir = join(publicDir, "ad", "sfx");
const musicDir = join(publicDir, "music");
const outDir = join(root, "out");
for (const dir of [voDir, sfxDir, musicDir, outDir]) mkdirSync(dir, { recursive: true });

const VERSIONS = [
  { name: "ad-A", cut: "full", variant: "A", format: "vertical" },
  { name: "ad-B", cut: "full", variant: "B", format: "vertical" },
  { name: "ad-C", cut: "full", variant: "C", format: "vertical" },
  { name: "ad-15s", cut: "short", variant: "A", format: "vertical" },
  { name: "ad-1x1", cut: "full", variant: "A", format: "square" },
];
const args = process.argv.slice(2);
const check = args[0] === "check";
const wanted = check ? [args[1]] : args.length ? args : VERSIONS.map((v) => v.name);
const versions = VERSIONS.filter((v) => wanted.includes(v.name));
if (!versions.length) throw new Error("Unknown version: " + wanted.join(", "));
const cutOf = (v) => (v.cut === "short" ? shortCut : fullCut(v.variant));

// ---- Screens of TUTO 01, with the boxes the ad also needs ------------------------------------------------------
const screensFile = join(publicDir, "ep01", "screens.json");
if (!existsSync(screensFile)) throw new Error("No screens: run « npm run capture:ep -- 01 » first.");
const { screens } = JSON.parse(readFileSync(screensFile, "utf8"));
for (const [name, boxes] of Object.entries(EXTRA_BOXES)) Object.assign(screens[name].boxes, boxes);

// ---- Voice: one file per spoken text, regenerated only when the text changes ------------------------------------
const manifestFile = join(voDir, "manifest.json");
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
const hash = (text) => createHash("sha1").update("v2|" + text).digest("hex").slice(0, 12);
async function speak(text, file) {
  if (process.env.ELEVENLABS_API_KEY) {
    const voice = process.env.ELEVENLABS_VOICE_ID ?? "21m00Tcm4TlvDq8ikWAM";
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
    });
    if (!response.ok) throw new Error("ElevenLabs: " + response.status);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return;
  }
  // A touch faster than the tutorial: an ad, not a lesson.
  const raw = file.replace(/\.mp3$/, ".raw.mp3");
  execFileSync("python", ["-m", "edge_tts", "--voice", "fr-FR-DeniseNeural", "--rate=+10%", "--text", text, "--write-media", raw], { stdio: "inherit" });
  // Silence trimmed at both ends (the scene timing adds its own breathing room).
  const trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", `${trim},areverse,${trim},areverse`, "-b:a", "160k", file]);
  rmSync(raw, { force: true });
}
const durationOf = (file) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]).toString().trim());

const voice = {};
for (const scene of versions.flatMap((v) => cutOf(v).scenes)) {
  if (voice[scene.voice] !== undefined) continue;
  const text = spoken(scene);
  const file = join(voDir, `${scene.voice}.mp3`);
  if (!existsSync(file) || manifest[scene.voice] !== hash(text)) {
    console.log(`Voix « ${scene.voice} »…`);
    await speak(text, file);
    manifest[scene.voice] = hash(text);
  }
  voice[scene.voice] = Math.round(durationOf(file) * 100) / 100;
}
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));

// ---- Sound effects ---------------------------------------------------------------------------------------------
if (!existsSync(join(sfxDir, "ding.wav"))) execFileSync("python", ["-I", join(root, "scripts", "make_sfx.py"), sfxDir], { stdio: "inherit" });

const browser = process.env.REMOTION_BROWSER ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const remotion = (params) =>
  execFileSync(process.execPath, [join(root, "node_modules", "@remotion", "cli", "remotion-cli.js"), ...params, `--browser-executable=${browser}`], {
    cwd: root,
    stdio: "inherit",
  });
const stamp = (s) => {
  const ms = Math.round(s * 1000);
  const p = (v, n = 2) => String(v).padStart(n, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

for (const v of versions) {
  const { scenes, total } = adTimeline(cutOf(v), voice);
  const composition = v.format === "square" ? "AdSquare" : "Ad";

  // ---- Music, cut to this version (the groove starts after the hook, the riser leads into the call to action) ----
  const music = join(musicDir, `${v.name}.mp3`);
  const wav = join(musicDir, `${v.name}.wav`);
  const cta = scenes.find((s) => s.kind === "cta");
  execFileSync("python", ["-I", join(root, "scripts", "make_music_ad.py"), wav, String(Math.ceil(total) + 1), String(scenes[1].start), String(cta.start)], { stdio: "inherit" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-b:a", "192k", music]);
  rmSync(wav, { force: true });

  const props = join(outDir, `${v.name}.props.json`);
  writeFileSync(props, JSON.stringify({ cut: v.cut, variant: v.variant, format: v.format, voice, screens, music: `music/${v.name}.mp3` }));

  if (check) {
    for (const second of args.slice(2).map(Number)) {
      remotion(["still", "src/index.ts", composition, join(outDir, `check-${v.name}-${second}.png`), `--props=${props}`, `--frame=${Math.round(second * 30)}`, "--scale=0.5"]);
    }
    console.log(`Durée : ${total.toFixed(1)} s — scènes : ${scenes.map((s) => `${s.voice} ${s.start.toFixed(1)}`).join(" · ")}`);
    continue;
  }

  // ---- Subtitles (.srt): every spoken sentence -----------------------------------------------------------------
  const srt = adCaptions(scenes).map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${plain(c)}\n`).join("\n");
  writeFileSync(join(outDir, `${v.name}.srt`), srt);

  // ---- Video ----------------------------------------------------------------------------------------------------
  const raw = join(outDir, `${v.name}.raw.mp4`);
  const video = join(outDir, `${v.name}.mp4`);
  remotion(["render", "src/index.ts", composition, raw, `--props=${props}`, "--codec=h264", "--audio-codec=aac", "--crf=18"]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", video]);
  rmSync(raw, { force: true });

  // ---- Cover image ------------------------------------------------------------------------------------------------
  const coverProps = join(outDir, `${v.name}.cover.json`);
  writeFileSync(coverProps, JSON.stringify({ variant: v.variant, format: v.format, screens }));
  remotion(["still", "src/index.ts", v.format === "square" ? "AdCoverSquare" : "AdCover", join(outDir, `${v.name}-cover.png`), `--props=${coverProps}`]);
  rmSync(coverProps, { force: true });
  console.log(`\n${v.name} : ${video} (${total.toFixed(1)} s)`);
}
