# Tongval voices — ranking, what the app uses, exact commands

Checked 2026-11-15 on this Mac (Apple M2 Max, 32 GB, macOS 27).
Requests: "make sure the voice for tangval is very high quality, not old tts dutch." → "get the highest quality languafe speaking model for tongval".

## 1. Winner: Voxtral TTS (Mistral, March 2026) — `nl_female` + `nl_male`, run locally with MLX

Tongval's course is now spoken by **Voxtral-4B-TTS-2603** (open weights, CC BY-NC 4.0 = fine for personal use, not gated),
a 4-billion-parameter speech language model with **native Dutch voice presets** (`nl_female`, `nl_male`; 9 languages), 24 kHz output,
running fully offline on this Mac through `mlx-audio` (4-bit MLX weights, 2.5 GB). It is the best-documented Dutch model of 2026:
Mistral's human evaluations rate its naturalness above ElevenLabs Flash v2.5, and unlike the zero-shot cloners (Chatterbox, XTTS) its
Dutch voices were trained as Dutch, so g/ch, ui, eu and ij come from a Dutch speaker rather than from an English reference clip.

Speed on this Mac: **RTF 0.81** (11.4 s to generate 14 s of speech, 5 sentences, after a 1.8 s model load) — faster than real time.
The whole course (2927 unique strings ≈ 3115 lines, lower-cased duplicates merged) renders in roughly an hour per voice;
see "Render log" at the end for the measured minutes.

Why not the others (all samples in `~/tongval/voice-samples/`, same five sentences, hard sounds in sentence 5:
"Scheveningen, graag, huis, leuk, ijs, acht uur"):

| # | engine · voice | class | rate | Dutch | RTF here | verdict |
|---|---|---|---|---|---|---|
| 1 | **Voxtral TTS 4B** · nl_female / nl_male | 2026 speech LLM, native nl presets | 24 kHz | native | **0.81** (MLX 4-bit) | **winner** — `voice-samples/voxtral/01–05.wav`, `voice-samples/voxtral-male/` |
| 2 | XTTS-v2 · "Ana Florence" | 2023 GPT-2 + HiFi-GAN, zero-shot clone | 24 kHz | supported, English-trained speakers | 1.23 (torch MPS) | decent but older; known Dutch artefacts; `voice-samples/xtts/` |
| 3 | Chatterbox Multilingual · default voice | 2025 0.5B LLM + S3Gen, zero-shot clone | 24 kHz | supported (23 langs) | 3.79 (torch MPS) | too slow for a full course (~6 h) and sentence 3 came out 2.0 s (likely truncated); `voice-samples/chatterbox/` |
| 4 | Piper · nl_NL-pim-medium | VITS, 2 h scripted Dutch studio speech | 22.05 kHz | native | 0.07 (CPU) | fast fallback, kept and rendered; `voice-samples/piper-nl_NL-pim-medium.wav` |
| 5 | Piper · nl_BE-nathalie-medium | VITS | 22.05 kHz | native (Flemish) | 0.07 | kept and rendered; `…nathalie…wav` |
| 6 | Piper · ronnie / rdh / mls-low | VITS | 22 / 16 kHz | native | — | samples only |
| 7 | Apple Xander / Ellen (compact) | concatenative compact voice — what you heard before | 22.05 kHz | native | — | `voice-samples/apple-Xander-compact.wav`, `apple-Ellen-compact.wav` |

Objective checks (I cannot listen — ranking is by model class, Dutch-native training, sample rate and these metrics): all engines produced
plausible durations (2–4.6 s per sentence), no clipping; Voxtral's raw output is quiet (peak ≈ 0.4) so the cache renderer peak-normalises every
clip to 0.89. Apple's nl-NL recogniser could not be used as a word-accuracy judge: it needs a Speech Recognition permission click that no one
was there to give. **Please listen to `voice-samples/voxtral/05.wav` vs `xtts/05.wav` vs `piper-nl_NL-pim-medium.wav` once** — if a different
one sounds better to you, change the order in `Bridge.engineRank` (mac/main.swift) and rebuild, or just pick a voice in Instellingen.

Not tried, with reasons: Fish OpenAudio S1-mini (gated HF repo → needs an account), Kyutai Pocket TTS (gated), Qwen3-TTS (10 languages, no
Dutch), Higgs Audio v2 (no Dutch), Parkiet (Dutch-native Dia port, 1.6B — 6.4 GB weights, over the disk budget next to the others; the
strongest untested candidate if the budget grows), Kokoro / F5-TTS / Orpheus (no Dutch), ElevenLabs etc. (API key).

## 2. Apple voices on this Mac (fallback only)

*Update 2026-11-19: Xander (Enhanced), Claire (Enhanced) and Ellen (Enhanced) are installed now, so the fallback for text
outside the cache is Xander (Enhanced) and the one-time "old compact voice" notice no longer shows. What follows is
the state on 2026-11-15.*

