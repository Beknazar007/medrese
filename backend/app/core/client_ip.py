"""Client IP for the login rate limit.

X-Forwarded-For is a list every proxy appends to, and the client can pre-fill it with anything. So only the
entries added by our own proxies can be trusted: with N trusted proxies the client is the N-th entry from
the right. With N = 0 (default) the header is ignored and the TCP peer address is used. uvicorn must not
rewrite request.client from the header itself (no --forwarded-allow-ips "*"), or it would take the
leftmost, forgeable entry.
"""
import logging

from fastapi import Request

from app.core.config import get_settings

logger = logging.getLogger("uvicorn.error")
MAX_IP_LENGTH = 64


def _peer(request: Request) -> str:
    return request.client.host if request.client is not None else "unknown"


def client_ip(request: Request) -> str:
    settings = get_settings()
    # Several proxies may each send their own header line instead of appending to one.
    entries = [
        part.strip()
        for header in request.headers.getlist("x-forwarded-for")
        for part in header.split(",")
        if part.strip()
    ]
    if settings.log_forwarded_for:
        logger.info("login X-Forwarded-For: %d entries %s, peer %s", len(entries), entries, _peer(request))
    hops = settings.trusted_proxy_hops
    if hops == 0 or len(entries) < hops:
        return _peer(request)[:MAX_IP_LENGTH]
    return entries[-hops][:MAX_IP_LENGTH]
