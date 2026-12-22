# Eventfy v2 — Collaborative Literary Adventures

Complete rewrite of Eventfy on branch `rewrite/eventfy-v2`, preserving the core collaborative fantasy novel loop, all ten routes, and the contracts established in migrations 14–20 (kept in `supabase/migrations/` for reference).

## Architecture

- **Frontend**: React 19, strict TypeScript, Vite 8, Tailwind CSS, React Router 7, `@react-pdf/renderer`, Lucide icons.
- **Visual Direction**: Engraved open-book Eventfy mark, deep ink green navigation (`#142822`), warm ivory pages (`#faf6ee`), copper accents (`#b46a3c`), editorial serif typography, centered `65ch` reading measure, original layered SVG hero landscape with tiny traveler, distinct SVG illustrated cover art per story, and deterministic hash-to-solid-colour fallbacks under every image and portrait.
- **Local Loopback Server (`server/`)**: Node HTTP server strictly bound to `127.0.0.1` (refuses non-loopback `HOST`).
  - Atomic JSON file persistence in ignored `data/eventfy-store.json` (`DATA_DIR` configurable).
  - Scoped Server-Sent Events (`/api/stories/:id/events`) cleaned up on navigation.
  - Server-enforced privacy, capacity limits, duplicate-character guard, host-only controls, completion votes, peer-only karma, and idempotent `clientActionId` action processing (survives reload, double-click, racing clients, and retry after `429`).
- **Narrator Engine (`server/narrator.mjs`)**:
  - Context-aware **offline literary narrator** enabled by default (no credentials required).
  - Optional server-only **Mistral Small** integration (`MISTRAL_API_KEY`, timeout + single retry on transient 5xx/timeout; **does not** retry `429` immediately, honoring `Retry-After` cooldown and falling back directly to the offline narrator).
  - `IMAGE_SERVICE_ENABLED` is currently a **health-endpoint flag only** (strictly `false` by default; no external image generation provider is implemented in this local build). All story covers use local procedural SVG illustrations and portraits use hashed solid-color monogram fallbacks.
  - Zero secrets in client assets.

## Launch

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

## Auth & Data Migration Gaps for Future Production Release

1. **Authentication**: Local demo sign-in and guest tokens must be replaced with verified authentication (e.g. Supabase Auth / OAuth / magic link with signed HttpOnly session cookies and CSRF protection).
2. **Database & RLS**: Migrate JSON file store (`server/store.mjs`) to PostgreSQL applying migrations 14–20 with Row Level Security enforcing privacy, ownership, invite redemption, capacity constraints, and idempotency keys (`UNIQUE (story_id, client_action_id)`).
3. **Realtime**: Replace in-memory SSE `Map` with horizontally scalable pub/sub (Supabase Realtime or Redis Streams) so multiple server instances stay synchronized.
4. **Rate Limiting & Abuse Controls**: Add persistent per-user/IP rate limiting for action submissions, story creation, and optional Mistral Small calls.
5. **Account / Story Invite Migration**: Legacy `user_invites` table tracks account signup invites; this rewrite uses story-scoped invite codes for private tales. Both models should be unified during production migration.
6. **Optional Media**: Image generation remains disabled by default; any future provider must run strictly server-side with content moderation and object storage.