Only the **compact** voices were installed: Xander (nl-NL, `com.apple.voice.compact.nl-NL.Xander`) and Ellen (nl-BE). They are the old,
robotic sound and are now only used for text that is not in the neural cache (free typing, a few UI sentences). To make even the fallback
good, download once: **System Settings → Accessibility → Spoken Content → System Voice → Manage Voices… → Dutch → Xander (Enhanced),
Claire (Premium), Ellen (Enhanced)**. Tongval re-scans voices every time it regains focus.

## 3. How Tongval plays it

* `tools/render-voice.sh` extracts every Dutch string from `web/data/*.js` (words, sentences, dialog lines, the Dutch part of grammar
  cells, story lines, sound-lab words/pairs, lesson 0, lesson titles, the greetings on Vandaag, every single-word tile) and renders it to
  `~/Library/Application Support/Tongval/voice/<engine>-<voice>/<sha1>.m4a` (AAC 64 kbps mono) + `<sha1>.json` (text, duration, word
  start times — phoneme-aligned for Piper, proportional for the others). Key = sha1(text trimmed, whitespace collapsed, lower-cased).
* `mac/main.swift` picks, for "automatisch": best cached engine (`engineRank`: voxtral 40 > chatterbox 30 > xtts 20 > piper 10, nl-NL before
  nl-BE, female preset first) → if the text is not in that voice's cache, any other cached voice → Apple premium > enhanced > compact.
  An Apple voice picked by name in Instellingen is used as picked (it is not overruled by the cache).
  Speaker B uses the engine's second voice (`nl_male`), or the first voice pitched up +300 cents if only one is rendered.
  Clips play through AVAudioEngine with the speed slider (no pitch change). Instellingen → "Stem-engine" names the active engine, voice,
  clip count and fallback; Stem A / Stem B pickers list every voice with a *test* button.
* Re-run `tools/render-voice.sh` after adding course content (it only renders what is missing). Render Piper first: its clips are
  the length reference for the others (next section). `node tests/data.test.js` lists anything that is missing or suspicious.

## 3b. Length check — why some takes are thrown away (2026-11-19)

Voxtral is a speech language model, and on very short input it sometimes does not stop: the first full render contained
"het" as 10 s of invented speech, "a" as 40 s and "Goedenavond!" repeated for 18 s (nl_male), and "de" 3 s, "ze" 5 s, "handen" 9 s
(nl_female) — 24 such clips in nl_female and 80 in nl_male, mostly one-syllable words, i.e. exactly the tiles of the sentence
builder. Nobody had listened to all 5900 clips, and a plausible file size hid it.

