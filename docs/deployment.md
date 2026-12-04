# Deployment

## Configured build

`netlify.toml` configures the Netlify Next.js plugin, publishes `.next`, and runs:

```text
npx prisma generate && npm run build
```

`next.config.mjs` sets the Next.js output directory and excludes public 3D models from server tracing. The repository build command does not apply database migrations or seed data. Migrations are a separately reviewed operation.

## Required deployment review

Before deploying, verify in the deployment provider:

- `DATABASE_URL` and `DIRECT_URL` point to the intended Neon project, branch, database, and schema.
- Required Auth.js and optional integration settings are present and use protected environment configuration.
- `STORAGE_DRIVER` is configured; Netlify deployment selects Netlify Blobs.
- The selected code revision includes the reviewed migrations expected by that release.
- A recovery point is available and the rollback/recovery process has been reviewed.
- Admin sign-in, storefront routes, image delivery, and required business flows have been checked after release.

Never copy production credentials into repository files, CI logs, tickets, or chat. Do not run migration or seed commands as an incidental part of local development or CI.

## CI boundary

`.github/workflows/ci.yml` validates the repository only. It has read-only repository permissions, uses inert loopback database URLs, receives no production secrets, and has no deployment step. A Netlify site may be configured to deploy independently; that provider-side behavior is not controlled by this workflow.

The detailed database rollout and recovery preflight is maintained in the EUR schema rollout section of `../README.md`.
