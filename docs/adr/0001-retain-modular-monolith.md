# ADR 0001: Retain the practical modular monolith

- Status: Proposed
- Date: 2026-12-03

## Context

The repository is one Next.js App Router application with domain workflows in `lib/`, UI in `components/`, route composition in `app/`, and a shared Prisma/PostgreSQL persistence layer. Catalog, pricing, translation, project submission, storage, and proforma workflows already have distinct modules. There is no demonstrated scaling or team-boundary requirement that requires distributed services.

## Decision

Keep the current modular-monolith deployment model. Improve explicit module boundaries and tests incrementally, but do not physically reorganize the repository or introduce a service framework solely to match a target diagram.

## Alternatives considered

- Split the catalog, translation, or commerce flows into separately deployed services.
- Add repository and dependency-injection layers around Prisma and external adapters.
- Move all modules into a new domain-oriented directory structure.

## Consequences

- Existing Next.js, Prisma, PostgreSQL, and Netlify deployment conventions remain intact.
- Cross-module dependencies remain possible and should be kept visible in code review.
- Future extraction is still possible if measured deployment, scaling, or ownership needs justify it.
- The status is proposed because this audit did not authorize a breaking architectural change.
