# Eventfy v2 — Collaborative Literary Adventures

## Hosted mode on Netlify

V2 uses the original Supabase project when both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set. The browser uses Supabase Auth and Realtime. Postgres stores accounts, stories, characters, messages and karma in the v1 tables. No import from the demo JSON store runs. Leaving both values empty selects the standalone demo. Netlify builds reject missing Supabase settings.

### Multiple narration providers

Copy the commented examples in `.env.example` into `.env` for local Node play, or set them in Netlify Functions for hosted play. Restart Node or redeploy after editing. Choose OpenAI-compatible chat completions endpoints you trust with story content. A localhost endpoint only works when the model is reachable from the server running narration.

- Set `VITE_LLM1_API_ENDPOINT`, `VITE_LLM1_MODEL_NAME` and optionally `LLM1_API_KEY`. Repeat for any positive profile number. Gaps are allowed. Use the server-only key name when possible. `VITE_LLM1_API_KEY` is accepted for compatibility. A profile never inherits a different profile's API key.
- Override `MAX_TOKENS`, `MAX_HISTORY`, `SYSTEM_PROMPT`, `STORY_TEMPERATURE`, `SUMMARY_TOKENS`, `SUMMARY_TEMPERATURE` and `TIMEOUT_MS` with the same numbered prefix. Unnumbered settings supply defaults. History counts prior messages, with zero excluding them.
- With no numbered endpoints, the legacy `VITE_LLM_*` and Mistral configuration works as before. Once a numbered endpoint is enabled, only numbered providers participate. Include the old provider as a numbered profile to keep it in the rotation.
- Start in numeric order. HTTP 429 moves the same request to the next available profile. Each process remembers the last successful profile and skips limited profiles until Retry-After expires (30 seconds by default). Netlify instances have separate cooldowns and cold starts reset them. Other HTTP errors do not trigger rotation.
- If all profiles are limited, hosted play returns 429 with the earliest retry time and local play uses offline narration. The same routing covers summaries and finales. Hosted summaries run when all profiles support at least 24 messages of history.

Run `npm run test:providers` for simulated provider and Netlify checks.

### Upgrade from v1

1. Back up the database and rehearse on a staging copy through migration 0020. Apply **only** `supabase/migrations/0021_eventfy_v2.sql` once as the database owner. Do not replay the historical files. Both 0012 and 0013 define `story_rounds`. The fixture uses the newer definition.
2. Review legacy stories with `created_by is null`. V2 never assigns an owner automatically. Host controls require a verified owner. Private stories are limited to their owner, active cast and redeemed invite holders. A private story without any of these needs manual owner reconciliation. V1 active and completed statuses survive. New phases are stored separately.
3. In Netlify, expose the original Supabase URL and anon key to **Builds and Functions**. Keep `VITE_INVITE_CODE_MODE`, `VITE_DEFAULT_CHARACTER_IMAGE` and `VITE_IMAGE_PROMPT_MAX_CHARS` available to Builds. Use the public anon key only. No service role key is needed.
4. Provide `VITE_USE_MOCK_LLM` and all original `VITE_LLM_*` variables to **Functions**. The narrator prefers `LLM_API_KEY`, accepts the old `VITE_LLM_API_KEY` and falls back to `MISTRAL_API_KEY`. Rotate any key previously embedded by v1. Vite exposes only the client settings listed in vite.config.ts. Public narration can load Pollinations art when artwork is enabled. Private story text is excluded from image requests.
5. Use a deploy preview pointed at staging. Include its origin in the Supabase Auth redirect allowlist. Confirm sign-in, registration, existing stories and preferences, two-browser realtime updates, private invites, an actual narrated turn, art and PDF export. Confirm the stories table is enabled in the Realtime publication. The migration adds it if the publication exists. Use Netlify Dev for local hosted testing because plain Vite does not serve Functions.
6. Coordinate production migration and deployment in one maintenance window. Migration 0021 restricts direct writes and legacy RPCs, so **v1 cannot keep writing after migration**. It adds three tables, extra columns, access policies, RPCs and an account invite trigger. Account codes still use v1 user_invites and its client-side signup mode. That mode alone does not enforce closed registration at the Auth API.

### Rollback

To return to v1, pause writes, restore the v1 frontend and apply `supabase/rollback/0021_restore_v1_writes.sql` before reopening traffic. This restores authenticated v1 write permissions including its weaker RPC checks. It preserves v2 data and private read policies. V1 does not understand v2-only phases or votes. Before returning to v2 reapply the REVOKE statements for direct writes and legacy RPCs from 0021, without rerunning the migration.

### Hosted tests

Run `node scripts/test-narrate.mjs` for simulated provider and auth checks. Run `node scripts/test-upgrade.mjs` with @electric-sql/pglite 0.3.14 installed separately or set PGLITE_MODULE to its absolute dist/index.js path. It creates an isolated database, applies the v1 fixture and upgrade, exercises the bundled frontend adapter, and checks rollback. Neither test needs production credentials.

## Standalone demo architecture

