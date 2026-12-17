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
END_QUIET = 6
MAX_BLOCKS = 150


def detected_language(result, text):
    # A bare "zh" is ambiguous. Only mark text as simplified when Windows
    # confirms that converting to simplified would leave it unchanged.
    tag = getattr(result, "lang", "")
    if tag != "<|zh|>":
        return {"<|en|>": "en", "<|ja|>": "ja", "<|ko|>": "ko"}.get(tag)
    if text and sys.platform == "win32":
        try:
            import ctypes
            output = ctypes.create_unicode_buffer(len(text) * 2 + 1)
            simplified = 0x02000000  # LCMAP_SIMPLIFIED_CHINESE
            length = ctypes.windll.kernel32.LCMapStringEx(
                "zh-CN", simplified, text, -1, output, len(output), None, None, 0)
            if length and text == output.value:
                return "zh-CN"
        except (AttributeError, OSError, ValueError):
            pass
    return None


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

    def decode(audio, final, previous=""):
        stream = recognizer.create_stream()
        stream.accept_waveform(RATE, audio)
        recognizer.decode_stream(stream)
        result = stream.result
        text = re.sub(r"<\|[^|]*\|>", "", result.text).strip()
        speaker = None
        if text and final and voices:
            try:
                speaker = voices.classify(audio)
            except Exception:
                pass
        # A final event also clears an empty or retracted partial.
        if final or text != previous:
            send("phrase", text=text, final=final, speaker=speaker, duration=len(audio) // 16,
                 language=detected_language(result, text))
        return text

    send("ready", speakers=voices is not None)
    lead = collections.deque(maxlen=4)
    frames = []
    quiet = voiced = 0
    last_preview = 0
    preview_after = 0
    previous = ""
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
            last_preview = len(frames)
            preview_after = 0
            previous = ""
        frames.append(block)
        quiet = 0 if speech else quiet + 1
        voiced += int(speech)
        if quiet >= END_QUIET or len(frames) >= MAX_BLOCKS:
            if voiced >= 3:
                decode(np.concatenate(frames), True)
            frames = []
            quiet = voiced = 0
        elif (quiet <= 1 and voiced >= 10 and len(frames) - last_preview >= (16 if previous else 12)
              and len(frames) < MAX_BLOCKS - 5 and time.monotonic() >= preview_after):
            # Use audio time for the first preview. Don't replay a burst of
            # stale previews when the pipe backed up during model loading.
            start = time.monotonic()
            previous = decode(np.concatenate(frames), False, previous)
            elapsed = time.monotonic() - start
            last_preview = len(frames)
            preview_after = start + max(0.45, 3 * elapsed)


if __name__ == "__main__":
    main()
