#!/usr/bin/env python3
"""Pre-render Dutch strings into Tongval's voice cache with one of several local neural engines.

usage: render_cache.py --engine piper|voxtral|chatterbox|xtts --voice NAME STRINGS.txt OUTDIR [--model PATH]
For every line: OUTDIR/<sha1(normalised text)>.m4a (AAC mono) + <sha1>.json {"text","dur","words":[[charOffset,charLen,startSec],..]}
key = sha1(text trimmed, whitespace collapsed, lower-cased) — identical to mac/main.swift.
Piper gives real phoneme-aligned word times; the other engines get proportional-by-length times.
"""
import sys, os, re, wave, json, hashlib, subprocess, tempfile, time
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
    def synth(text):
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
    def synth(text):
        segs = []; sr = 24000
        for r in m.generate(text=text, voice=voice or "nl_female", temperature=0.6):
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
    def synth(text):
        w = m.generate(text, language_id="nl", **kw)
        return w.squeeze().cpu().numpy().astype(np.float32), m.sr, None
    return synth

def eng_xtts(voice, model):
    os.environ["COQUI_TOS_AGREED"] = "1"; os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
    os.environ["TTS_HOME"] = os.path.expanduser("~/tongval/tools/hf")
    import torch
    from TTS.api import TTS
    tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to("mps" if torch.backends.mps.is_available() else "cpu")
    def synth(text):
        a = tts.tts(text=text, language="nl", speaker=voice or "Ana Florence")
        return np.asarray(a, dtype=np.float32), 24000, None
    return synth

ENGINES = {"piper": eng_piper, "voxtral": eng_voxtral, "chatterbox": eng_chatterbox, "xtts": eng_xtts}

def main():
    a = sys.argv[1:]; opt = {}
    for k in ("--engine", "--voice", "--model"):
        if k in a: i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
    strings, outdir = a
    engine = opt.get("--engine", "piper"); voice = opt.get("--voice", "")
    os.makedirs(outdir, exist_ok=True)
    synth = ENGINES[engine](voice, opt.get("--model"))
    lines = [l.strip() for l in open(strings, encoding="utf-8") if l.strip()]
    todo = [t for t in lines if not os.path.exists(os.path.join(outdir, key(t) + ".m4a"))]
    seen = set(); todo = [t for t in todo if not (key(t) in seen or seen.add(key(t)))]
    print(f"{engine}/{voice}: {len(lines)} strings, {len(todo)} to render, {len(lines) - len(todo)} already cached", flush=True)
    tmp = tempfile.mkdtemp(); t0 = time.time(); audio = 0.0
    import soundfile as sf
    for n, text in enumerate(todo, 1):
        k = key(text); wavp = os.path.join(tmp, k + ".wav")
        a, sr, words = synth(text)
        pk = float(np.abs(a).max()) if len(a) else 0.0
        if pk > 0.01: a = a * (0.89 / pk)          # peak-normalise so every engine matches the Apple fallback's level
        a = np.clip(a, -1, 1); sf.write(wavp, a, sr, subtype="PCM_16")
        dur = len(a) / sr; audio += dur
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wavp, os.path.join(outdir, k + ".m4a")], check=True, stdout=subprocess.DEVNULL)
        os.remove(wavp)
        with open(os.path.join(outdir, k + ".json"), "w", encoding="utf-8") as f:
            json.dump({"text": text, "dur": round(dur, 3), "words": words or proportional(text, dur)}, f, ensure_ascii=False)
        if n % 25 == 0 or n == len(todo):
            el = time.time() - t0; eta = el / n * (len(todo) - n)
            print(f"  {n}/{len(todo)}  {el/60:.1f} min elapsed, ~{eta/60:.0f} min left  ({audio:.0f}s audio, RTF {el/max(audio,0.01):.2f})", flush=True)
    os.rmdir(tmp)
    print(f"done: {len(todo)} rendered in {(time.time() - t0)/60:.1f} min -> {outdir}")

if __name__ == "__main__":
    main()
