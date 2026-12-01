import type { PhoneStep } from "../episodes/types.ts";

// SENECARE ad (Reels / TikTok / Shorts): a conversion video built on the real screens of TUTO 01
// (public/ep01/screens). Demo people are fictional (Awa Ndiaye, Villa Ouakam, technician Ibrahima Ndoye).
// No figure (price, number of technicians, guaranteed delay) is written here: the claims are the app's own
// (« techniciens formés », « à l'heure annoncée », emergencies first, Wave / Orange Money, seasonal tips).

export type AdKind = "hook" | "promise" | "phone" | "offline" | "slots" | "tracking" | "pay" | "cta";

export type AdScene = {
  /** Voice file name (public/ad/vo/<voice>.mp3). */
  voice: string;
  kind: AdKind;
  /** Gold pill at the top of the phone scenes (« • RAPIDE »), never spoken. */
  badge?: string;
  /** Big title (hook, promise, call to action), spoken first. */
  title?: string;
  titleGold?: string[];
  /** What the voice says when it differs from the text on screen (commas instead of full stops: shorter pauses). */
  say?: string;
  /** Subtitle line; spoken unless `silentLine` (the hook's line only shows). */
  line?: string;
  gold?: string[];
  silentLine?: boolean;
  minSeconds?: number;
  steps?: PhoneStep[];
  texts?: Record<string, string>;
};

export type AdCut = { name: string; scenes: AdScene[] };

/** The three hooks of the A/B test (first 3 seconds); the rest of the video is the same. */
export const HOOKS: Record<string, { title: string; gold: string[]; say?: string }> = {
  A: { title: "Une fuite. Une panne. Personne à appeler ?", gold: ["Personne", "à", "appeler", "?"], say: "Une fuite, une panne, personne à appeler ?" },
  B: { title: "Fini d'attendre un artisan qui ne vient jamais.", gold: ["qui", "ne", "vient", "jamais."] },
  C: { title: "Votre maison a un problème ? Signalez-le en 30 secondes.", gold: ["30", "secondes."] },
};

const hook = (variant: string, minSeconds = 3.2): AdScene => ({
  voice: `hook-${variant}`,
  kind: "hook",
  title: HOOKS[variant].title,
  titleGold: HOOKS[variant].gold,
  say: HOOKS[variant].say,
  line: "Un technicien chez vous, à l'heure annoncée.",
  gold: ["à l'heure annoncée"],
  silentLine: true,
  minSeconds,
});

const offlineTexts = {
  offline: "Hors connexion",
  waiting: "Demande enregistrée",
  waitingText: "Elle partira dès le retour du réseau",
  online: "Réseau retrouvé",
  sent: "Demande envoyée",
};

const slotTexts = {
  notifTitle: "Choisissez votre créneau",
  notifText: "Demande SC-2026-000001 · Plomberie",
  slot1: "mar. 24 nov. · 09:00 – 11:00",
  slot2: "mar. 24 nov. · 15:00 – 17:00",
  slot3: "mer. 25 nov. · 10:00 – 12:00",
  chosen: "Créneau confirmé",
};

const trackingTexts = { name: "Ibrahima Ndoye", status: "Technicien en route", home: "Villa Ouakam" };

const report: AdScene = {
  voice: "report",
  kind: "phone",
  badge: "SIGNALER EN 30 S",
  line: "Signalez en 3 étapes. Une photo suffit. Les urgences passent en priorité.",
  gold: ["3 étapes", "en priorité"],
  minSeconds: 6.4,
  steps: [
    { at: 0, screen: "espace", zoom: { target: "report", scale: 1.3 } },
    { at: 0.1, tap: "report" },
    { at: 0.17, screen: "report-trade", zoom: null },
    { at: 0.27, tap: "plumbing" },
    { at: 0.31, screen: "report-trade-chosen", zoom: { target: "plumbing", scale: 1.35 } },
    { at: 0.45, screen: "report-described", zoom: { target: "photo", scale: 1.4 } },
    { at: 0.63, screen: "report-urgency", zoom: null },
    { at: 0.72, tap: "critical" },
    { at: 0.76, screen: "report-urgency-chosen", zoom: { target: "critical", scale: 1.4 } },
  ],
};

const tracking = (line: string, voice: string, minSeconds: number): AdScene => ({
  voice,
  kind: "tracking",
  badge: "SUIVI EN DIRECT",
  line,
  gold: ["en direct"],
  minSeconds,
  steps: [
    { at: 0, screen: "technician", zoom: { target: "technician", scale: 1.25 } },
    { at: 0.3, screen: "on-the-way", zoom: null },
  ],
  texts: trackingTexts,
});

