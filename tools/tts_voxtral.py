import sys, os, time
os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
import soundfile as sf, numpy as np
from mlx_audio.tts.utils import load_model
repo = os.environ.get("VOXTRAL_MODEL", "mlx-community/Voxtral-4B-TTS-2603-mlx-4bit")
t0 = time.time(); m = load_model(repo); print("loaded", repo, round(time.time()-t0,1), "s", flush=True)
out = sys.argv[1]; lines = [l.strip() for l in open(sys.argv[2]) if l.strip()]
voice = sys.argv[3] if len(sys.argv) > 3 else "nl_female"
os.makedirs(out, exist_ok=True); tot = 0; t0 = time.time()
for i, text in enumerate(lines):
    t1 = time.time(); segs = []; sr = 24000
    for r in m.generate(text=text, voice=voice, temperature=0.6):
        segs.append(np.array(r.audio)); sr = r.sample_rate
    a = np.concatenate(segs) if segs else np.zeros(1)
    sf.write(f"{out}/{i+1:02d}.wav", a, sr); d = len(a)/sr; tot += d
    print(f"{i+1}: {time.time()-t1:.1f}s for {d:.1f}s audio @{sr}  {text[:40]}", flush=True)
print(f"total audio {tot:.1f}s in {time.time()-t0:.1f}s (RTF {(time.time()-t0)/tot:.2f})")
