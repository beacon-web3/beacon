"""Tests for the backend Solana hint builders (plan 0023)."""

import re
from pathlib import Path

import pytest

from recommendations.models import SUPPORT_AMOUNT_LAMPORTS
from recommendations.solana import (
    INSTRUCTION_ACTIVATE,
    INSTRUCTION_INITIALIZE,
    INSTRUCTION_SUPPORT,
    INSTRUCTION_TOP_UP,
    INSTRUCTION_WITHDRAW,
    RECOMMENDATION_SEED,
    SOLANA_PROGRAM_ID,
    STAKE_POSITION_SEED,
    STAKE_VAULT_SEED,
    SUPPORT_LEDGER_SEED,
    SUPPORT_VAULT_SEED,
    MissingWalletError,
    activation_hints,
    initialize_hints,
    support_hints,
    top_up_hints,
    withdraw_hints,
)
from tests.recommendations.factories import AccountFactory, RecommendationFactory

pytestmark = pytest.mark.django_db

REPO_ROOT = Path(__file__).resolve().parents[4]
CONTRACT_SRC = REPO_ROOT / "apps" / "contracts" / "programs" / "beacon" / "src"


def _ascii(value):
    return {"encoding": "ascii", "value": value}


def _hex(value):
    return {"encoding": "hex", "value": value}


def _base58(value):
    return {"encoding": "base58", "value": value}


def test_program_id_matches_contract_declare_id():
    lib_rs = (CONTRACT_SRC / "lib.rs").read_text()
    match = re.search(r'declare_id!\("([1-9A-HJ-NP-Za-km-z]+)"\)', lib_rs)
    assert match is not None
    assert SOLANA_PROGRAM_ID == match.group(1)


def test_seed_prefixes_match_contract_state_constants():
    state_rs = (CONTRACT_SRC / "state.rs").read_text()
    for prefix in (
        RECOMMENDATION_SEED,
        STAKE_VAULT_SEED,
        SUPPORT_VAULT_SEED,
        STAKE_POSITION_SEED,
        SUPPORT_LEDGER_SEED,
    ):
        assert f'b"{prefix}"' in state_rs


def test_initialize_hints_shape_and_seeds():
    rec = RecommendationFactory()
    hints = initialize_hints(rec)
    assert hints == {
        "program_id": SOLANA_PROGRAM_ID,
        "instruction": INSTRUCTION_INITIALIZE,
        "page_key": rec.page_key,
        "pda_seeds": {
            "recommendation_state": [
                _ascii(RECOMMENDATION_SEED),
                _hex(rec.page_key),
            ],
            "support_ledger": [
                _ascii(SUPPORT_LEDGER_SEED),
                _hex(rec.page_key),
            ],
            "stake_vault": [_ascii(STAKE_VAULT_SEED), _hex(rec.page_key)],
            "support_vault": [_ascii(SUPPORT_VAULT_SEED), _hex(rec.page_key)],
        },
    }
    assert "amount_lamports" not in hints


def test_stake_hint_builders_use_linked_wallet_and_instruction():
    rec = RecommendationFactory()
    account = AccountFactory()
    expected_seeds = {
        "recommendation_state": [
            _ascii(RECOMMENDATION_SEED),
            _hex(rec.page_key),
        ],
        "stake_position": [
            _ascii(STAKE_POSITION_SEED),
            _hex(rec.page_key),
            _base58(account.wallet_address),
        ],
        "stake_vault": [_ascii(STAKE_VAULT_SEED), _hex(rec.page_key)],
    }
    for builder, instruction in (
        (activation_hints, INSTRUCTION_ACTIVATE),
        (top_up_hints, INSTRUCTION_TOP_UP),
        (withdraw_hints, INSTRUCTION_WITHDRAW),
    ):
        hints = builder(rec, 200_000_000, account)
        assert hints["program_id"] == SOLANA_PROGRAM_ID
        assert hints["instruction"] == instruction
        assert hints["page_key"] == rec.page_key
        assert hints["amount_lamports"] == 200_000_000
        assert hints["pda_seeds"] == expected_seeds


def test_support_hints_have_fixed_amount_and_no_wallet_seed():
    rec = RecommendationFactory()
    hints = support_hints(rec)
    assert hints["program_id"] == SOLANA_PROGRAM_ID
    assert hints["instruction"] == INSTRUCTION_SUPPORT
    assert hints["page_key"] == rec.page_key
    assert hints["amount_lamports"] == SUPPORT_AMOUNT_LAMPORTS
    assert set(hints["pda_seeds"]) == {
        "recommendation_state",
        "support_ledger",
        "support_vault",
    }


@pytest.mark.parametrize("wallet", [None, "", "   "])
def test_stake_hint_builders_reject_missing_wallet(wallet):
    rec = RecommendationFactory()
    account = AccountFactory(wallet_address=wallet)
    for builder in (activation_hints, top_up_hints, withdraw_hints):
        with pytest.raises(MissingWalletError):
            builder(rec, 200_000_000, account)


def test_hints_contain_no_placeholder_or_fake_fields():
    rec = RecommendationFactory()
    account = AccountFactory()
    hints = {
        **activation_hints(rec, 200_000_000, account),
        **support_hints(rec),
    }
    assert "BeaconRecommendationProgramPlaceholder01" not in str(hints)
    for fake in (
        "recommendation_account",
        "stake_account_pda",
        "support_account_pda",
        "supporter_number",
    ):
        assert fake not in hints
