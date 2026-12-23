import { cloud } from '../lib/cloud';
import { Link } from 'react-router-dom';
import { EventfyMark } from './EventfyMark';

export function Footer() {
  return (
    <footer className="border-t border-night-700/80 bg-night-950 text-steel-400">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs tracking-wide">
        <div className="flex items-center gap-2.5 text-parchment-200">
          <EventfyMark className="h-5 w-5" />
          <span className="font-display tracking-[0.16em] text-sm">EVENTFY</span>
          {!cloud && <span className="text-steel-400 border-l border-night-600 pl-2.5">Local demo build</span>}
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-6">
          <Link to="/stories" className="hover:text-gold-300 transition-colors min-h-[44px] inline-flex items-center">
            Adventures
          </Link>
          <Link to="/leaderboard" className="hover:text-gold-300 transition-colors min-h-[44px] inline-flex items-center">
            Rankings
          </Link>
          <Link to="/faq" className="hover:text-gold-300 transition-colors min-h-[44px] inline-flex items-center">
            Guide
          </Link>
          <Link to="/terms" className="hover:text-gold-300 transition-colors min-h-[44px] inline-flex items-center">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
