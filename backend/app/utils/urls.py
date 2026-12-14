"""URL validation helpers shared by API schemas and outbound services."""

from urllib.parse import parse_qsl, urlsplit


def validate_http_endpoint(value: str) -> str:
    """Return a normalized HTTP(S) URL or raise ValueError.

    User-configured agent endpoints may point to localhost during development,
    so private addresses are not blocked here. Do not expose this prototype to
    untrusted users without adding authentication and an outbound destination
    allowlist/SSRF protection.
    """
    if not isinstance(value, str):
        raise ValueError("Endpoint must be a valid HTTP or HTTPS URL")

    endpoint = value.strip()
    if not endpoint or any(ch.isspace() for ch in endpoint) or "\r" in endpoint or "\n" in endpoint:
        raise ValueError("Endpoint must be a valid HTTP or HTTPS URL")

    try:
        parsed = urlsplit(endpoint)
        # Accessing .port validates malformed ports and brackets.
        _ = parsed.port
    except ValueError as exc:
        raise ValueError("Endpoint must be a valid HTTP or HTTPS URL") from exc

    if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Endpoint must be a valid HTTP or HTTPS URL")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Do not embed credentials in the endpoint URL")
    secret_query_keys = {"key", "api_key", "apikey", "token", "access_token", "secret", "authorization"}
    if any(key.lower() in secret_query_keys for key, _ in parse_qsl(parsed.query, keep_blank_values=True)):
        raise ValueError("Do not put credentials in endpoint query parameters; configure authentication instead")
    if parsed.fragment:
        raise ValueError("Endpoint URLs must not contain a fragment")

    return endpoint
