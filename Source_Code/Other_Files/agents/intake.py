"""Whisper transcription (strictly Marathi, Hindi and English; prevents Urdu script)."""
import logging
import re

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from groq import Groq

router = APIRouter()
MAX_BYTES = 5 * 1024 * 1024
ALLOWED_LANGS = {"en", "hi", "mr"}
ARABIC_SCRIPT_RE = re.compile(r"[\u0600-\u06FF]")

SCRIPT_PROMPT = (
    "Transcribe in English (Latin script), Hindi (Devanagari script: हिंदी), "
    "or Marathi (Devanagari script: मराठी) only. Do not use Urdu script. "
    "उदाहरण: हमारे इलाके में पानी नहीं आ रहा है। आमच्या भागात पाणी येत नाही. "
    "Example: Water supply is stopped in my area."
)


def _call_whisper(client: Groq, filename: str, audio: bytes, language: str | None = None):
    kwargs = {
        "file": (filename, audio),
        "model": "whisper-large-v3",
        "response_format": "verbose_json",
        "temperature": 0,
        "prompt": SCRIPT_PROMPT,
    }
    if language in ALLOWED_LANGS:
        kwargs["language"] = language
    return client.audio.transcriptions.create(**kwargs)


@router.post("/transcribe")
def transcribe_audio(
    file: UploadFile = File(...),
    language: str | None = Form(default=None),
):
    audio = file.file.read(MAX_BYTES + 1)
    if not audio or len(audio) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="Audio is empty or larger than 5 MB")

    requested_lang = (language or "").strip().lower().split("-")[0]
    forced_lang = requested_lang if requested_lang in ALLOWED_LANGS else None
    filename = file.filename or "complaint.webm"

    try:
        client = Groq(timeout=60)
        result = _call_whisper(client, filename, audio, language=forced_lang)
        text = (result.text or "").strip()
        detected = (getattr(result, "language", None) or "").strip().lower()

        # Spoken Hindi/Hindustani often auto-detects as Urdu script -> retry in Devanagari.
        if detected in {"urdu", "ur"} or ARABIC_SCRIPT_RE.search(text):
            retry_lang = forced_lang if forced_lang in {"hi", "mr"} else "hi"
            result = _call_whisper(client, filename, audio, language=retry_lang)
            text = (result.text or "").strip()
            detected = "marathi" if retry_lang == "mr" else "hindi"
    except Exception as exc:
        logging.getLogger(__name__).warning("Transcription failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Transcription failed") from exc

    return {"text": text, "language": detected or forced_lang}