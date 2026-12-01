import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { fullCut, HOOKS, shortCut, type AdCut } from "../../ads/ad";
import { LiveMap, OfflineOverlay, offlineDim, SlotCards, slotsDepth, Sparks } from "../components/Overlays";
import { PhoneStage, tapsOf, type Screens } from "../components/PhoneStage";
import { color } from "../theme";
import { AD_LEAD, adSubtitles, adTimeline, type TimedAdScene } from "./adTimeline";
import { AdBackdrop, AdSubtitle, CallToAction, Hook, Logo, NightPanel, PayCards, payDepth, PopTitle, SceneBadge, stageStyle, type Format } from "./AdParts";
import { Badge } from "../components/Badge";

export type AdProps = {
  cut: "full" | "short";
  variant: string;
  format: Format;
  /** Measured length (s) of each voice file, by name. */
  voice: Record<string, number>;
  screens: Screens;
  music: string | null;
};

export const cutOf = (props: Pick<AdProps, "cut" | "variant">): AdCut => (props.cut === "short" ? shortCut : fullCut(props.variant));

/** Taps (soft click) and dings (request sent, five stars) of the whole video, in seconds. */
export function soundEffects(scenes: TimedAdScene[], screens: Screens): { t: number; kind: "tap" | "ding" }[] {
  return scenes.flatMap((s) => {
    const fx: { t: number; kind: "tap" | "ding" }[] = tapsOf(s.steps ?? [], screens, s.duration).map((tap) => ({ t: s.start + tap.t, kind: "tap" as const }));
    if (s.kind === "slots") fx.push({ t: s.start + 0.62 * s.duration, kind: "tap" });
    if (s.kind === "offline") fx.push({ t: s.start + 0.66 * s.duration, kind: "ding" });
    if (s.voice === "validation" && fx[0]) fx.push({ t: fx[0].t + 0.05, kind: "ding" });
    return fx;
  });
}

const PhoneScene: React.FC<{ scene: TimedAdScene; screens: Screens; time: number; format: Format }> = ({ scene, screens, time, format }) => {
  const steps = scene.steps ?? [];
  const d = scene.duration;
  const texts = scene.texts ?? {};
  let phone: React.ReactNode;
  let overlay: React.ReactNode = null;
  switch (scene.kind) {
    case "offline":
      phone = <PhoneStage steps={steps} screens={screens} duration={d} time={time} dim={offlineDim(time, d)} />;
      overlay = <OfflineOverlay texts={texts} time={time} duration={d} />;
      break;
    case "slots": {
      const depth = slotsDepth(time, d);
      phone = <PhoneStage steps={steps} screens={screens} duration={d} time={time} style={depth.style} dim={depth.back * 0.35} />;
      overlay = <SlotCards texts={texts} time={time} duration={d} />;
      break;
    }
    case "tracking":
      phone = <PhoneStage steps={steps} screens={screens} duration={d} time={time} />;
      overlay = <LiveMap texts={texts} time={time} duration={d} />;
      break;
    case "pay": {
      const depth = payDepth(time, d);
      phone = <PhoneStage steps={steps} screens={screens} duration={d} time={time} style={depth.style} dim={depth.back * 0.35} />;
      overlay = <PayCards texts={texts} time={time} duration={d} />;
      break;
    }
    default: {
      const taps = tapsOf(steps, screens, d);
      const rating = scene.voice === "validation" ? taps[0] : undefined;
      phone = (
        <PhoneStage
          steps={steps}
          screens={screens}
          duration={d}
          time={time}
          screenOverlay={rating ? <Sparks x={rating.x} y={rating.y} at={rating.t} time={time} /> : null}
        />
      );
    }
  }
  const fadeIn = interpolate(time, [0, 0.2], [0, 1], { extrapolateRight: "clamp" });
  return (
    <>
      <AdBackdrop time={time} />
      <div style={{ ...stageStyle(format), opacity: fadeIn }}>
        {phone}
        {overlay}
      </div>
      {scene.badge && <SceneBadge text={scene.badge} format={format} time={time} />}
    </>
  );
};

/** « SeneCare s'occupe de votre maison. »: the phone flies in on the space, the title above it. */
const PromiseScene: React.FC<{ scene: TimedAdScene; screens: Screens; time: number; format: Format }> = ({ scene, screens, time, format }) => {
  const { fps } = useVideoConfig();
  const fly = spring({ frame: Math.round(time * fps), fps, config: { damping: 15, mass: 1.1 } });
  const square = format === "square";
  return (
    <>
      <AdBackdrop time={time} />
      <div style={stageStyle(format, true)}>
        <PhoneStage
          steps={scene.steps ?? []}
          screens={screens}
          duration={scene.duration}
          time={time}
          style={{ transform: `translateY(${(1 - fly) * 1100}px) rotate(${(1 - fly) * 9}deg)`, transformOrigin: "50% 100%" }}
        />
      </div>
      <div style={{ position: "absolute", zIndex: 48, ...(square ? { left: 56, width: 440, top: 110 } : { left: 70, right: 70, top: 262 }) }}>
        <PopTitle text={scene.title ?? ""} gold={scene.titleGold} time={time} size={square ? 50 : 66} align={square ? "left" : "center"} colorText={color.nuit} colorGold={color.laterite} start={0.25} />
      </div>
    </>
  );
};

