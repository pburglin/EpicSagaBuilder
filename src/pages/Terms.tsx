import { cloud } from '../lib/cloud';
import { Layout } from '../components/Layout';

export default function Terms() {
  return (
    <Layout>
      <div className="max-w-reading mx-auto px-4 sm:px-6 py-12 space-y-6">
        <header className="border-b border-night-600/80 pb-5">
          <h1 className="font-display text-3xl sm:text-4xl text-parchment-50">Terms{!cloud && ' & Local Demo Notice'}</h1>
        </header>
        <div className="space-y-4 font-prose text-lg leading-relaxed text-parchment-200">
          {cloud ? <>
            <p>Eventfy stores accounts and adventures in Supabase. Public adventures are visible to anyone. Private adventures are shared with the host, seated players and invited readers.</p>
            <p>Story context and moves are sent to the configured narrator. Viewing generated artwork sends public scene excerpts to Pollinations. You can disable artwork in your profile.</p>
          </> : <>
          <p>
            This copy of Eventfy runs strictly on your own machine as a local demo. All stories,
            characters, invites, votes, and demo players stay in a local folder ignored by git.
          </p>
          <p>
            Demo players need no password, and each browser tab keeps its own separate sign-in so
            you can test multiplayer scenes side by side.
          </p>
          <p>
            No analytics, ads, remote fonts, or external logins are loaded. Moving to a public host
            later will require real account sign-in and moving local records into a shared database.
          </p>
          </>}
        </div>
      </div>
    </Layout>
  );
}