const cta = (minSeconds: number): AdScene => ({
  voice: "cta",
  kind: "cta",
  title: "Votre maison entre de bonnes mains.",
  titleGold: ["de", "bonnes", "mains."],
  line: "Abonnez-vous sur senecare.net.",
  minSeconds,
  texts: { button: "Abonnez-vous", site: "senecare.net", signature: "Du plan à la réalité." },
});

/** Full version (35–45 s), for one hook variant. */
export const fullCut = (variant: string): AdCut => ({
  name: variant,
  scenes: [
    hook(variant),
    {
      voice: "promise",
      kind: "promise",
      badge: "SENECARE",
      title: "SeneCare s'occupe de votre maison.",
      titleGold: ["votre", "maison."],
      line: "Des techniciens formés, un suivi de A à Z.",
      gold: ["formés", "de A à Z"],
      minSeconds: 4.2,
      steps: [{ at: 0, screen: "espace" }],
    },
    report,
    {
      voice: "offline",
      kind: "offline",
      badge: "MÊME SANS RÉSEAU",
      line: "Pas de réseau ? Votre demande part dès que la connexion revient.",
      gold: ["Pas de réseau"],
      minSeconds: 4.8,
      steps: [
        { at: 0, screen: "report-send" },
        { at: 0.12, tap: "send" },
        { at: 0.78, screen: "sent" },
      ],
      texts: offlineTexts,
    },
    {
      voice: "slots",
      kind: "slots",
      badge: "VOUS CHOISISSEZ L'HEURE",
      line: "SeneCare vous propose des créneaux. Vous choisissez.",
      gold: ["Vous choisissez"],
      minSeconds: 5,
      steps: [
        { at: 0, screen: "slots" },
        { at: 0.82, screen: "slots-chosen" },
      ],
      texts: slotTexts,
    },
    tracking("Vous savez qui vient, et vous suivez son arrivée en direct.", "tracking", 5),
    {
      voice: "validation",
      kind: "phone",
      badge: "QUALITÉ CONTRÔLÉE",
      line: "Vous validez le travail et notez le technicien.",
      gold: ["notez"],
      minSeconds: 4,
      steps: [
        { at: 0, screen: "completed", zoom: { target: "five", scale: 1.2 } },
        { at: 0.32, tap: "five" },
        { at: 0.55, zoom: { target: "validate", scale: 1.3 } },
        { at: 0.82, tap: "validate" },
      ],
    },
    {
      voice: "pay",
      kind: "pay",
      badge: "WAVE · ORANGE MONEY",
      line: "Un abonnement, payé avec Wave ou Orange Money. Et des conseils pour éviter les pannes.",
      gold: ["Wave", "Orange Money"],
      minSeconds: 5.5,
      steps: [
        { at: 0, screen: "espace-after", zoom: { target: "subscription", scale: 1.35 } },
        { at: 0.62, zoom: { target: "tip", scale: 1.35 } },
      ],
      texts: { wave: "Wave", orange: "Orange Money", caption: "Payez depuis votre téléphone" },
    },
    cta(5.6),
  ],
});

/** Short version (about 15 s): hook → report in 30 s → live follow-up → call to action. */
export const shortCut: AdCut = {
  name: "15s",
  scenes: [
    hook("A", 2.8),
    {
      ...report,
      voice: "short-report",
      line: "Signalez une panne en 30 secondes, avec une photo.",
      gold: ["30 secondes"],
      minSeconds: 4.2,
      steps: [
        { at: 0, screen: "espace", zoom: { target: "report", scale: 1.3 } },
        { at: 0.12, tap: "report" },
        { at: 0.2, screen: "report-trade-chosen", zoom: { target: "plumbing", scale: 1.35 } },
        { at: 0.5, screen: "report-described", zoom: { target: "photo", scale: 1.4 } },
        { at: 0.78, screen: "report-urgency-chosen", zoom: { target: "critical", scale: 1.4 } },
      ],
    },
    tracking("Vous suivez le technicien en direct.", "short-tracking", 3.6),
    cta(3.6),
  ],
};

/** Boxes the ad needs on the TUTO 01 screens (app-screen CSS px, read on the captures). */
export const EXTRA_BOXES: Record<string, Record<string, { x: number; y: number; w: number; h: number }>> = {
  completed: { validate: { x: 37, y: 713, w: 217, h: 44 } },
  "espace-after": { subscription: { x: 17, y: 356, w: 356, h: 166 }, tip: { x: 17, y: 541, w: 356, h: 155 } },
};
