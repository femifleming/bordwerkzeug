#!/usr/bin/env python3
"""Pre-render Dutch strings into Tongval's voice cache with one of several local neural engines.

usage: render_cache.py --engine piper|voxtral|chatterbox|xtts --voice NAME STRINGS.txt OUTDIR [--model PATH] [--verify]
For every line: OUTDIR/<sha1(normalised text)>.m4a (AAC mono) + <sha1>.json {"text","dur","words":[[charOffset,charLen,startSec],..]}
key = sha1(text trimmed, whitespace collapsed, lower-cased) — identical to mac/main.swift.
Piper gives real phoneme-aligned word times; the other engines get proportional-by-length times.

Length check (every engine except Piper). The speech-LLM engines sometimes ramble on very short input: "het" can
come out as ten seconds of invented speech. So every take is measured against the Piper clip of the same string
(Piper is deterministic and never rambles; without one, against the text length). A take that is too long or too
short is thrown away and the string is tried again (up to 8 takes, different temperatures, with and without a full
stop). If no take is acceptable the string is NOT written: it is listed in OUTDIR/_skipped.json and Tongval speaks
it with the next voice in its chain instead of playing a bad clip.
--verify re-measures the clips that are already in OUTDIR and re-renders the ones that fail the check.

Listening check (Voxtral, Chatterbox, XTTS): a take of the right length can still say more than its text (a word that
turns into a short sentence). Each take that passes the length check is transcribed with Whisper (tools/check_clips.py)
and thrown away if it clearly has extra words or reads a symbol out. --asr-redo BAD.json re-renders the strings that
check_clips.py found in clips that are already cached. --no-asr skips the listening check.
"""
import sys, os, re, wave, json, hashlib, subprocess, tempfile, time, glob, shutil
import numpy as np

def key(s):
    return hashlib.sha1(re.sub(r"\s+", " ", s).strip().lower().encode("utf-8")).hexdigest()

def spans(text):
    return [(m.start(), len(m.group())) for m in re.finditer(r"\S+", text)]

def proportional(text, dur):
    sp = spans(text); total = sum(l for _, l in sp) or 1; t = 0.0; out = []
    for o, l in sp: out.append([o, l, round(t, 3)]); t += dur * l / total
    return out

# ---- engines: each returns synth(text) -> (float32 mono array, sample_rate, words-or-None)
def eng_piper(voice, model):
    from piper import PiperVoice
    from piper.config import SynthesisConfig
    model = model or os.path.join(os.path.dirname(__file__), "piper-voices", voice + ".onnx")
    v = PiperVoice.load(model, include_alignments=True)
    cfg = SynthesisConfig(length_scale=1.0, noise_scale=0.5, noise_w_scale=0.6)
    def synth(text, attempt=0, max_s=None):
        buf = tempfile.NamedTemporaryFile(suffix=".wav", delete=False); buf.close()
        with wave.open(buf.name, "wb") as w: al = v.synthesize_wav(text, w, cfg, include_alignments=True)
        with wave.open(buf.name, "rb") as r: sr = r.getframerate(); a = np.frombuffer(r.readframes(r.getnframes()), dtype=np.int16).astype(np.float32) / 32768
        os.remove(buf.name)
        words = None
        if al:
            t = 0.0; cur = None; st = []
            for p in al:
                ph = getattr(p, "phoneme", None); ns = int(getattr(p, "num_samples", 0) or 0)
                if ph is not None and (ph.strip() == "" or ph in ("^", "$")): cur = None
                elif cur is None: cur = t; st.append(t)
                t += ns / sr
            sp = spans(text)
            if len(st) == len(sp): words = [[o, l, round(s, 3)] for (o, l), s in zip(sp, st)]
        return a, sr, words
    return synth

def eng_voxtral(voice, model):
    os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
    from mlx_audio.tts.utils import load_model
    m = load_model(model or "mlx-community/Voxtral-4B-TTS-2603-mlx-4bit")
    temps = [0.6, 0.6, 0.4, 0.8, 0.3, 0.6, 0.5, 0.7]
    def synth(text, attempt=0, max_s=None):
        segs = []; sr = 24000
        # 12.5 audio tokens per second; without a cap a rambling take runs to 4096 tokens (5½ minutes) and can exhaust memory
        cap = int((max_s or 60.0) * 12.5) + 1
        for r in m.generate(text=text, voice=voice or "nl_female", temperature=temps[attempt % len(temps)], max_tokens=cap):
            segs.append(np.array(r.audio, dtype=np.float32)); sr = r.sample_rate
        return (np.concatenate(segs) if segs else np.zeros(1, np.float32)), sr, None
    return synth

