import { Layout } from '../components/Layout';

export default function Terms() {
  return (
    <Layout>
      <div className="max-w-reading mx-auto px-4 sm:px-6 py-12 space-y-6">
        <header className="border-b border-ivory-300 pb-5">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
            Terms &amp; Local Preview Notice
          </h1>
        </header>
        <div className="space-y-4 text-sm leading-relaxed text-ink-700">
          <p>
            This build of <strong>Eventfy</strong> runs strictly as a loopback-only local preview.
            All stories, characters, demo identities, invites, karma votes, and pending actions are
            stored locally in the repository’s ignored <code>data/</code> directory.
          </p>
          <p>
            No external credentials, production databases, analytics trackers, or advertising scripts
            are loaded in this rewrite. Demo accounts require no password and are isolated per browser
            tab for straightforward multiplayer review.
          </p>
          <p>
            Future production release requires replacing local session tokens with verified
            authentication (such as Supabase Auth with secure HttpOnly cookies), enabling Postgres
            Row Level Security policies derived from migrations 14–20, and migrating local JSON
            records cleanly into relational tables.
          </p>
        </div>
      </div>
    </Layout>
  );
}
