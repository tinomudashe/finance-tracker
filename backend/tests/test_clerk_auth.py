import base64
import hashlib
import json
import time

import pytest
from httpx import AsyncClient

from app.core.clerk_auth import (
    _SHA256_DER_PREFIX,
    derive_clerk_issuer,
    is_rs256_token,
    register_jwk_for_testing,
)

# Precomputed deterministic 2048-bit RSA prime pair for fast offline RS256 JWK testing
# Two safe test primes (1024-bit each -> 2048-bit modulus n >= 256 bytes)
_P = int(
    "F7E75FDC469067FFDC4E847C51F452DF149198F36EA6F6AC7208926074225BA3"
    "D7759DC8EE31F91A9A283EA8ADEE64DF53FB20BC88A2963515E99B4C2EE3AA2F"
    "CD64B624CA58325D36F8AF5F0FD6A1A3651C6F238F2C38E25F329D1FA502A85D"
    "3AC7F27B9B1F6BD70F44A0C7644B4126B31BC4E1C519B43CA0155A5D36A804AB",
    16,
)
_Q = int(
    "E85E475890A7D1E7C51F3A0D9249C9E5A31E96C1DF0B2287A6A8C5F3B7D19A21"
    "C5E22D8A6B708E19E3B5D7F1A2C4E6081A2B3C4D5E6F708192A3B4C5D6E7F809"
    "112233445566778899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF01"
    "23456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF5B",
    16,
)


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _find_prime_from(seed: int) -> int:
    cand = seed | 1
    while True:
        # Fermat / Miller-Rabin quick check for test key generation
        if pow(2, cand - 1, cand) == 1 and pow(3, cand - 1, cand) == 1 and pow(5, cand - 1, cand) == 1:
            return cand
        cand += 2


def _build_test_rsa_keypair():
    p = _find_prime_from(_P)
    q = _find_prime_from(_Q)
    n = p * q
    e = 65537
    phi = (p - 1) * (q - 1)
    d = pow(e, -1, phi)
    k = (n.bit_length() + 7) // 8
    jwk = {
        "kty": "RSA",
        "kid": "test_clerk_kid_1",
        "alg": "RS256",
        "use": "sig",
        "n": _b64url(n.to_bytes(k, "big")),
        "e": _b64url(e.to_bytes(3, "big")),
    }
    return n, d, k, jwk


def _sign_rs256_jwt(header: dict, payload: dict, n: int, d: int, k: int) -> str:
    h_seg = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_seg = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_seg}.{p_seg}".encode("ascii")
    digest = hashlib.sha256(signing_input).digest()
    t_bytes = _SHA256_DER_PREFIX + digest
    em = b"\x00\x01" + (b"\xff" * (k - len(t_bytes) - 3)) + b"\x00" + t_bytes
    sig_int = pow(int.from_bytes(em, "big"), d, n)
    sig_seg = _b64url(sig_int.to_bytes(k, "big"))
    return f"{h_seg}.{p_seg}.{sig_seg}"


def test_derive_clerk_issuer_decodes_publishable_key():
    pk = "pk_test_dGVuZGVyLXdhcnRob2ctNzYzNi5jbGVyay5hY2NvdW50cy5kZXYk"
    assert derive_clerk_issuer(pk) == "https://tender-warthog-7636.clerk.accounts.dev"


