import { Link } from 'react-router-dom';
import { EventfyMark } from './EventfyMark';

export function Footer() {
  return (
    <footer className="border-t border-ivory-300 bg-ivory-200/70 text-ink-600 mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
        <div className="flex items-center gap-2.5 text-forest-900">
          <EventfyMark className="h-5 w-5" />
          <span className="font-editorial font-semibold">Eventfy</span>
          <span className="text-ink-500 text-xs">Local literary preview</span>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-5">
          <Link to="/stories" className="hover:text-forest-900 transition-colors">Shelf</Link>
          <Link to="/leaderboard" className="hover:text-forest-900 transition-colors">Rankings</Link>
          <Link to="/faq" className="hover:text-forest-900 transition-colors">Help &amp; FAQ</Link>
          <Link to="/terms" className="hover:text-forest-900 transition-colors">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
