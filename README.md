# Beacon

> A decentralized discovery marketplace where people stake money behind recommendations.

## Vision

The internet is entering an era of content abundance.

As AI dramatically reduces the cost of creating books, videos, games, articles, music, and ideas, the challenge shifts from creation to discovery. Finding content worth our attention becomes increasingly difficult as the volume of available content grows.

Beacon is designed to address this problem by creating a market for curation.

Instead of relying solely on likes, ratings, or algorithms, users put real value behind their recommendations. By introducing financial commitment into the recommendation process, Beacon aims to surface stronger signals and reward users who discover quality content before it becomes widely recognized.

## How It Works

### Recommendation Creation

Users create recommendations by locking a stake for a fixed period.

This stake acts as a commitment mechanism and discourages low-effort or spam submissions.

### Community Support

Other users can support recommendations they believe in by contributing a small amount of SOL.

Support is not a refundable vote. It represents conviction.

### Reward Distribution

As recommendations gain traction, rewards are distributed among:

* The original curator
* Early supporters
* The protocol treasury

The exact reward model is documented in the tokenomics section.

## Initial Focus

The first version of Beacon focuses exclusively on books.

Books provide a focused environment to validate the core hypothesis:

> Are people willing to financially back recommendations they genuinely believe in?

Once validated, the platform may expand into:

* Movies
* TV Series
* Video Games
* Podcasts
* Educational Content
* Business Ideas
* Startups
* Products

## Planned Technology Stack

### Frontend

* Nuxt 3
* TypeScript

### Backend

* Django
* Django REST Framework

### Database

* PostgreSQL

### Blockchain

* Solana
* Anchor Framework

### Infrastructure

* Docker
* GitHub Actions
* Cloud Hosting (TBD)

## Repository Structure

```text
apps/
├── web/         # Nuxt frontend
├── api/         # Django backend
└── contracts/   # Solana smart contracts

packages/
├── sdk/         # Shared client SDK
├── types/       # Shared TypeScript types
└── config/      # Shared configuration

docs/            # Documentation
scripts/         # Development scripts
```

## Licensing

This repository uses multiple licenses.

### AGPL v3

Applies to:

* Frontend application
* Backend application

### Apache 2.0

Applies to:

* Solana smart contracts
* SDK packages

See individual LICENSE files for details.

## Project Status

Early planning and architecture phase.

No production code has been implemented yet.

## Development Workflow

Local frontend tooling is currently managed in `apps/web/` with pnpm. Local backend tooling is currently managed in `apps/api/` with a Python virtual environment.

Fast pre-commit checks are configured through the tracked hook at `.husky/pre-commit`. See `docs/development/git-hooks.md` for setup and usage details.

Testing is split by workspace. Frontend E2E tests use Playwright in `apps/web/`; backend tests use pytest in `apps/api/`. Use `make test-api-postgres` from the repository root to run PostgreSQL-backed backend tests, or pass `PYTEST_ARGS` for targeted pytest runs such as `make test-api-postgres PYTEST_ARGS="tests/auth/test_social_auth.py"`. See `docs/development/testing.md` for commands and scope.

Local backend development can run through Docker Compose in `apps/api/`, including the Django API and PostgreSQL database. See `docs/development/database.md` for setup commands.

### Solana Devnet Wallet

Devnet program deployments use this public wallet address:

`Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`

Solana Explorer (devnet): https://explorer.solana.com/address/Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw?cluster=devnet

This address is for devnet testing only. Never commit a wallet secret key or keypair file.

### Quick Start

To start the full local environment (backend + frontend) in one command:

```bash
make dev
```

This copies the backend `.env` if missing, starts PostgreSQL and the Django API via Docker, runs migrations, then launches the Nuxt dev server at `http://localhost:3000`. The API will be available at `http://localhost:8000`. See `docs/development/local-docker-setup.md` for the full step-by-step walkthrough.

## Core Principle

In a world of infinite content, attention becomes the scarce resource.

Beacon rewards the people who help others discover what matters.

## Product Documentation

The project is being developed with a spec-driven workflow. Current product and economic assumptions are tracked in `docs/` so implementation can follow documented decisions instead of ad-hoc conversation.

Key documents:

* `docs/product/vision.md` - Long-term vision and positioning.
* `docs/product/mvp.md` - Books-first MVP scope and exclusions.
* `docs/product/user-stories.md` - User stories for curators, supporters, readers, and governance participants.
* `docs/product/governance.md` - Draft governance model and voting boundaries.
* `docs/product/treasury.md` - Draft treasury, operating reserve, and transparency model.
* `docs/product/risks.md` - Product, economic, and trust risks to address before launch.
* `docs/product/assumptions.md` - Draft assumptions and review status.
* `docs/product/open-questions.md` - Central register of unresolved questions.
* `docs/product/roadmap.md` - Phase-based product and launch roadmap.
* `docs/product/whitepaper-outline.md` - Working outline for a future Beacon white paper.
* `docs/tokenomics/rewards.md` - Draft reward and badge mechanics.
* `docs/tokenomics/staking.md` - Draft staking model for treasury and locked SOL.
* `docs/decisions/` - Business, product, and technical decision records.
* `plans/` - Implementation plans that break larger work into verifiable tasks.
* `CHANGELOG.md` - Meaningful project changes by date or release.

These documents are intentionally marked as drafts where the economics require simulation, legal review, security review, or community approval.
