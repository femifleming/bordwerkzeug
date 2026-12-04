import sys, os, time, torch, torchaudio
os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
import perth
if getattr(perth, "PerthImplicitWatermarker", None) is None: perth.PerthImplicitWatermarker = perth.DummyWatermarker  # packaging bug workaround (no watermark needed)
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
dev = "mps" if torch.backends.mps.is_available() else "cpu"
t0 = time.time(); m = ChatterboxMultilingualTTS.from_pretrained(device=dev); print("loaded in", round(time.time()-t0,1), "s, sr", m.sr, flush=True)
out = sys.argv[1]; lines = [l.strip() for l in open(sys.argv[2]) if l.strip()]
kw = {}
if len(sys.argv) > 3: kw["audio_prompt_path"] = sys.argv[3]
tot = 0; t0 = time.time()
for i, text in enumerate(lines):
    t1 = time.time(); wav = m.generate(text, language_id="nl", **kw); dt = time.time()-t1
    torchaudio.save(f"{out}/{i+1:02d}.wav", wav, m.sr); tot += wav.shape[-1]/m.sr
    print(f"{i+1}: {dt:.1f}s for {wav.shape[-1]/m.sr:.1f}s audio  {text[:40]}", flush=True)
print(f"total audio {tot:.1f}s in {time.time()-t0:.1f}s (RTF {(time.time()-t0)/tot:.2f})")
