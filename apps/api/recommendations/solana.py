"""Solana transaction hints for the deployed devnet Beacon program.

The backend does not build or sign transactions and has no Solana SDK
dependency. Hints return the program ID, instruction name, page key, amount,
and PDA seed lists so clients can derive accounts. Each seed entry states its
encoding explicitly: ASCII prefixes, hex page keys, and base58 wallet keys.
"""

from recommendations.models import SUPPORT_AMOUNT_LAMPORTS

# Deployed devnet program ID (ADR 0028). Must match declare_id! in
# apps/contracts/programs/beacon/src/lib.rs.
SOLANA_PROGRAM_ID = "68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze"

# Must match the seed constants in
# apps/contracts/programs/beacon/src/state.rs.
RECOMMENDATION_SEED = "recommendation"
STAKE_VAULT_SEED = "stake_vault"
SUPPORT_VAULT_SEED = "support_vault"
STAKE_POSITION_SEED = "stake"
SUPPORT_LEDGER_SEED = "support_ledger"

INSTRUCTION_INITIALIZE = "initialize_recommendation"
INSTRUCTION_ACTIVATE = "activate_recommendation"
INSTRUCTION_TOP_UP = "top_up_stake"
INSTRUCTION_WITHDRAW = "withdraw_stake"
INSTRUCTION_SUPPORT = "support_recommendation"


class MissingWalletError(Exception):
    """Raised when a Solana action needs a linked wallet address."""


def require_wallet_address(account) -> str:
    wallet = (getattr(account, "wallet_address", "") or "").strip()
    if not wallet:
        raise MissingWalletError()
    return wallet


def _seed(encoding: str, value: str) -> dict:
    return {"encoding": encoding, "value": value}


def _ascii(value: str) -> dict:
    return _seed("ascii", value)


def _hex(value: str) -> dict:
    return _seed("hex", value)


def _base58(value: str) -> dict:
    return _seed("base58", value)


def _hint(recommendation, instruction, pda_seeds, amount_lamports=None):
    hint = {
        "program_id": SOLANA_PROGRAM_ID,
        "instruction": instruction,
        "page_key": recommendation.page_key,
        "pda_seeds": pda_seeds,
    }
    if amount_lamports is not None:
        hint["amount_lamports"] = amount_lamports
    return hint


def _page_seeds(recommendation):
    """Return seeds for accounts that only use the page key namespace."""
    return {
        "recommendation_state": [
            _ascii(RECOMMENDATION_SEED),
            _hex(recommendation.page_key),
        ],
        "support_ledger": [
            _ascii(SUPPORT_LEDGER_SEED),
            _hex(recommendation.page_key),
        ],
        "stake_vault": [_ascii(STAKE_VAULT_SEED), _hex(recommendation.page_key)],
        "support_vault": [_ascii(SUPPORT_VAULT_SEED), _hex(recommendation.page_key)],
    }


def _stake_seeds(recommendation, wallet):
    return {
        "recommendation_state": [
            _ascii(RECOMMENDATION_SEED),
            _hex(recommendation.page_key),
        ],
        "stake_position": [
            _ascii(STAKE_POSITION_SEED),
            _hex(recommendation.page_key),
            _base58(wallet),
        ],
        "stake_vault": [_ascii(STAKE_VAULT_SEED), _hex(recommendation.page_key)],
    }


def initialize_hints(recommendation):
    """Return hints for initialize_recommendation on a newly created page."""
    return _hint(
        recommendation,
        INSTRUCTION_INITIALIZE,
        _page_seeds(recommendation),
    )


def activation_hints(recommendation, amount_lamports, account):
    """Return hints for activate_recommendation (recommend and reactivate)."""
    wallet = require_wallet_address(account)
    return _hint(
        recommendation,
        INSTRUCTION_ACTIVATE,
        _stake_seeds(recommendation, wallet),
        amount_lamports,
    )


def top_up_hints(recommendation, amount_lamports, account):
    """Return hints for top_up_stake."""
    wallet = require_wallet_address(account)
    return _hint(
        recommendation,
        INSTRUCTION_TOP_UP,
        _stake_seeds(recommendation, wallet),
        amount_lamports,
    )


def withdraw_hints(recommendation, amount_lamports, account):
    """Return hints for withdraw_stake (stake reclaim)."""
    wallet = require_wallet_address(account)
    return _hint(
        recommendation,
        INSTRUCTION_WITHDRAW,
        _stake_seeds(recommendation, wallet),
        amount_lamports,
    )


def support_hints(recommendation):
    """Return hints for support_recommendation (prepare and confirm).

    The program takes no amount argument and fixed support amount is included
    for display only.
    """
    seeds = _page_seeds(recommendation)
    return _hint(
        recommendation,
        INSTRUCTION_SUPPORT,
        {
            "recommendation_state": seeds["recommendation_state"],
            "support_ledger": seeds["support_ledger"],
            "support_vault": seeds["support_vault"],
        },
        SUPPORT_AMOUNT_LAMPORTS,
    )