- **Frontend**: React 19, strict TypeScript, Vite 8, Tailwind CSS, React Router 7, `@react-pdf/renderer`, Lucide icons.
- **The Night Watch** uses a compass crest, moonlit painted landscapes and amber controls. Cinzel titles, DM Sans controls and EB Garamond narration load locally. See ART-DIRECTION.md and .agents/SOURCES.md for the design brief and skill revisions.
- **Local Loopback Server (`server/`)**: Node HTTP server strictly bound to `127.0.0.1` (refuses non-loopback `HOST`).
  - Atomic JSON file persistence in ignored `data/eventfy-store.json` (`DATA_DIR` configurable).
  - Scoped Server-Sent Events (`/api/stories/:id/events`) cleaned up on navigation.
  - Server-enforced privacy, capacity limits, duplicate-character guard, host-only controls, completion votes, peer-only karma, and idempotent `clientActionId` action processing (survives reload, double-click, racing clients, and retry after `429`).
- **Narrator Engine (`server/narrator.mjs`)**:
  - Context-aware **offline literary narrator** enabled by default (no credentials required).
  - Optional server-side provider rotation with one local retry for timeouts or 5xx responses.
  - `IMAGE_SERVICE_ENABLED` is currently a **health-endpoint flag only** (strictly `false` by default; no external image generation provider is implemented in this local build). All story covers use local WebP illustrations selected by world or theme and portraits use hashed solid-color monogram fallbacks.
  - Zero secrets in client assets.

## Launch the standalone demo

```sh
npm install
npm run build
npm start
```

Open **http://127.0.0.1:4173** in your browser.

For frontend HMR development alongside the local server:

```sh
# Terminal 1
npm run dev:server

# Terminal 2
npm run dev
```

## Demo Identities (No Password)

Sessions are stored per browser tab (`X-Eventfy-Session` in `sessionStorage` with HttpOnly cookie fallback), so two tabs can act as two separate authors simultaneously.

| Handle | Display Name | Notes |
| --- | --- | --- |
| `elara` | Elara Vance | Host of *The Lanterns of Saltmere*, *The Unbound Herbarium*, and private *The Salt-Vault Ledger* |
| `thorne` | Thorne Ironbark | Seated in *The Lanterns of Saltmere*; host of completed *Oath of the Broken Bridge* |
| `mira` | Mira Solis | Host of *Ash & Astrolabe*; co-author of *Oath of the Broken Bridge* |
| `rowan` | Rowan Ash | Newcomer with no seated characters yet |

Seeded private story invitation code for **The Salt-Vault Ledger** (`/stories/story-salt-vault`): `SALTVAULT-26`.

## Verification & Test Evidence

```sh
npm run typecheck   # 0 errors (strict TypeScript, app + node)
npm run lint        # 0 errors (1 fast-refresh warning in StoryPDF.tsx)
npm run build       # Production bundle built to dist/
npm test            # 19/19 API integration checks passed
npm run test:ui     # All 10 SPA routes, secret scan & seeded privacy passed
```

Covered flows in `scripts/test-api.mjs`:
- Health & image service off by default
- Isolated demo identities
- Create public & private stories
- Atomic join (host play allowed, duplicate character blocked `409`, capacity limit enforced `409`)
- Private story denial on direct links and export (`403`) + invite-code unlock
- Host-only start (`403` for non-host)
- Durable `clientActionId`, simulated `429` retry, and racing idempotency (one submission → one consequence)
- Persistence across server reload/restart
- Multi-player actions & peer-only karma (`400` on self-karma)
- Completion votes, host-only Finale generation, and read-only lock (`409`)
- Export whole transcript (`mode=full`) and narration only (`mode=narration`)
- Clone story into a fresh cast (`clonedFrom` preserved, empty cast)
- Confirmed restart (unconfirmed rejected `400`, confirmed preserves setup and cast)
- Archive story & leaderboard aggregation

## Supabase Release & Rollback

- **Self-contained dashboard release script:** `supabase/release/eventfy_v2.sql`
  - Runs inside one transaction with `SET LOCAL lock_timeout = '5s'` and `SET LOCAL statement_timeout = '60s'`.
  - Verifies expected v1 tables (`users`, `stories`, `characters`, `story_messages`, `karma_points`, `story_rounds`, `user_invites`), migration `0014`–`0020` columns, and v1 RPC functions; aborts if unexpected tables exist (wrong project), if v2 is already installed, or if data exceeds the small-DB safety limits (250,000 rows / 256 MB).
  - Creates restricted non-exposed schema `eventfy_backup_v1` with snapshots of all 7 public Eventfy tables plus policies, table grants, and routine privileges (no `auth.*` secrets copied), revoking `PUBLIC`, `anon`, and `authenticated`.
  - Verifies source vs backup row counts in the same transaction, applies the exact body of `supabase/migrations/0021_eventfy_v2.sql`, runs an `anon` `eventfy_read(NULL)` smoke check, and outputs final counts with distinctive marker `EVENTFY_V2_RELEASE_COMPLETE`.
- **Rollback companion:** `supabase/rollback/0021_restore_v1_writes.sql` (restores v1 write access while keeping private-story read policies and `eventfy_backup_v1` intact).
- **Local PGlite rehearsal:** `PGLITE_MODULE=<path-to-pglite> node scripts/test-release.mjs`
