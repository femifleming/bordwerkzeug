#!/usr/bin/env python3
"""Listen to the voice cache with Whisper and find clips that say more (or something else) than their text.

Voxtral sometimes adds words: asked for one word it can say the word and then a sentence. The length check in
render_cache.py catches the long rambles, but a word plus a few extra words can still fit inside its limits. This
transcribes every clip of the given voice (Dutch, whisper-large-v3-turbo via mlx-audio) and compares the words.

usage: check_clips.py VOICEDIR [--strings STRINGS.txt] [--out bad.json] [--limit N]
Writes the strings whose clip fails to --out (default VOICEDIR/_asr_bad.json): {sha1: {"text", "heard", "dur"}}.
render_cache.py --recheck uses the same test (asr_ok) when it renders.
"""
import sys, os, re, json, glob, unicodedata, difflib

MODEL = "mlx-community/whisper-large-v3-turbo"

def norm_words(s):
    s = unicodedata.normalize("NFKC", s.lower())
    s = re.sub(r"\{[^}]*\}", " ", s)
    s = s.replace("’", "'")
    s = re.sub(r"[^\w' ]+", " ", s)
    return [NUM.get(w, w) for w in s.split() if w]

# Whisper writes numbers as digits: "1, 2, 3, 4" for "een, twee, drie, vier"
NUM = {str(i): w for i, w in enumerate("nul een twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien "
                                       "vijftien zestien zeventien achttien negentien twintig".split())}
NUM.update({"één": "een"})

def asr_ok(text, heard, dur=None):
    """False when the clip clearly says more than its text: extra words (a word that turned into a sentence), or a
    symbol read out ('slash'). Whisper often mishears a word said on its own, so a wrong-but-short hearing passes, and
    so does a hearing nobody could say in the clip's time (Whisper invents phrases on very short audio)."""
    want, got = norm_words(text), norm_words(heard)
    if not want or not got: return True
    for sym in ("slash", "schuine", "streep"):
        if sym in got and sym not in want: return False
    if dur and len(got) / max(dur, 0.05) > 5.5: return True        # faster than anyone speaks: Whisper made it up
    if difflib.SequenceMatcher(None, "".join(want), "".join(got)).ratio() >= 0.8: return True   # 'waar mee' for 'waarmee'
    extra = len(got) - len(want)
    if len(want) <= 3: return extra < 2
    if extra > 2 + len(want) // 4: return False
    return difflib.SequenceMatcher(None, " ".join(want), " ".join(got)).ratio() >= 0.45

_model = None
def transcribe(path):
    global _model
    if _model is None:
        os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
        from mlx_audio.stt.utils import load_model
        _model = load_model(MODEL)
    r = _model.generate(path, language="nl")
    return (getattr(r, "text", None) or str(r)).strip()

def main():
    a = sys.argv[1:]; opt = {}
    for k in ("--strings", "--out", "--limit"):
        if k in a: i = a.index(k); opt[k] = a[i + 1]; del a[i:i + 2]
    vdir = a[0]
    import hashlib
    key = lambda s: hashlib.sha1(re.sub(r"\s+", " ", s).strip().lower().encode("utf-8")).hexdigest()
    if "--strings" in opt:
        texts = [l.strip() for l in open(opt["--strings"], encoding="utf-8") if l.strip()]
        jobs = [(key(t), t) for t in dict.fromkeys(texts)]
    else:
        jobs = []
        for f in glob.glob(os.path.join(vdir, "*.json")):
            if os.path.basename(f).startswith("_"): continue
            jobs.append((os.path.basename(f)[:-5], json.load(open(f, encoding="utf-8"))["text"]))
    jobs = [(k, t) for k, t in jobs if os.path.exists(os.path.join(vdir, k + ".m4a"))]
    if "--limit" in opt: jobs = jobs[: int(opt["--limit"])]
    out = opt.get("--out", os.path.join(vdir, "_asr_bad.json"))
    bad = {}
    for n, (k, t) in enumerate(jobs, 1):
        heard = transcribe(os.path.join(vdir, k + ".m4a"))
        d = json.load(open(os.path.join(vdir, k + ".json"), encoding="utf-8")).get("dur")
        if not asr_ok(t, heard, d):
            bad[k] = {"text": t, "heard": heard, "dur": d}
            print(f"  BAD {t!r} -> {heard!r} ({d}s)", flush=True)
        if n % 200 == 0: print(f"  {n}/{len(jobs)} checked, {len(bad)} bad", flush=True)
    with open(out, "w", encoding="utf-8") as f: json.dump(bad, f, ensure_ascii=False, indent=1)
    print(f"{vdir}: {len(jobs)} clips checked, {len(bad)} say something else -> {out}")

if __name__ == "__main__":
    main()
