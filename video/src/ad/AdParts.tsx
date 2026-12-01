import React from "react";
import { Easing, interpolate, spring, staticFile, useVideoConfig } from "remotion";
import type { Chunk } from "../subtitles";
import { markGold } from "../subtitles";
import { color, font } from "../theme";
import { Badge } from "../components/Badge";

export type Format = "vertical" | "square";

const ease = Easing.bezier(0.45, 0, 0.2, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Safe areas of TikTok / Reels / Shorts (vertical): nothing important in the top 250 px nor the bottom 350 px.
export const SAFE = { top: 262, bottom: 380 };

/**
 * Where the 1080×1920 phone stage sits in the frame (transform origin: top centre of the phone).
 * Vertical: a little smaller and lower than in the tutorial, under the badge. Square: on the right half.
 */
export function stageStyle(format: Format, low = false): React.CSSProperties {
  const transform =
    format === "square"
      ? `translate(230px, ${low ? 40 : 14}px) scale(${low ? 0.56 : 0.6})`
      : low
        ? "translate(0px, 330px) scale(0.76)"
        : "translate(0px, 210px) scale(0.82)";
  return { position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: "540px 150px", transform };
}

/** Warm sable background with peach / terre cuite light on the edges (phone scenes). */
export const AdBackdrop: React.FC<{ time: number }> = ({ time }) => (
  <div style={{ position: "absolute", inset: 0, background: color.sable, overflow: "hidden" }}>
    <div
      style={{
        position: "absolute",
        width: 900,
        height: 900,
        left: -320 + Math.sin(time * 0.35) * 30,
        top: 60,
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(242,181,68,0.30), rgba(242,181,68,0) 65%)",
      }}
    />
    <div
      style={{
        position: "absolute",
        width: 1100,
        height: 1100,
        right: -460,
        bottom: 120 + Math.cos(time * 0.3) * 30,
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(217,98,43,0.22), rgba(217,98,43,0) 65%)",
      }}
    />
    <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 220px rgba(217,98,43,0.16)" }} />
  </div>
);

/** The scene's gold pill (« • RAPIDE »): top centre in vertical, top of the left column in square. */
export const SceneBadge: React.FC<{ text: string; format: Format; time: number }> = ({ text, format, time }) => {
  const { fps } = useVideoConfig();
  // In, then out after 2 s: the camera zooms on the app afterwards and the pill would hide it.
  const p = spring({ frame: Math.round((time - 0.1) * fps), fps, config: { damping: 15, mass: 0.7 } }) * interpolate(time, [2, 2.35], [1, 0], clamp);
  const place: React.CSSProperties =
    format === "square"
      ? { left: 56, top: 150, justifyContent: "flex-start" }
      : { left: 0, right: 0, top: SAFE.top, justifyContent: "center" };
  return (
    <div style={{ position: "absolute", display: "flex", zIndex: 48, ...place, opacity: p, transform: `translateY(${(1 - p) * -16}px)` }}>
      <Badge size={format === "square" ? 24 : 30}>{text}</Badge>
    </div>
  );
};

/** Words of a title in Unbounded, popping in one after the other; gold words in sun yellow. */
export const PopTitle: React.FC<{
  text: string;
  gold?: string[];
  time: number;
  size: number;
  align?: "center" | "left";
  colorText?: string;
  colorGold?: string;
  perWord?: number;
  start?: number;
}> = ({ text, gold = [], time, size, align = "center", colorText = color.white, colorGold = color.ambre, perWord = 0.11, start = 0.15 }) => {
  const { fps } = useVideoConfig();
  const words = text.split(/\s+/);
  const goldSet = new Set(gold);
  return (
    <div
      style={{
        fontFamily: font.display,
        fontWeight: 700,
        fontSize: size,
        lineHeight: 1.1,
        letterSpacing: "-0.02em",
        textAlign: align,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        columnGap: size * 0.28,
      }}
    >
      {words.map((w, i) => {
        const p = spring({ frame: Math.round((time - start - i * perWord) * fps), fps, config: { damping: 16, mass: 0.6 } });
        return (
          <span key={i} style={{ display: "inline-block", opacity: p, transform: `translateY(${(1 - p) * size * 0.5}px)`, color: goldSet.has(w) ? colorGold : colorText }}>
            {w}
          </span>
        );
      })}
    </div>
  );
};

/**
 * Subtitle pill (Atlantic blue, white text, gold key words), revealed word by word over the first part of its
 * time on screen. Vertical: centred above the bottom safe area. Square: left column (or bottom for full scenes).
 */
