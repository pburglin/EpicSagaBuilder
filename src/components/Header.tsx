import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, LogOut, User as UserIcon } from 'lucide-react';
import { EventfyMark } from './EventfyMark';
import { useAuth } from '../contexts/AuthContext';

export function Header() {
  const { user, openAuthModal, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  const links = [
    { to: '/stories', label: 'Adventures' },
    { to: '/stories/new', label: 'New Chronicle' },
    { to: '/leaderboard', label: 'Rankings' },
    { to: '/faq', label: 'Guide' },
  ];

  const isActive = (to: string) =>
    to === '/stories' ? location.pathname === '/stories' : location.pathname.startsWith(to);

  return (
    <header className="sticky top-0 z-40 bg-night-950/88 backdrop-blur-md border-b border-night-600/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-parchment-50 hover:text-gold-300 transition-colors shrink-0 min-h-[44px]"
        >
          <EventfyMark className="h-8 w-8" />
          <span className="font-display text-lg tracking-[0.18em] font-semibold">EVENTFY</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              data-active={isActive(link.to) ? 'true' : 'false'}
              className="nav-link-watch"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm text-parchment-100 hover:text-gold-300 transition-colors"
              >
                <UserIcon className="h-4 w-4 text-gold-500" />
                <span className="max-w-[140px] truncate">{user.displayName}</span>
                {user.isDemo && (
                  <span className="text-[11px] tracking-wider text-gold-400/90 border-l border-night-500 pl-2">
                    Demo
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="min-h-[44px] px-2.5 text-xs tracking-wider uppercase text-steel-400 hover:text-gold-300 transition-colors"
              >
                Switch
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Sign out"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-steel-400 hover:text-parchment-100 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="btn-watch !min-h-[38px] !py-1.5 !px-4 !text-xs tracking-wider uppercase"
            >
              Sign in
            </button>
          )}
        </div>

        <button
          type="button"
          className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-parchment-100 hover:text-gold-400"
          aria-expanded={menuOpen}
          aria-label="Toggle navigation menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-night-600/80 bg-night-950 px-4 py-4 space-y-2">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={() => setMenuOpen(false)}
              className={`flex items-center min-h-[44px] px-3 text-sm tracking-wide border-l-2 transition-colors ${
                isActive(link.to)
                  ? 'border-gold-500 text-parchment-50 bg-night-850'
                  : 'border-transparent text-steel-300 hover:text-parchment-100'
              }`}
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-3 border-t border-night-700 space-y-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between min-h-[44px] px-3 text-sm text-parchment-100 bg-night-850 border border-night-600"
                >
                  <span>{user.displayName}</span>
                  {user.isDemo && <span className="text-xs text-gold-400">Demo</span>}
                </Link>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      openAuthModal();
                    }}
                    className="btn-watch !text-xs"
                  >
                    Switch player
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOut();
                    }}
                    className="btn-watch !text-xs !border-night-600"
                  >
                    Sign out
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openAuthModal();
                }}
                className="btn-amber w-full"
              >
                Choose a player
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