def eng_chatterbox(voice, model):
    os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
    import torch
    import perth
    if getattr(perth, "PerthImplicitWatermarker", None) is None: perth.PerthImplicitWatermarker = perth.DummyWatermarker  # packaging bug workaround
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    m = ChatterboxMultilingualTTS.from_pretrained(device="mps" if torch.backends.mps.is_available() else "cpu")
    kw = {"audio_prompt_path": voice} if voice and os.path.exists(voice) else {}
    def synth(text, attempt=0, max_s=None):
        w = m.generate(text, language_id="nl", **kw)
        return w.squeeze().cpu().numpy().astype(np.float32), m.sr, None
    return synth

def eng_xtts(voice, model):
    os.environ["COQUI_TOS_AGREED"] = "1"; os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
    os.environ["TTS_HOME"] = os.path.expanduser("~/tongval/tools/hf")
    import torch
    from TTS.api import TTS
    tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to("mps" if torch.backends.mps.is_available() else "cpu")
    def synth(text, attempt=0, max_s=None):
        a = tts.tts(text=text, language="nl", speaker=voice or "Ana Florence")
        return np.asarray(a, dtype=np.float32), 24000, None
    return synth

ENGINES = {"piper": eng_piper, "voxtral": eng_voxtral, "chatterbox": eng_chatterbox, "xtts": eng_xtts}

TAKES = 8

