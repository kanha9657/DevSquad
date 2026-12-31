"""Removes common personal identifiers before text leaves the service or is stored."""
import re

PII = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[email]"),
    (re.compile(r"(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)"), "[id-number]"),
    (re.compile(r"(?<!\d)(?:\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)"), "[phone]"),
]


def redact(text: str) -> str:
    text = text or ""
    for pattern, label in PII:
        text = pattern.sub(label, text)
    return text
