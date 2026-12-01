import React from "react";
import { cancelRender, Composition, continueRender, delayRender, staticFile } from "remotion";
import { EpisodeVideo, type EpisodeProps } from "./Episode";
import { EPISODES } from "./episodes";
import { FPS, HEIGHT, timeline, WIDTH } from "./timeline";
import { AdCover, AdVideo, cutOf, type AdProps } from "./ad/AdVideo";
import { adTimeline } from "./ad/adTimeline";

// The app's own fonts (public/brand), loaded before any frame is rendered.
const fonts: [string, string, string][] = [
  ["Unbounded", "brand/unbounded-latin-700-normal.woff2", "700"],
  ["Bricolage Grotesque", "brand/bricolage-grotesque-latin-600-normal.woff2", "600"],
  ["Bricolage Grotesque", "brand/bricolage-grotesque-latin-700-normal.woff2", "700"],
  ["Space Mono", "brand/space-mono-latin-700-normal.woff2", "700"],
];
const waitForFonts = delayRender("fonts");
Promise.all(
  fonts.map(([family, file, weight]) => {
    const face = new FontFace(family, `url(${staticFile(file)}) format("woff2")`, { weight });
    (document.fonts as unknown as Set<FontFace>).add(face);
    return face.load();
  }),
)
  .then(() => continueRender(waitForFonts))
  .catch((err) => cancelRender(err));

const defaults: EpisodeProps = { ep: "01", voice: [], screens: {}, music: null };
const adDefaults: AdProps = { cut: "full", variant: "A", format: "vertical", voice: {}, screens: {}, music: null };
const adLength = ({ props }: { props: AdProps }) => ({ durationInFrames: Math.ceil(adTimeline(cutOf(props), props.voice).total * FPS) });

export const Root: React.FC = () => (
  <>
  <Composition
    id="Episode"
    component={EpisodeVideo}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS * 60}
    defaultProps={defaults}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.ceil(timeline(EPISODES[props.ep], props.voice).total * FPS),
    })}
  />
    {/* SENECARE ad (ads/ad.ts): 9:16 for Reels / TikTok / Shorts, 1:1 for the feeds, and their covers. */}
    <Composition id="Ad" component={AdVideo} fps={FPS} width={WIDTH} height={HEIGHT} durationInFrames={FPS * 45} defaultProps={adDefaults} calculateMetadata={adLength} />
    <Composition id="AdSquare" component={AdVideo} fps={FPS} width={WIDTH} height={WIDTH} durationInFrames={FPS * 45} defaultProps={{ ...adDefaults, format: "square" }} calculateMetadata={adLength} />
    <Composition id="AdCover" component={AdCover} fps={FPS} width={WIDTH} height={HEIGHT} durationInFrames={1} defaultProps={{ variant: "A", format: "vertical" as const, screens: {} }} />
    <Composition id="AdCoverSquare" component={AdCover} fps={FPS} width={WIDTH} height={WIDTH} durationInFrames={1} defaultProps={{ variant: "A", format: "square" as const, screens: {} }} />
  </>
);
