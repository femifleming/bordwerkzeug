import sys, os, time
os.environ["COQUI_TOS_AGREED"] = "1"; os.environ.setdefault("HF_HOME", os.path.expanduser("~/tongval/tools/hf"))
os.environ["TTS_HOME"] = os.path.expanduser("~/tongval/tools/hf")
import torch
from TTS.api import TTS
dev = "mps" if torch.backends.mps.is_available() else "cpu"
t0 = time.time(); tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to(dev); print("loaded", round(time.time()-t0,1), "s", flush=True)
spk = tts.synthesizer.tts_model.speaker_manager.speakers
print("speakers:", list(spk.keys())[:12], flush=True)
out = sys.argv[1]; lines = [l.strip() for l in open(sys.argv[2]) if l.strip()]
speaker = sys.argv[3] if len(sys.argv) > 3 else "Ana Florence"
tot = 0; t0 = time.time()
for i, text in enumerate(lines):
    t1 = time.time(); tts.tts_to_file(text=text, language="nl", speaker=speaker, file_path=f"{out}/{i+1:02d}.wav")
    import soundfile as sf; d = sf.info(f"{out}/{i+1:02d}.wav").duration; tot += d
    print(f"{i+1}: {time.time()-t1:.1f}s for {d:.1f}s audio  {text[:40]}", flush=True)
print(f"total audio {tot:.1f}s in {time.time()-t0:.1f}s (RTF {(time.time()-t0)/tot:.2f})")
