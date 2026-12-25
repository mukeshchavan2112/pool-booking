from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

# Centralized OWASP-aligned Argon2id configuration suitable for 512 MB containers.
ARGON2_TIME_COST = 2
ARGON2_MEMORY_COST = 19456  # 19 MiB
ARGON2_PARALLELISM = 1
ARGON2_HASH_LEN = 32
ARGON2_SALT_LEN = 16

PASSWORD_HASHER = PasswordHasher(
    time_cost=ARGON2_TIME_COST,
    memory_cost=ARGON2_MEMORY_COST,
    parallelism=ARGON2_PARALLELISM,
    hash_len=ARGON2_HASH_LEN,
    salt_len=ARGON2_SALT_LEN,
    type=Type.ID,
)


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id with a random per-password salt."""
    if not isinstance(plain_password, str) or not plain_password:
        raise ValueError("Password must be a non-empty string")
    return PASSWORD_HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str | None) -> bool:
    """Verify a plaintext password against a stored Argon2id hash safely."""
    if (
        not isinstance(plain_password, str)
        or not plain_password
        or not isinstance(password_hash, str)
        or not password_hash
    ):
        return False
    try:
        return PASSWORD_HASHER.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError, ValueError, TypeError):
        return False


def needs_rehash(password_hash: str | None) -> bool:
    """Return True if a stored hash uses outdated Argon2id parameters."""
    if not isinstance(password_hash, str) or not password_hash:
        return False
    try:
        return PASSWORD_HASHER.check_needs_rehash(password_hash)
    except (InvalidHashError, ValueError, TypeError):
        return False