@pytest.mark.asyncio
async def test_clerk_rs256_jwt_provisions_user_and_starter_categories(client: AsyncClient):
    n, d, k, jwk = _build_test_rsa_keypair()
    register_jwk_for_testing("test_clerk_kid_1", jwk)

    now = int(time.time())
    token = _sign_rs256_jwt(
        {"alg": "RS256", "typ": "JWT", "kid": "test_clerk_kid_1"},
        {
            "iss": "https://tender-warthog-7636.clerk.accounts.dev",
            "sub": "user_2clerkTestVaultUser99",
            "sid": "sess_2clerkSession99",
            "iat": now - 5,
            "exp": now + 600,
        },
        n,
        d,
        k,
    )
    assert is_rs256_token(token) is True

    me_resp = await client.get(
        "/api/auth/me",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Clerk-User-Email": "claire.vance@financetrace.io",
            "X-Clerk-User-Name": "Claire Vance",
        },
    )
    assert me_resp.status_code == 200
    body = me_resp.json()
    assert body["clerk_user_id"] == "user_2clerkTestVaultUser99"
    assert body["email"] == "claire.vance@financetrace.io"
    assert body["full_name"] == "Claire Vance"

    cats_resp = await client.get(
        "/api/categories",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert cats_resp.status_code == 200
    assert len(cats_resp.json()) >= 10

    # Verify Clerk RS256 Bearer token can generate & download both PDF and Excel reports
    gen_resp = await client.post(
        "/api/reports/generate",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Clerk Vault Summary",
            "report_type": "custom",
            "period_start": "2026-05-01",
            "period_end": "2026-05-31",
        },
    )
    assert gen_resp.status_code == 201
    rep_id = gen_resp.json()["id"]

    pdf_dl = await client.get(
        f"/api/reports/{rep_id}/download",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF")

    xlsx_dl = await client.get(
        "/api/reports/export.xlsx?start_date=2026-05-01&end_date=2026-05-31",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert xlsx_dl.status_code == 200
    assert len(xlsx_dl.content) > 100

    # Verify all 6 architectural card header pattern modes render valid bespoke PDFs
    for pat in ("topography", "guilloche", "dot-matrix", "blueprint", "vault-diagonal", "isometric"):
        await client.patch(
            "/api/users/me",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "preferences": {
                    "theme": "light",
                    "language": "en",
                    "currency": "GBP",
                    "header_pattern": pat,
                    "font_preset": "fintech",
                }
            },
        )
        pat_pdf = await client.get(
            f"/api/reports/{rep_id}/download",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert pat_pdf.status_code == 200
        assert pat_pdf.content.startswith(b"%PDF")
        assert b"FinanceTrace" in pat_pdf.content or len(pat_pdf.content) > 1500


@pytest.mark.asyncio
async def test_clerk_authorized_parties_and_vercel_cors_origins(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    from app.core.config import settings

    monkeypatch.setenv("VERCEL_URL", "finance-tracker-preview-123.vercel.app")
    origins = settings.cors_origin_list
    assert "https://finance-tracker-ruddy-delta.vercel.app" in origins
    assert "https://finance-tracker-preview-123.vercel.app" in origins

    n, d, k, jwk = _build_test_rsa_keypair()
    register_jwk_for_testing("test_clerk_kid_1", jwk)
    monkeypatch.setattr(
        settings,
        "CLERK_AUTHORIZED_PARTIES",
        "https://finance-tracker-ruddy-delta.vercel.app, http://localhost:3000",
    )

    now = int(time.time())
    valid_token = _sign_rs256_jwt(
        {"alg": "RS256", "typ": "JWT", "kid": "test_clerk_kid_1"},
        {
            "iss": "https://tender-warthog-7636.clerk.accounts.dev",
            "sub": "user_2clerkAzpAllowed",
            "sid": "sess_2clerkAzp1",
            "azp": "https://finance-tracker-ruddy-delta.vercel.app",
            "iat": now - 5,
            "exp": now + 600,
        },
        n,
        d,
        k,
    )
    ok_resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {valid_token}"},
    )
    assert ok_resp.status_code == 200

    blocked_token = _sign_rs256_jwt(
        {"alg": "RS256", "typ": "JWT", "kid": "test_clerk_kid_1"},
        {
            "iss": "https://tender-warthog-7636.clerk.accounts.dev",
            "sub": "user_2clerkAzpBlocked",
            "sid": "sess_2clerkAzp2",
            "azp": "https://evil-subdomain.example.com",
            "iat": now - 5,
            "exp": now + 600,
        },
        n,
        d,
        k,
    )
    denied_resp = await client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {blocked_token}"},
    )
    assert denied_resp.status_code == 401
    assert "authorizedParties" in denied_resp.json()["detail"]

