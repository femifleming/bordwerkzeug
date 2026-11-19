# Requests

- 2026-11-15 — "knowing me and the things im interested in, can you make me a fun app that teaches me dutch, i want to use it to really learn dutch by the end of using it for a long while, it needs to be able to speak to me too so i understand how to pronounce things"
- 2026-11-15 — "im starting off with no knowlege of dutch at all, is the app still good?" → "do both": English/Dutch UI toggle (auto: English until Blok 1 done) + Lesson 0 (sounds & spelling)
- 2026-11-15 — Spreekbuis plug-in: Tongval reads ~/Library/Application Support/Spreekbuis/plays.json at launch → ♪ heard-in-your-music counts + listening XP (1 per 5 plays, max 30/day)
- 2026-11-15 — "make sure the voice for tangval is very high quality, not old tts dutch." → only compact Apple voices installed; app now auto-picks premium > enhanced > Piper neural (pre-rendered cache, tools/render-voice.sh) > compact, one-time download notice, re-scan on focus; samples + ranking in VOICES.md
- 2026-11-15 — "get the highest quality languafe speaking model for tongval" → local neural engines compared (Voxtral TTS 4B / Chatterbox Multilingual / XTTS-v2 / Piper), samples in voice-samples/, winner pre-rendered for the whole course by tools/render-voice.sh; ranking + commands in VOICES.md
