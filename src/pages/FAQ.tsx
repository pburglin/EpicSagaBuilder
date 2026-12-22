import { Layout } from '../components/Layout';

const SECTIONS = [
  {
    q: 'What is Eventfy?',
    a: 'Eventfy is a collaborative fantasy novel. Players own their characters’ intentions while an attentive narrator owns continuity, consequences, and a fresh hook for whoever writes next.',
  },
  {
    q: 'How do turns and asynchronous play work?',
    a: 'Friends do not need to sit in the same room at the same minute. Whenever you visit your story, you can write your character’s next action immediately. Each submission uses a durable ID so a page reload, double-click, or retry after a busy response (HTTP 429) produces only one consequence.',
  },
  {
    q: 'How do private stories and invitations work?',
    a: 'Private stories are blocked by the local server—even on direct links—unless you are the host, a seated author, or enter a valid invitation code.',
  },
  {
    q: 'How do completion votes and host controls work?',
    a: 'Seated participants can vote to conclude a story when its quest reaches a natural ending. For this review build, the host holds final control to trigger the generated Finale (making the book read-only), clone the setup for a fresh cast, archive the book, or confirm a restart that preserves the original cast.',
  },
  {
    q: 'Can I keep a finished story as a book?',
    a: 'Yes. Inside the reading view, use Export to download a formatted PDF containing either the whole transcript (actions and narration) or narration only.',
  },
  {
    q: 'How does the offline narrator work?',
    a: 'By default, Eventfy runs a context-aware offline literary narrator on the loopback server so every journey works without API keys or external credentials. An optional server-only Mistral Small integration can be configured via environment variables without ever exposing secrets to the browser.',
  },
];

export default function FAQ() {
  return (
    <Layout>
      <div className="max-w-reading mx-auto px-4 sm:px-6 py-12 space-y-8">
        <header className="space-y-2 border-b border-ivory-300 pb-5">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
            Help &amp; Frequently Asked Questions
          </h1>
          <p className="text-sm text-ink-600">
            Everything you need to start a chronicle, seat your cast, and export a finished book.
          </p>
        </header>

        <div className="space-y-5">
          {SECTIONS.map((item) => (
            <section key={item.q} className="bg-ivory-50 border border-ivory-300 rounded-md p-5 space-y-2">
              <h2 className="font-editorial text-xl font-semibold text-forest-900">{item.q}</h2>
              <p className="text-sm leading-relaxed text-ink-700">{item.a}</p>
            </section>
          ))}
        </div>
      </div>
    </Layout>
  );
}
