# ADR 004: Live 3D Worlds Architecture, Procedural Chunks, and Realtime SSE Transport

**Status:** Accepted  
**Date:** 2026-12-17  
**Branch:** `feat/live-3d-worlds`  

## Context
SignalFolio needs to evolve into a live 3D career platform supporting:
1. Rich extracurricular/achievement data (`activities`) and multi-level evidence trust badges (`0..4`).
2. Four genuinely distinct interactive 3D Worlds (**Skill Galaxy**, **Career Journey**, **Achievement Hall**, **Campus**) plus a multi-world **Hub**, built on a shared `WorldKit` with automatic DOM/Recruiter parity and strict frame-rate and bundle-size budgets.
3. Real-time multi-tab editing, parse progress streaming, live visitor publish updates, live analytics presence, and anonymous reviewer comment threads without breaking `web_initial_js_gz_kb <= 200 KB` or adding heavyweight external services.

## Decisions

### 1. Zero New NPM Dependencies Across D1–D9
All capabilities use the existing workspace packages cleanly:
- **SSE Gateway:** Uses Hono's built-in `hono/streaming` (`streamSSE`) in `apps/api` and browser-native `EventSource` in `apps/web` and the `< 2 KB` gz public live client (`sf-live.js`).
- **Procedural 3D Worlds:** Built with existing `three` (`0.174.0`), `@react-three/fiber`, and `@react-three/drei`, maintaining **`0` external GLB/GLTF model files**. Using procedural architectural primitives, Canvas2D dynamic sprite labels/thumbnails, instanced geometry, custom GLSL atmospheric fog/volumetric shafts/ground shaders preserves `procedural_only_0_model_files: 0`, avoids asset licensing ambiguity, and keeps world bundles fast and deterministic.
- **Evidence Image EXIF Stripping:** Implemented natively in TypeScript (stripping JPEG APP1/APP13/COM markers, PNG `eXIf`/`tEXt`/`iTXt`/`zTXt`, WebP `EXIF`/`XMP `, plus client-side canvas re-encoding and thumbnail generation) with magic-byte validation.

### 2. Code-Split World Bundles (`sf-worlds`) & Visitor Live Bundle (`sf-live.js`)
- `apps/web` lazy-loads all new D1–D8 UI modules (`ActivitiesWizard`, `EvidenceManager`, `RealtimeEditorOverlay`, `ReviewThreadsPanel`, `CareerIntelligencePanel`, `LiveAnalyticsCard`, and `Worlds`) via `React.lazy` dynamic imports so initial `index-*.js` remains `<= 200 KB` gzipped.
- Published Cinematic/World pages serve pre-rendered semantic HTML (`Recruiter` & DOM mirror) at first paint.
- The Explore 3D section dynamically imports the shared `WorldKit` core (`Three`/`R3F`) and only the single active World chunk (`world-galaxy.js`, `world-journey.js`, `world-hall.js`, `world-campus.js`, or `world-hub.js`), keeping each individual world chunk well under `120 KB` gzipped on top of `WorldKit`.
- Published pages optionally load `sf-live.js` (`< 2 KB` gzipped) for live-publish reload notices and anonymous heartbeat telemetry unless `navigator.connection.saveData` is enabled (`reduced-data` opt-out).

### 3. RealtimeBus Interface & Production Adapters
- Current local runtime uses `InProcessRealtimeBus` with bounded ring buffers per channel (`user:{id}`, `portfolio:{id}`, `link:{id}`) supporting `Last-Event-ID` replay, 15s keepalive heartbeats, per-channel session/token authorization, connection caps (`max 50/user`), and clean disconnect cleanup.
- Future horizontally scaled deployments swap `InProcessRealtimeBus` with:
  - **PostgreSQL `LISTEN/NOTIFY`** (zero new infra, 8 KB payload limit — publish lightweight event envelopes pointing to Postgres rows),
  - **Redis Pub/Sub + Streams** (supports `Last-Event-ID` across API nodes), or
  - **Cloudflare Durable Objects** (one DO per `portfolio:{id}` room for edge fan-out).

## Consequences
- No native binary dependencies or external SaaS dependencies introduced.
- Every Phase D feature remains cleanly testable locally under `vitest` and headless Playwright Chromium.
