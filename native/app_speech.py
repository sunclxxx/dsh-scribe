"""Transcribe only the selected process's PCM pipe. No audio files or network access."""
import collections
import re
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx

sys.path.insert(0, str(Path(__file__).resolve().parent))
from speakers import Voices, send

RATE = 16000
BLOCK = 800  # 50 ms


def main():
    model = Path(sys.prefix).parent / "speech-v1"
    recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=str(model / "model.int8.onnx"), tokens=str(model / "tokens.txt"),
        num_threads=2, use_itn=True, language="auto", debug=False)
    voices = None
    if "--speakers" in sys.argv:
        try:
            voices = Voices()
        except Exception:
            pass

    def decode(audio, final):
        stream = recognizer.create_stream()
        stream.accept_waveform(RATE, audio)
        recognizer.decode_stream(stream)
        text = re.sub(r"<\|[^|]*\|>", "", stream.result.text).strip()
        speaker = None
        if text and final and voices:
            try:
                speaker = voices.classify(audio)
            except Exception:
                pass
        send("phrase", text=text, final=final, speaker=speaker, duration=len(audio) // 16)

    send("ready", speakers=voices is not None)
    lead = collections.deque(maxlen=4)
    frames = []
    quiet = voiced = 0
    last = 0
    while True:
        data = sys.stdin.buffer.read(BLOCK * 2)
        if not data:
            if voiced >= 3:
                decode(np.concatenate(frames), True)
            break
        block = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768
        speech = np.mean(block * block) > 0.000003
        if not frames:
            if not speech:
                lead.append(block)
                continue
            frames.extend(lead)
            lead.clear()
            last = time.monotonic()
        frames.append(block)
        quiet = 0 if speech else quiet + 1
        voiced += int(speech)
        if quiet >= 8 or len(frames) >= 150:
            if voiced >= 3:
                decode(np.concatenate(frames), True)
            frames = []
            quiet = voiced = 0
        elif voiced >= 10 and time.monotonic() - last >= 0.85:
            decode(np.concatenate(frames), False)
            last = time.monotonic()


if __name__ == "__main__":
    main()