export const AdVideo: React.FC<AdProps> = (props) => {
  const { voice, screens, music, format } = props;
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const time = frame / fps;
  const { scenes } = adTimeline(cutOf(props), voice);
  const scene = scenes.find((s) => time >= s.start && time < s.start + s.duration) ?? scenes[scenes.length - 1];
  const local = time - scene.start;
  const chunk = adSubtitles(scenes).find((c) => time >= c.start && time < c.end) ?? null;
  const end = durationInFrames / fps;
  const ctaStart = scenes.find((s) => s.kind === "cta")?.start ?? end;

  let content: React.ReactNode;
  if (scene.kind === "hook") content = <Hook title={scene.title ?? ""} gold={scene.titleGold ?? []} time={local} duration={scene.duration} format={format} />;
  else if (scene.kind === "cta")
    content = <CallToAction title={scene.title ?? ""} gold={scene.titleGold ?? []} texts={scene.texts ?? {}} time={local} duration={scene.duration} format={format} />;
  else if (scene.kind === "promise") content = <PromiseScene scene={scene} screens={screens} time={local} format={format} />;
  else content = <PhoneScene scene={scene} screens={screens} time={local} format={format} />;

  // Square, phone scenes: the pill sits in the left column (under the badge, or under the promise title).
  const side = format === "square" && scene.kind !== "hook";
  return (
    <AbsoluteFill style={{ background: color.sable, overflow: "hidden" }}>
      {content}
      <div style={side && scene.kind === "promise" ? { position: "absolute", inset: 0, transform: "translateY(220px)" } : undefined}>
        <AdSubtitle chunk={chunk} time={time} format={format} side={side} />
      </div>
      {scenes.map((s) => (
        <Sequence key={s.voice + s.index} from={Math.round((s.start + AD_LEAD) * fps)} durationInFrames={Math.ceil((s.voiceDuration + 0.3) * fps)}>
          <Audio src={staticFile(`ad/vo/${s.voice}.mp3`)} />
        </Sequence>
      ))}
      {soundEffects(scenes, screens).map((fx, i) => (
        <Sequence key={"fx" + i} from={Math.max(0, Math.round(fx.t * fps))} durationInFrames={Math.round(1.5 * fps)}>
          <Audio src={staticFile(`ad/sfx/${fx.kind}.wav`)} volume={fx.kind === "tap" ? 0.35 : 0.3} />
        </Sequence>
      ))}
      {music && (
        <Audio
          src={staticFile(music)}
          // Under the voice, louder on the call to action, faded out at the end.
          volume={(f) =>
            interpolate(f / fps, [0, 0.4, ctaStart - 0.3, ctaStart + 0.4, end - 1.2, end], [0.12, 0.16, 0.16, 0.26, 0.26, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      )}
    </AbsoluteFill>
  );
};

/** Cover image of a version: the hook title on Atlantic blue, the badge, the app on the phone. */
export const AdCover: React.FC<{ variant: string; format: Format; screens: Screens }> = ({ variant, format, screens }) => {
  const square = format === "square";
  const hook = HOOKS[variant];
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <NightPanel>
        <div
          style={{
            position: "absolute",
            ...(square ? { left: 60, width: 470, top: 120 } : { left: 70, right: 70, top: 262 }),
            display: "flex",
            flexDirection: "column",
            alignItems: square ? "flex-start" : "center",
            gap: 36,
            zIndex: 10,
          }}
        >
          <Badge size={square ? 24 : 30}>SENECARE</Badge>
          <PopTitle text={hook.title} gold={hook.gold} time={20} size={square ? 54 : 84} align={square ? "left" : "center"} />
          {square && <Logo size={52} />}
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 1080,
            height: 1920,
            transformOrigin: "540px 150px",
            transform: square ? "translate(250px, -40px) scale(0.6) rotate(4deg)" : "translate(0px, 860px) scale(0.66) rotate(-3deg)",
          }}
        >
          <PhoneStage steps={[{ at: 0, screen: "espace" }]} screens={screens} duration={1} time={0.5} />
        </div>
      </NightPanel>
    </AbsoluteFill>
  );
};
