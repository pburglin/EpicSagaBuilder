# Eventfy product review · legacy baseline b0a276e

## Product promise

An author should remember the decision they made with friends and be able to hand someone the resulting book. The durable objects are a world, its cast, and the shared account of what happened. AI should keep the story moving, remember consequences and leave decisions open. A solo campaign should be playable before a friend joins.

## Journey map and review scenarios

| Person and goal | Evidence in the baseline | Review outcome to look for |
| --- | --- | --- |
| First-time reader choosing a world | Home, Stories, StoryDetails | Browse by premise and seats. Distinguish full from finished. Read a finished story without taking a seat. Keep filters for activity, originals, clones, mine and karma discoverable as the catalog grows. |
| Host preparing a table | CreateStory, llm-prompts, migrations 17–20 | Preview the hook and first scene. Edit suggestions before saving. Keep rules, art style and privacy under host control. Never disclose a private premise or invite through rankings. |
| Friend joining | AuthModal, invite-service, CreateCharacter, character-service | Preserve the destination through identification. Existing invite codes gate registration, a separate concept from private story entry. Test the last seat in two windows. Keep the losing player's draft. |
| Returning player | StorySession, session-manager, StoryConsole, supabase-realtime | Resume at the latest consequence. Distinguish an unsent draft from an accepted action waiting on narration. Refresh during a failure, then retry without a second action. Switch worlds and verify only current events appear. |
| Coauthor participating between turns | StoryMessage, karma-service, migrations for actions and scoring | See who acted. Reward another author, explain the one-point cost before voting and prevent self-votes. Leaving a story frees a seat while preserving attribution. |
| Host wrapping up | story-service, StorySession, StoryDetails | Confirm before destructive changes. A failed finale should leave the story recoverable. Restart retains the world, opening and cast. A clone has provenance but independent history. |
| Reader keeping a book | StoryPDF, speech, FallbackImage, Profile | Compare narration-only to complete export. Check long pages, Unicode, unavailable voices, disabled images, a broken cover, a portrait and failed scene art. |

## Decisions and release gates

1. Immediate narration follows submitAction. Rounds record contributions. A mandatory wait for every invited author would stall asynchronous play. Host-controlled completion clarifies a discrepancy with voting mentioned in FAQ.
2. Treat connected play as an ordered journal. The old player write, model request, narrator write and status updates can fail separately. Keep action identity across retries. Test reload and subscription cleanup against the regression fixed in b0a276e.
3. Rate limiting and subscription errors need distinct recovery guidance. A solid fallback handles failed downloads. A successful response containing the provider's advertisement requires a separate content policy. Keep third-party image prompts opt-in for private worlds.
4. Local identities exercise collaboration without real account access. Before production require genuine authenticated identity, server access checks, registration invite policy, migration rehearsal on synthetic copies of all 20 migrations, reconciliation of legacy IDs, archived cast, votes and clone links, and rollback. Retain current deployment through review. Rotate any previously browser-bundled provider key before enabling hosted narration.
5. Review on Safari desktop and narrow mobile. Verify keyboard and screen reader labels, no hidden composer, working back navigation, two independent identities, no external requests by default, and a recoverable local database. These are criteria, not test results.