export const AdSubtitle: React.FC<{ chunk: Chunk | null; time: number; format: Format; side: boolean }> = ({ chunk, time, format, side }) => {
  if (!chunk) return null;
  const words = chunk.lines.flat();
  const span = Math.min(0.9, (chunk.end - chunk.start) * 0.55);
  const appear = interpolate(time, [chunk.start, chunk.start + 0.14], [0, 1], clamp);
  let index = 0;
  const square = format === "square";
  const box: React.CSSProperties = square
    ? side
      ? { left: 56, width: 440, top: 250, justifyContent: "flex-start" }
      : { left: 60, right: 60, bottom: 70, justifyContent: "center" }
    : { left: 60, right: 60, bottom: SAFE.bottom, justifyContent: "center" };
  return (
    <div style={{ position: "absolute", display: "flex", zIndex: 50, ...box }}>
      <div
        style={{
          maxWidth: square && side ? 440 : 960,
          padding: square ? "18px 28px 20px" : "22px 38px 24px",
          borderRadius: square ? 26 : 30,
          background: "rgba(10,31,42,0.88)",
          boxShadow: "0 18px 40px rgba(10,31,42,0.28)",
          color: color.white,
          fontFamily: font.text,
          fontWeight: 700,
          fontSize: square ? (side ? 40 : 44) : 54,
          lineHeight: 1.22,
          textAlign: square && side ? "left" : "center",
          opacity: appear,
          transform: `translateY(${(1 - appear) * 14}px)`,
        }}
      >
        {chunk.lines.map((line, i) => (
          <div key={i}>
            {line.map((word, k) => {
              const at = chunk.start + (index++ / Math.max(1, words.length)) * span;
              const p = interpolate(time, [at, at + 0.18], [0, 1], clamp);
              return (
                <React.Fragment key={k}>
                  <span style={{ color: word.gold ? color.ambre : color.white, opacity: 0.15 + 0.85 * p }}>{word.text}</span>
                  {k < line.length - 1 ? " " : ""}
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Hook: an illustrated under-sink scene at night — the trap drips into a growing puddle, the ceiling bulb
 * flickers and dies (power cut) — slow push-in, the title popping in word by word.
 */
export const Hook: React.FC<{ title: string; gold: string[]; time: number; duration: number; format: Format }> = ({ title, gold, time, duration, format }) => {
  const { height } = useVideoConfig();
  const square = format === "square";
  const push = 1 + 0.07 * ease(Math.min(1, time / duration));
  const out = interpolate(time, [duration - 0.3, duration], [1, 0], clamp);
  // Bulb: flickers, then off at 1.5 s.
  const flicker = time < 1.5 ? (Math.sin(time * 47) > 0.2 || time < 0.6 ? 1 : 0.25) : interpolate(time, [1.5, 1.7], [0.35, 0], clamp);
  // Two drops, half a cycle apart: each falls (0 → 0.62 of its cycle), then splashes (ring on the puddle).
  const drops = [0, 0.5].map((shift) => (((time / 0.62 + shift) % 1) + 1) % 1);
  const puddle = 1 + 0.35 * Math.min(1, time / duration);
  const sceneTop = square ? 330 : 900;
  const sceneScale = square ? 0.72 : 1;

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: color.nuitProfonde, opacity: out }}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${push})`, transformOrigin: "50% 70%" }}>
        {/* Wall and cabinet, lit by the bulb */}
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, #13303f 0%, #0d2533 55%, #081822 100%)` }} />
        <div
          style={{
            position: "absolute",
            left: 760,
            top: -200,
            width: 1400,
            height: 1400,
            marginLeft: -700,
            borderRadius: "50%",
            background: `radial-gradient(circle, rgba(246,203,110,${0.42 * flicker}), rgba(246,203,110,0) 60%)`,
          }}
        />
        {/* Bulb on its cord */}
        {/* Square: the title runs across the top, the bulb hangs at the right edge. */}
        <div style={{ position: "absolute", left: square ? 988 : 758, top: 0, width: 4, height: square ? 290 : 210, background: "#2b3f4a" }} />
        <div
          style={{
            position: "absolute",
            left: square ? 960 : 730,
            top: square ? 282 : 200,
            width: 60,
            height: 78,
            borderRadius: "50% 50% 46% 46%",
            background: flicker > 0.5 ? "radial-gradient(circle at 50% 40%, #fff7da, #f6cb6e 70%)" : "radial-gradient(circle at 50% 40%, #6b7378, #3c454b 70%)",
            boxShadow: flicker > 0.5 ? "0 0 60px 20px rgba(246,203,110,0.55)" : "none",
          }}
        />
        <svg
          width="1080"
          height="1020"
          viewBox="0 0 1080 1020"
          style={{ position: "absolute", left: 0, top: sceneTop, transform: `scale(${sceneScale})`, transformOrigin: "50% 0" }}
        >
          {/* Cabinet back panel */}
          <rect x="60" y="0" width="960" height="700" rx="30" fill="#3a2618" />
          <rect x="60" y="0" width="960" height="700" rx="30" fill="url(#wood)" opacity="0.5" />
          <defs>
            <pattern id="wood" width="1080" height="24" patternUnits="userSpaceOnUse">
              <rect width="1080" height="12" fill="#4a3020" />
            </pattern>
            <linearGradient id="pipe" x1="0" x2="1">
              <stop offset="0" stopColor="#c9d2d6" />
              <stop offset="0.5" stopColor="#f4f7f8" />
              <stop offset="1" stopColor="#aab5ba" />
            </linearGradient>
          </defs>
          {/* Pipes: drain from the sink, trap, pipe to the wall */}
          <rect x="470" y="0" width="80" height="250" fill="url(#pipe)" />
          <rect x="450" y="230" width="120" height="44" rx="8" fill="#dfe5e8" />
          <path d="M470 274 V340 a90 90 0 0 0 180 0 V300 H880" fill="none" stroke="url(#pipe)" strokeWidth="78" />
          {/* Leak: the joint drips */}
          {drops.map((d, k) => (
            <ellipse key={k} cx="510" cy={300 + (d / 0.62) ** 2 * 512} rx="12" ry="17" fill="#7fc4e8" opacity={d < 0.62 ? 0.9 : 0} />
          ))}
          {/* Floor and puddle */}
          <rect x="0" y="700" width="1080" height="320" fill="#5b3f2b" />
          <ellipse cx="520" cy="820" rx={190 * puddle} ry={42 * puddle} fill="#5e9fc2" opacity="0.75" />
          <ellipse cx="500" cy="812" rx={110 * puddle} ry={18 * puddle} fill="#bfe3f5" opacity="0.5" />
          {drops.map((d, k) => {
            const r = d >= 0.62 ? (d - 0.62) / 0.38 : 0;
            return <ellipse key={"r" + k} cx="510" cy="814" rx={18 + r * 90} ry={5 + r * 18} fill="none" stroke="#d7f0fb" strokeWidth="3" opacity={d >= 0.62 ? 1 - r : 0} />;
          })}
        </svg>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 55%, rgba(0,0,0,0) 40%, rgba(5,14,20,0.7) 100%)" }} />
      </div>
      <div
        style={{
          position: "absolute",
          top: square ? 80 : SAFE.top + 30,
          left: 70,
          right: 70,
          height: square ? undefined : height,
        }}
      >
        <PopTitle text={title} gold={gold} time={time} size={square ? 70 : 92} />
      </div>
    </div>
  );
};

/** Wave and Orange Money cards floating out of the phone (the subscription is paid from the phone). */
export const PayCards: React.FC<{ texts: Record<string, string>; time: number; duration: number }> = ({ texts, time, duration }) => {
  const { fps } = useVideoConfig();
  const p = (t: number) => t * duration;
  const pop = (at: number) => spring({ frame: Math.round((time - p(at)) * fps), fps, config: { damping: 13, mass: 0.9 } });
  const leave = interpolate(time, [p(0.56), p(0.64)], [1, 0], clamp);
  const cards = [
    { name: texts.wave, fill: "#1DC8F2", ink: "#0B3B4F" },
    { name: texts.orange, fill: "#FF7900", ink: "#FFFFFF" },
  ];
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 40, opacity: leave }}>
      <div style={{ position: "absolute", left: 80, right: 80, top: 560, display: "flex", gap: 40, perspective: 1400 }}>
        {cards.map((c, i) => {
          const inP = pop(0.24 + i * 0.07);
          const float = Math.sin(time * 1.6 + i * 1.3) * 8;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                opacity: inP,
                transform: `translateY(${(1 - inP) * 220 + float}px) rotateY(${(i ? 12 : -12) * (1 - inP * 0.6)}deg) scale(${0.6 + inP * 0.4})`,
                borderRadius: 34,
                background: color.white,
                border: `1px solid ${color.ligne}`,
                boxShadow: "0 30px 60px rgba(19,34,43,0.22), 0 8px 18px rgba(19,34,43,0.12)",
                padding: "44px 30px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 26,
              }}
            >
              <div style={{ width: 120, height: 120, borderRadius: 32, background: c.fill, display: "grid", placeItems: "center" }}>
                <svg width="62" height="62" viewBox="0 0 24 24" fill="none" stroke={c.ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
                  <path d="M10.5 18.5h3" />
                </svg>
              </div>
              <div style={{ fontFamily: font.text, fontWeight: 700, fontSize: 46, color: color.charbon }}>{c.name}</div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 960, display: "flex", justifyContent: "center", opacity: pop(0.36) }}>
        <div style={{ fontFamily: font.text, fontWeight: 600, fontSize: 36, color: color.charbonDoux, background: "rgba(255,255,255,0.85)", padding: "12px 28px", borderRadius: 999 }}>
          {texts.caption}
        </div>
      </div>
    </div>
  );
};

