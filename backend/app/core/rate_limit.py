from functools import lru_cache
import ipaddress

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.core.config import get_settings

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address
IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


@lru_cache(maxsize=8)
def _parse_trusted_proxy_hosts(
    hosts: tuple[str, ...],
) -> tuple[tuple[IPAddress, ...], tuple[IPNetwork, ...]]:
    addresses: list[IPAddress] = []
    networks: list[IPNetwork] = []
    for entry in hosts:
        cleaned = entry.strip()
        if not cleaned or cleaned == "*":
            continue
        try:
            if "/" in cleaned:
                networks.append(ipaddress.ip_network(cleaned, strict=False))
            else:
                addresses.append(ipaddress.ip_address(cleaned))
        except ValueError:
            continue
    return tuple(addresses), tuple(networks)


def _is_trusted_proxy(
    candidate: str | None,
    trusted_addresses: tuple[IPAddress, ...],
    trusted_networks: tuple[IPNetwork, ...],
) -> bool:
    if not candidate:
        return False
    try:
        ip_obj = ipaddress.ip_address(candidate)
    except ValueError:
        return False
    if ip_obj in trusted_addresses:
        return True
    return any(ip_obj in network for network in trusted_networks)


def get_client_ip(request: Request) -> str:
    """Resolve real client IP safely, trusting X-Forwarded-For only from configured proxies.

    When the immediate TCP peer is in TRUSTED_PROXY_HOSTS (e.g. Render's internal reverse
    proxy or local Nginx), X-Forwarded-For is scanned from right to left to extract the
    rightmost valid IP outside the trusted proxy ranges. Untrusted direct peers cannot
    spoof X-Forwarded-For.
    """
    peer_host = request.client.host if request.client and request.client.host else None
    trusted_hosts = tuple(get_settings().trusted_proxy_hosts_list)
    trusted_addresses, trusted_networks = _parse_trusted_proxy_hosts(trusted_hosts)

    if _is_trusted_proxy(peer_host, trusted_addresses, trusted_networks):
        forwarded_for = request.headers.get("x-forwarded-for", "")
        valid_candidates: list[str] = []
        for raw_entry in forwarded_for.split(","):
            candidate = raw_entry.strip()
            if not candidate:
                continue
            try:
                normalized_ip = str(ipaddress.ip_address(candidate))
            except ValueError:
                continue
            valid_candidates.append(normalized_ip)

        for candidate_ip in reversed(valid_candidates):
            if not _is_trusted_proxy(candidate_ip, trusted_addresses, trusted_networks):
                return candidate_ip

        if valid_candidates:
            return valid_candidates[0]

    return peer_host or "127.0.0.1"


# NOTE: Default storage is in-memory ("memory://"), which isolates rate limits per worker
# process for local development and single-instance Render deployments. Multi-worker or
# multi-instance production deployments should set RATE_LIMIT_STORAGE_URI to a shared Redis URI.
_settings = get_settings()
limiter = Limiter(
    key_func=get_client_ip,
    storage_uri=_settings.RATE_LIMIT_STORAGE_URI,
    headers_enabled=False,
)


def _extract_retry_after_seconds(exc: RateLimitExceeded) -> int:
    limit_wrapper = getattr(exc, "limit", None)
    rate_item = getattr(limit_wrapper, "limit", None)
    if rate_item is not None and hasattr(rate_item, "get_expiry"):
        try:
            expiry = int(rate_item.get_expiry())
            if expiry > 0:
                return expiry
        except (TypeError, ValueError):
            pass
    return 60


def rate_limit_exceeded_handler(_request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Return consistent JSON 429 error responses with Retry-After metadata."""
    retry_after = _extract_retry_after_seconds(exc)
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": "Too many requests. Please try again later."},
        headers={"Retry-After": str(retry_after)},
    )


def register_rate_limiting(app: FastAPI) -> None:
    """Attach the slowapi limiter state and 429 exception handler to FastAPI."""
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
