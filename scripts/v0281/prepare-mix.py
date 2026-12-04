"""Level the existing rendered cues, keeping the original tone, timing and MP3s."""
from pathlib import Path
import hashlib
import json
import math
import re
import subprocess
import numpy as np

root = Path(__file__).resolve().parents[2]
music = root / "wechat-minigame/music"
profile = json.loads((music / "mix-profile.json").read_text())
output = music / "leveled-cues"
output.mkdir(exist_ok=True)
cfg = profile["normalization"]
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()


def pcm(path, rate=44100):
    data = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", str(path), "-ac", "1",
                                    "-ar", str(rate), "-f", "f32le", "-"])
    return np.frombuffer(data, dtype="<f4")


def db(amplitude):
    return 20 * math.log10(max(float(amplitude), 1e-12))


def measure(path):
    stream = pcm(path)
    frames = np.pad(stream, (0, (-len(stream)) % 882)).reshape(-1, 882)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    active = rms[rms > rms.max() * .1]
    return {"activeDb": round(db(np.percentile(active, 80)), 2), "peakDbTP": round(db(max(abs(pcm(path, 176400)))), 2),
            "samples": len(stream), "sha256": digest(path)}


def main():
    files = {}
    for source in sorted((music / "web-cues").glob("*.mp3")):
        cue = source.stem.split("-")[0]
        old = measure(source)
        target = cfg["overrides"].get(cue, cfg["typicalActiveDb"])
        ceiling = cfg["completionCeilingDbTP"] if cue == "full" else cfg["ceilingDbTP"]
        gain = min(target-old["activeDb"], ceiling-old["peakDbTP"]-.45)
        dest = output / source.name
        for _ in range(4):
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(source), "-map_metadata", "-1",
                            "-af", f"volume={gain:.3f}dB", "-c:a", "libmp3lame", "-q:a", "1", str(dest)], check=True)
            after = measure(dest)
            if after["peakDbTP"] <= ceiling:
                break
            gain -= after["peakDbTP"]-ceiling+.15
        assert after["peakDbTP"] <= ceiling and after["samples"] == old["samples"]
        files[source.stem] = {"before": old, "after": after, "gainDb": round(gain, 2)}
    (output / "manifest.json").write_text(json.dumps(files, indent=2)+"\n", encoding="utf-8")
    folder=root / "docs/v0281/release"
    folder.mkdir(parents=True,exist_ok=True)
    # Native music is the unchanged web MP3 and the API scales the stereo signal.
    proc=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",str(root/"wechat-minigame/dist/assets/audio/home.mp3"),
                         "-af","ebur128=peak=true","-f","null","-"],capture_output=True,check=True)
    summary=proc.stderr.decode(errors="replace").split("Summary:")[-1]
    peak=float(re.search(r"Peak:\s*([-\d.]+)",summary)[1])
    loudness=float(re.search(r"I:\s*([-\d.]+) LUFS",summary)[1])
    bound=profile["effectPeakBudget"]+10**(peak/20)*profile["music"]
    assert bound<1
    (folder/"audio-measurements.json").write_text(json.dumps({"method":"80th percentile of active 20ms RMS windows, gated at -20dB relative to max RMS; 4x oversampled effect peaks; stereo EBU R128 music",
        "music":{"sourceLUFS":loudness,"sourceDbTP":peak,"oldVolume":.24,"newVolume":profile["music"]},
        "upperBoundMixedDbTP":round(db(bound),2),"effects":files},indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    main()