/** The phone pushed back while the payment cards float. */
export const payDepth = (time: number, duration: number) => {
  const back = interpolate(time, [0.18 * duration, 0.28 * duration, 0.56 * duration, 0.64 * duration], [0, 1, 1, 0], clamp);
  return { back, style: { transform: `scale(${1 - 0.1 * ease(back)})`, transformOrigin: "50% 45%", filter: `blur(${back * 6}px)` } as React.CSSProperties };
};

/** Atlantic-blue panel with the fine grid and the pattern band (call to action, covers). */
export const NightPanel: React.FC<{ children?: React.ReactNode; band?: boolean }> = ({ children, band = true }) => (
  <div style={{ position: "absolute", inset: 0, background: color.nuit, overflow: "hidden" }}>
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundImage: "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
        backgroundSize: "56px 56px",
      }}
    />
    <div style={{ position: "absolute", width: 1200, height: 1200, left: -60, top: "18%", borderRadius: "50%", background: "radial-gradient(circle, rgba(242,181,68,0.18), rgba(242,181,68,0) 60%)" }} />
    {children}
    {band && (
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 56, backgroundImage: `url(${staticFile("brand/bande.svg")})`, backgroundRepeat: "repeat-x", backgroundSize: "auto 56px" }} />
    )}
  </div>
);

