from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta

import jwt

from .config import Config
from .domain import DomainError, importer_of, require


@dataclass(frozen=True)
class Actor:
    id: str
    roles: list[str]
    kind: str

    def json(self) -> dict:
        return asdict(self)


READER_ROLES = ("compliance_reader", "growth_reader")


def authorize(actor: Actor, scope: str, role: str = "operator") -> None:
    """Authority stays on the importer; a data epoch (partition) never widens or narrows it."""
    require(
        f"{importer_of(scope)}.{role}" in actor.roles,
        "FORBIDDEN",
        f"The {role} role for this importer is required.",
        403,
    )


def authorize_any(actor: Actor, scope: str, roles: tuple[str, ...]) -> None:
    """Allows any of the named scoped roles; used for strictly read-only digital worker profiles."""
    prefix = importer_of(scope)
    require(
        any(f"{prefix}.{role}" in actor.roles for role in roles),
        "FORBIDDEN",
        f"One of {', '.join(roles)} for this importer is required.",
        403,
    )


class Auth:
    def __init__(self, config: Config):
        self.config, self.key = config, secrets.token_bytes(32)
        self.reviewer_key = (
            hashlib.sha256(f"carbon-harbor-reviewer:{config.reviewer_passcode}".encode()).digest()
            if config.reviewer_passcode
            else None
        )
        self.jwks = (
            jwt.PyJWKClient(
                f"https://login.microsoftonline.com/{config.tenant_id}/discovery/v2.0/keys",
                cache_keys=True,
                lifespan=300,
                timeout=10,
            )
            if config.mode == "azure"
            else None
        )

    def reviewer_session(self, passcode: str, scope: str = "importer-a") -> str:
        require(
            bool(self.reviewer_key and self.config.reviewer_passcode),
            "REVIEWER_DISABLED",
            "Evaluator passcode access is not enabled.",
            403,
        )
        require(
            scope in ("importer-a", "importer-b"),
            "IMPORTER",
            "Unknown importer.",
            404,
        )
        require(
            isinstance(passcode, str) and hmac.compare_digest(passcode.strip(), self.config.reviewer_passcode),
            "INVALID_PASSCODE",
            "Incorrect evaluator passcode.",
            401,
        )
        issued = datetime.now(UTC)
        return jwt.encode(
            {
                "roles": [f"{scope}.compliance_reader", f"{scope}.growth_reader"],
                "oid": "evaluator-readonly",
                "iss": "carbon-harbor-reviewer",
                "aud": "carbon-harbor-reviewer",
                "iat": issued,
                "exp": issued + timedelta(hours=8),
            },
            self.reviewer_key,
            algorithm="HS256",
        )

    def session(self, role: str, scope: str) -> str:
        require(self.config.mode == "local", "LOCAL_ONLY", "Synthetic sessions are disabled in Azure.", 403)
        require(
            role in ("operator", "finance", "declarant", "commercial", *READER_ROLES)
            and scope in ("importer-a", "importer-b"),
            "INVALID_ROLE",
            "Unknown synthetic identity.",
        )
        if role in READER_ROLES:
            roles = [f"{scope}.{role}"]
        else:
            roles = [f"{scope}.operator"] + ([f"{scope}.{role}"] if role != "operator" else [])
        issued = datetime.now(UTC)
        return jwt.encode(
            {
                "roles": roles,
                "oid": f"synthetic-{scope}-{role}",
                "iss": "carbon-harbor-local",
                "aud": "carbon-harbor-local",
                "iat": issued,
                "exp": issued + timedelta(hours=1),
            },
            self.key,
            algorithm="HS256",
        )

    def actor(self, header: str | None) -> Actor:
        require(
            header and header.startswith("Bearer "),
            "UNAUTHENTICATED",
            "Sign in before accessing importer data.",
            401,
        )
        token = header[7:]
        try:
            if self.reviewer_key and jwt.get_unverified_header(token).get("alg") == "HS256":
                unverified_iss = jwt.decode(token, options={"verify_signature": False}).get("iss")
                if unverified_iss == "carbon-harbor-reviewer":
                    payload = jwt.decode(
                        token,
                        self.reviewer_key,
                        algorithms=["HS256"],
                        issuer="carbon-harbor-reviewer",
                        audience="carbon-harbor-reviewer",
                        options={"require": ["exp", "iat", "iss", "aud", "oid"]},
                    )
                    roles = payload.get("roles")
                    require(
                        isinstance(payload.get("oid"), str)
                        and isinstance(roles, list)
                        and roles
                        and all(
                            isinstance(role, str) and role.endswith(tuple(f".{r}" for r in READER_ROLES))
                            for role in roles
                        ),
                        "INVALID_PRINCIPAL",
                        "Invalid evaluator token scope.",
                        403,
                    )
                    return Actor(payload["oid"], roles, "Evaluator read-only passcode (writes require Entra ID)")
            if self.jwks:
                payload = jwt.decode(
                    token,
                    self.jwks.get_signing_key_from_jwt(token).key,
                    algorithms=["RS256"],
                    issuer=f"https://login.microsoftonline.com/{self.config.tenant_id}/v2.0",
                    audience=[self.config.client_id, f"api://{self.config.client_id}"],
                    options={"require": ["exp", "iat", "iss", "aud", "oid"]},
                )
                require(
                    payload.get("tid") == self.config.tenant_id
                    and "access_as_user" in payload.get("scp", "").split(),
                    "INVALID_SCOPE",
                    "An exact-tenant delegated API access scope is required.",
                    403,
                )
                roles = self.config.permissions.get(payload.get("oid"), [])
            else:
                payload = jwt.decode(
                    token,
                    self.key,
                    algorithms=["HS256"],
                    issuer="carbon-harbor-local",
                    audience="carbon-harbor-local",
                    options={"require": ["exp", "iat", "iss", "aud", "oid"]},
                )
                roles = payload.get("roles")
        except jwt.PyJWTError as error:
            raise DomainError("INVALID_TOKEN", "Token validation failed. Sign in again.", 401) from error
        require(
            isinstance(payload.get("oid"), str)
            and isinstance(roles, list)
            and roles
            and all(isinstance(role, str) for role in roles),
            "INVALID_PRINCIPAL",
            "The principal is not on the importer role allowlist.",
            403,
        )
        return Actor(
            payload["oid"],
            roles,
            "Entra ID + Terraform application allowlist" if self.jwks else "Synthetic local test identity",
        )
