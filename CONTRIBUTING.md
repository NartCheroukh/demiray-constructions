# Contributing

## Scope and safety

- Check `git status` before work and preserve unrelated changes.
- Use a focused branch such as `feature/<short-name>`, `fix/<short-name>`, or `docs/<short-name>`. Do not rewrite shared history.
- Never commit secrets, production data, exports, or private customer files.
- Never run migrations, seeds, schema pushes, or integration tests against production.
- Do not change verified commercial prices, stock quantities, or SKU identities without a separately verified business requirement.
- Keep changes surgical. Do not add architectural frameworks or physically reorganize modules without demonstrated need.

## Before opening a pull request

Run the relevant checks; for cross-cutting changes, run the full CI set:

```powershell
npx prisma validate
npm run lint
npm run typecheck
npm test
npx prisma generate
npm run build
```

Database-backed tests require the isolated, empty `_test` target described in `README.md`; skipped tests must be reported as skipped, not passed.

## Pull request expectations

- Explain the behavior or business rule being changed and link relevant documentation.
- Include focused tests for new or corrected behavior.
- Describe migration and operational risks; include before/after measurements for performance claims.
- Confirm production routes, data safeguards, and supported locales remain intact.
- Do not commit, push, merge, or deploy as part of an automated validation workflow.

## Review checklist

- Authorization is checked at the protected operation.
- Inputs are bounded and validated at server boundaries.
- Historical data uses snapshots rather than current mutable catalog settings.
- Pricing and inventory rules are preserved.
- Error responses do not disclose secrets or internal stack details.
- CI has no production credentials or database mutation step.
