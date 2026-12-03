import asyncio
import json
import time
from typing import Any

import httpx
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import settings


class CacheAndSessionStore:
    """Async Redis store supporting Upstash HTTP REST (`UPSTASH_REDIS_REST_*`), TCP `REDIS_URL`, and memory fallback."""

    def __init__(self) -> None:
        self._redis: Redis | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._fallback_kv: dict[str, tuple[str, float]] = {}

    def _has_upstash_rest(self) -> bool:
        return bool(
            settings.UPSTASH_REDIS_REST_URL.strip()
            and settings.UPSTASH_REDIS_REST_TOKEN.strip()
        )

    async def _upstash_exec(self, command: list[Any]) -> Any:
        url = settings.UPSTASH_REDIS_REST_URL.strip().rstrip("/")
        token = settings.UPSTASH_REDIS_REST_TOKEN.strip()
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json=command,
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get("result")

    async def _remote_setex(self, key: str, ttl: int, val: str) -> None:
        if self._has_upstash_rest():
            await self._upstash_exec(["SET", key, val, "EX", int(ttl)])
            return
        await self._get_redis().setex(key, ttl, val)

    async def _remote_get(self, key: str) -> str | None:
        if self._has_upstash_rest():
            res = await self._upstash_exec(["GET", key])
            return str(res) if res is not None else None
        return await self._get_redis().get(key)

    async def _remote_delete(self, *keys: str) -> None:
        if not keys:
            return
        if self._has_upstash_rest():
            await self._upstash_exec(["DEL", *keys])
            return
        await self._get_redis().delete(*keys)

    def _get_redis(self) -> Redis:
        running_loop = asyncio.get_running_loop()
        if self._redis is None or self._loop is not running_loop or running_loop.is_closed():
            is_tls = settings.REDIS_URL.strip().lower().startswith("rediss://")
            timeout = 2.5 if is_tls else 0.5
            self._redis = Redis.from_url(
                settings.REDIS_URL,
                decode_responses=True,
                socket_connect_timeout=timeout,
                socket_timeout=timeout,
            )
            self._loop = running_loop
        return self._redis

    async def aclose(self) -> None:
        if self._redis is not None:
            try:
                await self._redis.aclose()
            except (RedisError, OSError, RuntimeError):
                pass
            finally:
                self._redis = None
                self._loop = None

    def _fallback_get(self, key: str) -> str | None:
        item = self._fallback_kv.get(key)
        if not item:
            return None
        val, expires_at = item
        if expires_at < time.time():
            self._fallback_kv.pop(key, None)
            return None
        return val

    def _fallback_set(self, key: str, val: str, ttl: int) -> None:
        self._fallback_kv[key] = (val, time.time() + ttl)

    async def store_session(self, user_id: str, session_id: str, ttl: int | None = None) -> None:
        ttl_sec = ttl or settings.SESSION_TTL_SECONDS
        key = f"session:{user_id}:{session_id}"
        payload = json.dumps({"user_id": user_id, "created_at": int(time.time())})
        self._fallback_set(key, payload, ttl_sec)
        try:
            await self._remote_setex(key, ttl_sec, payload)
        except (RedisError, httpx.HTTPError, OSError):
            pass

    async def is_session_active(self, user_id: str, session_id: str) -> bool:
        key = f"session:{user_id}:{session_id}"
        try:
            val = await self._remote_get(key)
            if val is not None:
                return True
        except (RedisError, httpx.HTTPError, OSError):
            pass
        return self._fallback_get(key) is not None

    async def revoke_session(self, user_id: str, session_id: str) -> None:
        key = f"session:{user_id}:{session_id}"
        self._fallback_kv.pop(key, None)
        try:
            await self._remote_delete(key)
        except (RedisError, httpx.HTTPError, OSError):
            pass

    async def cache_get(self, key: str) -> Any | None:
        if not settings.ENABLE_REDIS_CACHE:
            return None
        raw: str | None = None
        try:
            raw = await self._remote_get(key)
        except (RedisError, httpx.HTTPError, OSError):
            raw = self._fallback_get(key)
        if raw is None:
            raw = self._fallback_get(key)
        if raw is None:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None

    async def cache_set(self, key: str, value: Any, ttl: int | None = None) -> None:
        if not settings.ENABLE_REDIS_CACHE:
            return
        ttl_sec = ttl or settings.CACHE_TTL_SECONDS
        serialized = json.dumps(value, default=str)
        self._fallback_set(key, serialized, ttl_sec)
        try:
            await self._remote_setex(key, ttl_sec, serialized)
        except (RedisError, httpx.HTTPError, OSError):
            pass

    async def push_user_notifications(
        self,
        user_id: str,
        new_items: list[dict[str, Any]],
        max_items: int = 15,
        ttl: int = 7 * 86400,
    ) -> None:
        if not new_items:
            return
        existing = await self.list_user_notifications(user_id)
        seen_ids: set[str] = set()
        merged: list[dict[str, Any]] = []
        for entry in [*new_items, *existing]:
            eid = str(entry.get("id") or "")
            if not eid or eid in seen_ids:
                continue
            seen_ids.add(eid)
            merged.append(entry)
            if len(merged) >= max_items:
                break

        key = f"user_notifs:{user_id}"
        serialized = json.dumps(merged, default=str)
        self._fallback_set(key, serialized, ttl)
        try:
            await self._remote_setex(key, ttl, serialized)
        except (RedisError, httpx.HTTPError, OSError):
            pass

    async def list_user_notifications(self, user_id: str) -> list[dict[str, Any]]:
        key = f"user_notifs:{user_id}"
        raw: str | None = None
        try:
            raw = await self._remote_get(key)
        except (RedisError, httpx.HTTPError, OSError):
            raw = self._fallback_get(key)
        if raw is None:
            raw = self._fallback_get(key)
        if not raw:
            return []
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, list) else []
        except json.JSONDecodeError:
            return []

    async def invalidate_user_cache(self, user_id: str) -> None:
        prefixes = (f"cache:tx:{user_id}:", f"cache:dash:{user_id}:")
        for k in list(self._fallback_kv.keys()):
            if k.startswith(prefixes):
                self._fallback_kv.pop(k, None)
        try:
            if self._has_upstash_rest():
                for prefix in prefixes:
                    cursor = "0"
                    while True:
                        res = await self._upstash_exec(
                            ["SCAN", cursor, "MATCH", f"{prefix}*", "COUNT", 100]
                        )
                        if not isinstance(res, list) or len(res) < 2:
                            break
                        cursor = str(res[0])
                        keys = [str(k) for k in (res[1] or [])]
                        if keys:
                            await self._remote_delete(*keys)
                        if cursor == "0":
                            break
                return
            client = self._get_redis()
            for prefix in prefixes:
                keys = [k async for k in client.scan_iter(match=f"{prefix}*")]
                if keys:
                    await client.delete(*keys)
        except (RedisError, httpx.HTTPError, OSError):
            pass

    def reset_fallback(self) -> None:
        self._fallback_kv.clear()


store = CacheAndSessionStore()
