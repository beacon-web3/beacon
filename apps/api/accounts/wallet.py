from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
_BASE58_INDEX = {char: index for index, char in enumerate(BASE58_ALPHABET)}


def decode_solana_address(value: str) -> bytes | None:
    """Decode a base58 Solana address into its 32 public key bytes."""
    if not 32 <= len(value) <= 44:
        return None

    number = 0
    for char in value:
        index = _BASE58_INDEX.get(char)
        if index is None:
            return None
        number = number * 58 + index

    leading_zeros = len(value) - len(value.lstrip("1"))
    raw = number.to_bytes((number.bit_length() + 7) // 8, "big") if number else b""
    decoded = b"\x00" * leading_zeros + raw
    return decoded if len(decoded) == 32 else None


def is_valid_solana_address(value: str) -> bool:
    return decode_solana_address(value) is not None


def verify_wallet_signature(
    wallet_address: str, message: str, signature: bytes
) -> bool:
    """Check an Ed25519 signature over the challenge text for a Solana address."""
    public_key_bytes = decode_solana_address(wallet_address)
    if public_key_bytes is None:
        return False

    try:
        public_key = Ed25519PublicKey.from_public_bytes(public_key_bytes)
        public_key.verify(signature, message.encode())
    except InvalidSignature, ValueError:
        return False
    return True
