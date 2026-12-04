import base64
import hashlib
import hmac
import json
import time
from typing import Any

import httpx
import jwt
from fastapi import HTTPException, status

from app.core.config import settings

# RFC 8017 Section 9.2 EMSA-PKCS1-v1_5 DigestInfo prefix for SHA-256
_SHA256_DER_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")

_JWKS_CACHE: dict[str, dict[str, Any]] = {}
_JWKS_FETCHED_AT: float = 0.0
_JWKS_TTL_SECONDS: float = 3600.0


def _b64url_decode(segment: str) -> bytes:
    padded = segment + "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def derive_clerk_issuer(publishable_key: str) -> str:
    """Decode Clerk's publishable key (`pk_test_<b64>` / `pk_live_<b64>`) into its issuer URL."""
    if settings.CLERK_ISSUER.strip():
        return settings.CLERK_ISSUER.strip().rstrip("/")
    for prefix in ("pk_test_", "pk_live_"):
        if publishable_key.startswith(prefix):
            raw = publishable_key[len(prefix) :]
            try:
                host = _b64url_decode(raw).decode("utf-8").rstrip("$").strip()
                if host:
                    return f"https://{host}"
            except Exception:
                break
    return ""


def get_clerk_jwks_url() -> str:
    if settings.CLERK_JWKS_URL.strip():
        return settings.CLERK_JWKS_URL.strip()
    issuer = derive_clerk_issuer(settings.effective_clerk_publishable_key)
    return f"{issuer}/.well-known/jwks.json" if issuer else ""


def _verify_rs256_jwk_signature(signing_input: bytes, signature: bytes, jwk_dict: dict[str, Any]) -> bool:
    """
    Verify RSASSA-PKCS1-v1_5 SHA-256 signature against an RSA JWK (`n`, `e`).
    Uses PyJWT cryptography backend when installed, with an RFC 8017 stdlib fallback
    so running dev containers without `cryptography` verify RS256 tokens seamlessly.
    """
    if getattr(jwt.algorithms, "has_crypto", False):
        try:
            pub_key = jwt.algorithms.RSAAlgorithm.from_jwk(json.dumps(jwk_dict))
            alg = jwt.algorithms.RSAAlgorithm(jwt.algorithms.RSAAlgorithm.SHA256)
            return bool(alg.verify(signing_input, pub_key, signature))
        except Exception:
            pass

    if jwk_dict.get("kty") != "RSA" or "n" not in jwk_dict or "e" not in jwk_dict:
        return False

    n_bytes = _b64url_decode(jwk_dict["n"])
    e_bytes = _b64url_decode(jwk_dict["e"])
    k = len(n_bytes)
    if k < 256 or len(signature) != k:
        return False

    n_int = int.from_bytes(n_bytes, "big")
    e_int = int.from_bytes(e_bytes, "big")
    s_int = int.from_bytes(signature, "big")
    if s_int <= 0 or s_int >= n_int:
        return False

    m_int = pow(s_int, e_int, n_int)
    em = m_int.to_bytes(k, "big")

    digest = hashlib.sha256(signing_input).digest()
    t_bytes = _SHA256_DER_PREFIX + digest
    ps_len = k - len(t_bytes) - 3
    if ps_len < 8:
        return False
    expected_em = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + t_bytes
    return hmac.compare_digest(em, expected_em)


async def _fetch_jwk_for_kid(kid: str, jwks_url: str, force_refresh: bool = False) -> dict[str, Any] | None:
    global _JWKS_FETCHED_AT
    now = time.monotonic()
    if not force_refresh and kid in _JWKS_CACHE and (now - _JWKS_FETCHED_AT) < _JWKS_TTL_SECONDS:
        return _JWKS_CACHE[kid]

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(jwks_url)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to fetch Clerk JWKS verification keys",
        ) from exc

    for key_entry in data.get("keys", []):
        entry_kid = key_entry.get("kid")
        if entry_kid:
            _JWKS_CACHE[entry_kid] = key_entry
    _JWKS_FETCHED_AT = now
    return _JWKS_CACHE.get(kid)


def register_jwk_for_testing(kid: str, jwk_dict: dict[str, Any]) -> None:
    """Allow offline pytest suites to register an ephemeral RSA JWK."""
    global _JWKS_FETCHED_AT
    _JWKS_CACHE[kid] = jwk_dict
    _JWKS_FETCHED_AT = time.monotonic()


def is_rs256_token(token: str) -> bool:
    parts = token.split(".")
    if len(parts) != 3:
        return False
    try:
        header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
        return header.get("alg") == "RS256"
    except Exception:
        return False


async def verify_clerk_session_token(token: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed Clerk session token",
        )

    try:
        header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        signature = _b64url_decode(parts[2])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Clerk token encoding",
        ) from exc

    kid = header.get("kid")
    if header.get("alg") != "RS256" or not kid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported Clerk token header",
        )

    jwks_url = get_clerk_jwks_url()
    if not jwks_url and kid not in _JWKS_CACHE:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Clerk JWKS URL is not configured",
        )

    jwk_dict = _JWKS_CACHE.get(kid)
    if not jwk_dict:
        jwk_dict = await _fetch_jwk_for_kid(kid, jwks_url, force_refresh=False)
    if not jwk_dict and jwks_url:
        jwk_dict = await _fetch_jwk_for_kid(kid, jwks_url, force_refresh=True)
    if not jwk_dict:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unknown Clerk signing key",
        )

    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    if not _verify_rs256_jwk_signature(signing_input, signature, jwk_dict):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Clerk token signature",
        )

    now_ts = int(time.time())
    leeway = 30
    exp = payload.get("exp")
    if exp is not None and int(exp) + leeway < now_ts:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clerk session token has expired",
        )

    nbf = payload.get("nbf")
    if nbf is not None and int(nbf) - leeway > now_ts:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clerk session token is not active yet",
        )

    expected_issuer = derive_clerk_issuer(settings.effective_clerk_publishable_key)
    tok_iss = (payload.get("iss") or "").rstrip("/")
    if expected_issuer and tok_iss and tok_iss != expected_issuer:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clerk token issuer mismatch",
        )

    allowed_parties = settings.clerk_authorized_party_list
    tok_azp = (payload.get("azp") or "").rstrip("/")
    if allowed_parties and tok_azp and tok_azp not in allowed_parties:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clerk token origin (azp) is not in authorizedParties",
        )

    if not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clerk token missing subject",
        )

    return payload