def main():
    a = sys.argv[1:]; opt = {}
    verify = "--verify" in a
    if verify: a.remove("--verify")
    use_asr = "--no-asr" not in a
    if not use_asr: a.remove("--no-asr")
    for k in ("--engine", "--voice", "--model", "--asr-redo"):
        if k in a: i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
    strings, outdir = a
    engine = opt.get("--engine", "piper"); voice = opt.get("--voice", "")
    os.makedirs(outdir, exist_ok=True)
    lines = [l.strip() for l in open(strings, encoding="utf-8") if l.strip()]
    seen = set(); lines = [t for t in lines if not (key(t) in seen or seen.add(key(t)))]

    # reference lengths: the Piper clips of the same strings, next to OUTDIR
    # (the Netherlands voice first: it is the one tests/data.test.js measures against too)
    refdirs = [] if engine == "piper" else sorted((d for d in glob.glob(os.path.join(os.path.dirname(os.path.abspath(outdir)), "piper-*")) if os.path.isdir(d)), key=lambda d: ("nl_NL" not in d, d))
    def ref(k):
        for d in refdirs:
            try:
                with open(os.path.join(d, k + ".json"), encoding="utf-8") as f: return float(json.load(f)["dur"])
            except Exception: pass
        return None
    def limits(text, r):   # (shortest, longest, longest we accept when nothing better turns up)
        if r: return max(0.16, 0.3 * r), r * 1.6 + 0.25, r * 2.2 + 0.4
        n = len(text); return 0.16, 1.0 + 0.12 * n, 1.4 + 0.16 * n
    def clipdur(k):
        try:
            with open(os.path.join(outdir, k + ".json"), encoding="utf-8") as f: return float(json.load(f)["dur"])
        except Exception: return None
    skipf = os.path.join(outdir, "_skipped.json")
    try:
        with open(skipf, encoding="utf-8") as f: skipped = json.load(f)
    except Exception: skipped = {}
    redo = set()
    if opt.get("--asr-redo"):
        with open(opt["--asr-redo"], encoding="utf-8") as f: redo = set(json.load(f))
    def fine(text):
        k = key(text)
        if k in redo: return False
        if k in skipped and not verify: return True          # known to fail here; --verify tries it again
        if not os.path.exists(os.path.join(outdir, k + ".m4a")): return False
        if engine == "piper" or not verify: return True
        d = clipdur(k); lo, _, loose = limits(text, ref(k))
        return d is not None and lo <= d <= loose

    def save_skipped():
        if skipped:
            with open(skipf, "w", encoding="utf-8") as f: json.dump(skipped, f, ensure_ascii=False, indent=1)
        elif os.path.exists(skipf): os.remove(skipf)
    todo = [t for t in lines if not fine(t)]
    print(f"{engine}/{voice}: {len(lines)} strings, {len(todo)} to render{' (missing or failing the length check)' if verify else ''}, {len(lines) - len(todo)} already cached", flush=True)
    if not todo: print("done: nothing to render"); return
    synth = ENGINES[engine](voice, opt.get("--model"))
    listen = None
    if engine != "piper" and use_asr:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import check_clips
        def listen(a, sr, text):
            import soundfile as sf2
            p = os.path.join(tempfile.gettempdir(), "tongval-asr-%d.wav" % os.getpid())
            sf2.write(p, a, sr, subtype="PCM_16")
            try:
                heard = check_clips.transcribe(p)
            finally:
                os.remove(p)
            return check_clips.asr_ok(text, heard, len(a) / sr), heard
    tmp = tempfile.mkdtemp(); t0 = time.time(); audio = 0.0; retried = 0; gave_up = []
    import soundfile as sf
    for n, text in enumerate(todo, 1):
        k = key(text); wavp = os.path.join(tmp, k + ".wav")
        lo, hi, loose = limits(text, ref(k))
        variants = [text] if engine == "piper" or re.search(r"[.!?…]$", text) else [text, text + "."]
        best = None; accepted = False
        for attempt in range(1 if engine == "piper" else TAKES):
            try:
                # a take is cut off one second past the longest length we would accept, so a rambling one always fails the check
                a, sr, words = synth(variants[(attempt // 2) % len(variants)] if attempt else text, attempt, None if engine == "piper" else loose + 1.0)
            except RuntimeError as e:
                if engine == "piper": raise
                print(f"  take {attempt + 1} of {text!r} failed: {str(e)[:120]}", flush=True); retried += 1; continue
            d = len(a) / sr
            if best is None or (d >= lo and (best[3] < lo or d < best[3])): best = (a, sr, words if attempt == 0 else None, d)
            if engine == "piper": break
            if lo <= d <= hi:
                if listen is None: break
                ok, heard = listen(a, sr, text)
                if ok: best = (a, sr, words if attempt == 0 else None, d); accepted = True; break
                print(f"  take {attempt + 1} of {text!r} says {heard!r}: again", flush=True)
                if best is not None and best[0] is a: best = None   # never keep a take that says something else
            retried += 1
        if best is None: best = (np.zeros(1, np.float32), 24000, None, 0.0)
        a, sr, words, dur = best
        if listen is not None and not accepted and lo <= dur <= loose and not listen(a, sr, text)[0]:
            dur = -1.0   # the closest take says something else too: leave the string to the next voice
        if engine != "piper" and not (lo <= dur <= loose):
            # nothing usable: leave this string to the next voice rather than cache a bad take
            gave_up.append(text); skipped[k] = text
            for ext in (".m4a", ".json"):
                try: os.remove(os.path.join(outdir, k + ext))
                except FileNotFoundError: pass
            save_skipped()
            print(f"  skipped {text!r}: best of {TAKES} takes is {dur:.2f}s, allowed {lo:.2f}–{loose:.2f}s", flush=True)
            continue
        if skipped.pop(k, None) is not None: save_skipped()
        pk = float(np.abs(a).max()) if len(a) else 0.0
        if pk > 0.01: a = a * (0.89 / pk)          # peak-normalise so every engine matches the Apple fallback's level
        a = np.clip(a, -1, 1); sf.write(wavp, a, sr, subtype="PCM_16")
        audio += dur
        m4a = os.path.join(outdir, k + ".m4a")
        enc = (["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wavp, m4a] if shutil.which("afconvert")   # macOS
               else ["ffmpeg", "-loglevel", "error", "-y", "-i", wavp, "-c:a", "aac", "-b:a", "64k", "-f", "mp4", m4a])   # Linux / Windows
        subprocess.run(enc, check=True, stdout=subprocess.DEVNULL)
        os.remove(wavp)
        with open(os.path.join(outdir, k + ".json"), "w", encoding="utf-8") as f:
            json.dump({"text": text, "dur": round(dur, 3), "words": words or proportional(text, dur)}, f, ensure_ascii=False)
        if n % 25 == 0 or n == len(todo):
            el = time.time() - t0; eta = el / n * (len(todo) - n)
            print(f"  {n}/{len(todo)}  {el/60:.1f} min elapsed, ~{eta/60:.0f} min left  ({audio:.0f}s audio, RTF {el/max(audio,0.01):.2f}, {retried} extra takes)", flush=True)
    os.rmdir(tmp)
    save_skipped()
    print(f"done: {len(todo) - len(gave_up)} rendered in {(time.time() - t0)/60:.1f} min -> {outdir}" + (f"; {len(gave_up)} left to the next voice (see _skipped.json): {gave_up}" if gave_up else ""))

if __name__ == "__main__":
    main()