`tools/render_cache.py` now measures every take of every engine except Piper against the Piper clip of the same string
(deterministic VITS, never rambles; Voxtral normally runs at 0.7× Piper's length):

* accepted: between 0.3× the Piper length and 1.6× + 0.25 s;
* otherwise the string is tried again, up to 8 takes (temperatures 0.6 0.6 0.4 0.8 0.3 0.6 0.5 0.7, with and without a full stop);
  generation is cut off one second past the limit, so a rambling take can no longer run to 4096 tokens and exhaust memory;
* if nothing is acceptable, the shortest take up to 2.2× + 0.4 s is used;
* if even that fails the string gets **no clip** and is listed in `<voice>/_skipped.json`; Tongval then speaks it with the next
  voice in the chain. A plain render does not retry those; `--verify` does.

`tools/render-voice.sh --verify voxtral nl_female` re-measures the clips that are already there and redoes the failures.
Result on 2026-11-19: nl_female complete (2654 of 2654 speakable strings); nl_male 2652, with `wat ...` and `'s` left to
nl_female — speaker B never says those; every dialogue line is in nl_male.

This is a length check, not a listening test: it catches rambling and cut-off clips, not a mispronounced word of the right
length. Your ears are still the only judge of that.


## 3c. Listening check — a word that comes out as a sentence (2026-11-19)

The length check leaves room: a one-word clip may be about twice Piper's length, and Voxtral sometimes uses that room to
say the word and then a few more ("de" at 1.3 s against Piper's 0.5 s). The user heard whole sentences where a word was
meant. `tools/check_clips.py` transcribes clips with Whisper (mlx-community/whisper-large-v3-turbo through mlx-audio,
Dutch forced; the tokenizer files come from openai/whisper-large-v3-turbo) and flags a clip that has clearly **more
words** than its text (two or more extra for 1–3-word strings) or reads a **symbol** out ("slash"). Whisper often
mishears a word said on its own, so a short wrong hearing is not counted.

* `tools/venv-voxtral/bin/python tools/check_clips.py "<cache>/voxtral-nl_male" --strings STRINGS.txt --out bad.json`
* `tools/render-voice.sh --asr-redo bad.json voxtral nl_male` re-renders exactly those strings.
* Every new Voxtral take is now checked by ear while rendering (`render_cache.py`, `--no-asr` to skip): a take that says
  something else is thrown away like a rambling one.
* `/` is spoken as a pause: the app says "dit / dat" as "dit, dat" (Voxtral said "dit slash dat").

## 4. Commands

    # the winner (skips what is cached; prints progress + ETA)
    cd ~/tongval
    tools/render-voice.sh voxtral nl_female            # whole course
    tools/render-voice.sh voxtral nl_male              # speaker B
    tools/render-voice.sh --lessons voxtral nl_female  # units + lesson 0 only (stories later)
    tools/render-voice.sh piper nl_NL-pim-medium       # fast baseline, ~4 min
    tools/render-voice.sh --text "Goedemorgen, ik heet Sanne." voxtral nl_female   # one string
    tools/render-voice.sh --verify voxtral nl_male     # re-measure existing clips, redo any that ramble or are cut short
    tools/render-voice.sh --list

    # one WAV straight from Voxtral (for Spreekbuis or anything else)
    HF_HOME=~/tongval/tools/hf ~/tongval/tools/venv-voxtral/bin/python -m mlx_audio.tts.generate \
        --model mlx-community/Voxtral-4B-TTS-2603-mlx-4bit --voice nl_female \
        --text "Goedemorgen, ik heet Sanne." --output_path out_dir --file_prefix sanne
    # python: from mlx_audio.tts.utils import load_model; m = load_model("mlx-community/Voxtral-4B-TTS-2603-mlx-4bit")
    #         for r in m.generate(text="…", voice="nl_female", temperature=0.6): r.audio (float32), r.sample_rate (24000)

    # Piper one-liner (fast fallback)
    echo "Goedemorgen" | ~/tongval/tools/venv/bin/python -I -m piper -m ~/tongval/tools/piper-voices/nl_NL-pim-medium.onnx -f out.wav

Installs (all under ~/tongval/tools, Python 3.12 via uv for the torch/MLX ones):

    uv venv --python 3.12 tools/venv-voxtral && uv pip install --python tools/venv-voxtral/bin/python mlx-audio "mistral-common[audio]" soundfile
    python3 -m venv tools/venv && tools/venv/bin/pip install "piper-tts[alignment]" soundfile      # Piper (+ onnx for word alignments)
    # Piper models: https://huggingface.co/rhasspy/piper-voices/resolve/main/nl/nl_NL/pim/medium/nl_NL-pim-medium.onnx (+ .onnx.json)
    # HF downloads: export HF_HOME=~/tongval/tools/hf HF_HUB_DISABLE_XET=1   (xet transfers failed once on this network)

Disk: `tools/` ≈ 3.5 GB after deleting the Chatterbox and XTTS venvs/weights (venv-voxtral 0.5 GB, Voxtral 4-bit 2.5 GB, Piper 0.5 GB).

## 5. Recommendation for Spreekbuis

Use the same Voxtral voice so the plug-in and the app sound identical: read the shared cache
`~/Library/Application Support/Tongval/voice/voxtral-nl_female/<sha1>.m4a` (key function above) or render with the one-liner in §4
(24 kHz float32 → convert as needed). Piper `nl_NL-pim-medium` is the fast no-GPU fallback. Once Apple's Claire (Premium) is installed,
`say -v "Claire (Premium)"` is a decent third option.

## Render log (filled in by the final pass)

Measured on 2026-11-15 (M2 Max, Voxtral 4-bit MLX, one clip at a time + afconvert):
* phase 1 — lesson strings (units 1–36 + lesson 0, words, sentences, dialog, grammar cells, single-word tiles), **nl_female**:
  **2410 clips in 45.8 min**, 2737 s of speech (45.6 min) → **RTF 1.00** end to end (0.81–0.90 for synthesis alone). 18:25 → 19:11.
* phase 2 — the same lesson strings, **nl_male** (speaker B), started 19:11, ~46 min expected (future re-renders of B only need
  `--dialog`: 278 lines, ~6 min — B never speaks anything else).
* phase 3 — stories, sound lab and UI sentences (~540 strings), nl_female, ~10 min, starts automatically after phase 2.
The chain runs unattended (`tools/render.log`); Tongval picks up new clips live (no restart), so the lessons already sound neural while
the stories are still rendering. Cache so far: voxtral-nl_female 2410 clips, voxtral-nl_male 29 clips, plus Piper pim/nathalie 2927 each.
Verified: `TONGVAL_SAY=goedemorgen /Applications/Tongval.app/Contents/MacOS/Tongval` logs "cache voxtral-nl_female" for A and
"cache voxtral-nl_male" for B. Re-run the chain any time: `tools/render-voice.sh voxtral nl_female && tools/render-voice.sh --dialog voxtral nl_male`.

## Render log 2026-11-19 (completeness pass)

* Added to the render list: the 36 lesson titles, the Lesson 0 title and the four greetings ("Goedemorgen!" …) — they were
  spoken by the Apple fallback before — and the Dutch-only text of grammar cells that carry an English note.
* nl_male now has the whole course (it had only the lesson strings; stories and the sound lab fell back to nl_female when
  nl_male was chosen as voice A): 556 clips, 14.9 min.
* Length check: 19 nl_female and 71 nl_male clips re-rendered, 2 nl_male strings left to nl_female (see 3b).
* Cache now: voxtral-nl_female 54.6 min of speech, voxtral-nl_male 60.7 min, piper pim 75.8 min, piper nathalie 69.8 min for
  the 2654 strings the app can speak (2522 voice A, 135 voice B) — checked by `node tests/data.test.js`.
