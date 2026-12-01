# Vidéos tutoriels SENECARE

Stories verticales 1080×1920 (Remotion), voix off française, sous-titres incrustés + `.srt`.

    npm install
    npm run capture:ep -- 01   # vrais écrans de l'app (Playwright, base « senecare_video » jetable, données fictives)
    npm run render:ep -- 01    # voix (edge-tts fr-FR-DeniseNeural, ou ElevenLabs si ELEVENLABS_API_KEY), musique, .srt, MP4
    npm run studio             # aperçu interactif

- Épisodes : `episodes/0X.ts` (une phrase de voix par scène, mots en doré, taps / zooms en fraction de la scène).
  Ajouter le nouvel épisode dans `src/episodes.ts`.
- Composants : `PhoneFrame`, `TapIndicator`, `Subtitle`, `Badge`, `Intro`, `Outro`, `PhoneStage`, `Overlays`.
- Prérequis : SQL Server local, .NET 10, Node 23+, Python (edge-tts, numpy, Pillow), ffmpeg, Microsoft Edge.
- Sortie : `out/ep0X.mp4` (son normalisé à −14 LUFS) et `out/ep0X.srt`.

## Publicité (Reels, TikTok, Shorts, fil Facebook / Instagram)

    npm run render:ad                     # toutes les versions
    npm run render:ad -- ad-B             # une version
    npm run render:ad -- check ad-A 3 12  # images de contrôle à 3 s et 12 s (out/check-*.png)

- Script et storyboard : `ads/ad.ts` (accroches A / B / C, version complète, version 15 s). Écrans : ceux du TUTO 01.
- Versions : `ad-A`, `ad-B`, `ad-C` (complètes, 9:16, une par accroche), `ad-15s` (9:16), `ad-1x1` (complète, accroche A).
  Chaque version : `out/<version>.mp4`, `.srt` et `-cover.png`.
- Zones de sécurité : rien d'important dans les 250 px du haut ni les 350 px du bas (9:16).
- Musique amapiano (~110 BPM) et bruitages générés (`scripts/make_music_ad.py`, `scripts/make_sfx.py`) : aucun droit à
  régler. Aucun chiffre (prix, délai, nombre de techniciens) n'est écrit dans la pub.