export const Logo: React.FC<{ size: number; dark?: boolean }> = ({ size, dark = true }) => (
  <div style={{ fontFamily: font.display, fontWeight: 700, fontSize: size, letterSpacing: "0.02em" }}>
    <span style={{ color: dark ? color.white : color.nuit }}>SENE</span>
    <span style={{ color: dark ? color.ambre : color.laterite }}>CARE</span>
  </div>
);

/** Call to action: logo, title, the orange button (pulsing in the last second), the site, the signature. */
export const CallToAction: React.FC<{ title: string; gold: string[]; texts: Record<string, string>; time: number; duration: number; format: Format }> = ({
  title,
  gold,
  texts,
  time,
  duration,
  format,
}) => {
  const { fps } = useVideoConfig();
  const square = format === "square";
  const inP = (delay: number) => spring({ frame: Math.round((time - delay) * fps), fps, config: { damping: 15 } });
  const fadeIn = interpolate(time, [0, 0.35], [0, 1], clamp);
  const pulse = time > duration - 1.2 ? 1 + 0.06 * Math.max(0, Math.sin((time - (duration - 1.2)) * Math.PI * 2.5)) : 1;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: fadeIn }}>
      <NightPanel>
        <div
          style={{
            position: "absolute",
            left: 70,
            right: 70,
            top: square ? 90 : SAFE.top,
            bottom: square ? 110 : SAFE.bottom - 60,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: square ? 40 : 64,
          }}
        >
          <div style={{ opacity: inP(0.1), transform: `translateY(${(1 - inP(0.1)) * 30}px)` }}>
            <Logo size={square ? 76 : 104} />
          </div>
          <PopTitle text={title} gold={gold} time={time} size={square ? 58 : 76} start={0.4} />
          <div style={{ transform: `scale(${inP(1.1) * pulse})`, opacity: inP(1.1) }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 22,
                padding: square ? "28px 60px" : "36px 78px",
                borderRadius: 999,
                background: `linear-gradient(180deg, ${color.boutonHaut}, ${color.boutonBas})`,
                color: color.white,
                fontFamily: font.text,
                fontWeight: 700,
                fontSize: square ? 46 : 58,
                boxShadow: "0 24px 50px rgba(217,98,43,0.45), inset 0 1px 0 rgba(255,255,255,0.35)",
              }}
            >
              {texts.button}
              <svg width={square ? 40 : 50} height={square ? 40 : 50} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </div>
          </div>
          <div style={{ opacity: inP(1.4), fontFamily: font.mono, fontWeight: 700, fontSize: square ? 36 : 44, letterSpacing: "0.08em", color: color.white }}>{texts.site}</div>
          <div style={{ opacity: inP(1.7), fontFamily: font.text, fontWeight: 600, fontSize: square ? 30 : 36, color: color.or }}>{texts.signature}</div>
        </div>
      </NightPanel>
    </div>
  );
};
