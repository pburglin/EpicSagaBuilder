import { Layout } from '../components/Layout';

const SECTIONS = [
  {
    q: 'How does play work?',
    a: 'You write what your character tries to do. The narrator describes what happens next and leaves a fresh problem open for the table. You do not need to wait for everyone else to be online.',
  },
  {
    q: 'What if a move fails to send?',
    a: 'Your draft stays saved on your device and in the chapter view until it goes through. Hit Retry after reloading and it will only be recorded once.',
  },
  {
    q: 'How do private stories work?',
    a: 'Only the host, seated players, and guests with an invite code can open a private chronicle, even if someone shares the direct link.',
  },
  {
    q: 'How do karma votes work?',
    a: 'You can upvote or downvote another player’s move. Each new vote costs one point from your karma balance, flipping between up and down keeps that same cost, and removing your vote refunds it. You cannot vote on your own moves.',
  },
  {
    q: 'How does a story end?',
    a: 'Seated players can vote when they think the quest is done. The host makes the final call to write the ending and lock the book. You can also clone the setup for a new cast, archive it, or restart from chapter one with the same cast.',
  },
  {
    q: 'Can I keep a copy of a finished book?',
    a: 'Yes. Open the Export menu inside any chapter to download a PDF with either the full transcript or narration only.',
  },
];

export default function FAQ() {
  return (
    <Layout>
      <div className="max-w-reading mx-auto px-4 sm:px-6 py-12 space-y-8">
        <header className="space-y-2 border-b border-night-600/80 pb-5">
          <h1 className="font-display text-3xl sm:text-4xl text-parchment-50">Player Guide</h1>
          <p className="font-prose text-lg text-steel-300">
            How tables, turns, privacy, and finished books work.
          </p>
        </header>

        <div className="space-y-4">
          {SECTIONS.map((item) => (
            <section key={item.q} className="panel-watch p-6 space-y-2">
              <h2 className="font-display text-lg text-gold-400">{item.q}</h2>
              <p className="font-prose text-base leading-relaxed text-parchment-200">{item.a}</p>
            </section>
          ))}
        </div>
      </div>
    </Layout>
  );
}
