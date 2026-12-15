# ADR-001: Embedded PGlite + Drizzle + Local Filesystem Storage

- **Date:** 2026-12-15
- **Status:** Accepted

## Context
The target environment does not provide Docker, Podman, local PostgreSQL, or the Supabase CLI. However, the product architecture (BLUEPRINT section 11) requires PostgreSQL semantics (`jsonb`, relational ownership, Postgres-portable schema) and object storage with signed/private paths.

## Decision
1. Use `@electric-sql/pglite` (Postgres compiled to WebAssembly) persisted to `.data/pglite` with `drizzle-orm/pglite` and `pgTable` definitions so the schema remains 100% Postgres-portable for production.
2. Enforce user ownership in the Hono API layer via middleware + scoped queries (and PostgreSQL RLS helper policies where applicable), verified by automated cross-user isolation tests.
3. Wrap local filesystem storage (`.data/storage`) behind a cloud-style `StorageAdapter` interface (`put`, `get`, `delete`, `exists`, `getPublicUrl`) so migrating to Cloudflare R2 / S3 requires swapping only the adapter.

## Consequences
- Zero external database install needed (`pnpm install && pnpm dev` boots everything).
- Full compatibility with standard Postgres types (`jsonb`, `uuid`, `timestamp`, indexes).
