"""Compare fixture fingerprints across Git checkouts with different line endings."""
import hashlib


def matches_sha256(data: bytes, expected: str, *, text: bool = False) -> bool:
    if hashlib.sha256(data).hexdigest() == expected:
        return True
    if not text:
        return False
    lf = data.replace(b"\r\n", b"\n")
    return any(
        hashlib.sha256(candidate).hexdigest() == expected
        for candidate in (lf, lf.replace(b"\n", b"\r\n"))
    )
