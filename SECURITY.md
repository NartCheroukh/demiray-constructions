# Security policy

## Reporting

Do not publish credentials, customer data, or an unpatched vulnerability in a public issue. Use GitHub's private vulnerability reporting feature for this repository when available; otherwise contact the repository maintainers through a private channel. No security-response email address is configured in this repository.

## Secret and data handling

- Keep `.env`, `.env.test`, API keys, database URLs, email tokens, and production exports out of Git and public logs.
- Use a dedicated test database for integration tests and verify its identity before any writes.
- Do not copy production data into a test environment without a separately approved data-handling process.
- Production migrations, recovery, account changes, and deployments require explicit review and authorization.

## Current controls and limitations

- Admin pages are gated by the Next.js proxy, and protected server operations recheck an active account and role.
- Public project submissions validate fields and files; project review JSON bodies are now read with a strict 10,000-byte limit.
- Project inquiry and review rate limiting is process-local. It is best-effort only and is not a distributed abuse-control mechanism on serverless instances.
- `next.config.mjs` allows remote images from any HTTPS hostname. The locked Next.js image optimizer blocks private IP addresses by default, but the broad public-host allowlist should be narrowed after existing catalog image origins are inventoried.
- Translation endpoints are public by design; automatic storefront translation has a shared daily character budget. This limits cost but does not replace edge-level abuse controls.
- No centralized Content Security Policy or general response-header policy was found in the repository. Add and validate one only after checking Next.js inline scripts, media sources, and embedded content requirements.
- Proforma real-email delivery is not implemented; live mode fails closed. Password-reset delivery is disabled until a trusted `EMAIL_DELIVERY_URL` is configured.

## Dependency maintenance

Run `npm audit` against the checked-in lockfile, inspect affected dependency paths and advisory conditions, and prefer compatible patch updates. Do not use `npm audit fix --force` or claim an advisory is exploitable without confirming relevant runtime use.
