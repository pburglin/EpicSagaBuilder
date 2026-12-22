import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, User as UserIcon, LogOut, Feather } from 'lucide-react';
import { EventfyMark } from './EventfyMark';
import { useAuth } from '../contexts/AuthContext';

export function Header() {
  const { user, openAuthModal, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  const links = [
    { to: '/stories', label: 'Shelf' },
    { to: '/stories/new', label: 'New Story' },
    { to: '/leaderboard', label: 'Rankings' },
    { to: '/faq', label: 'Help' },
  ];

  const isActive = (to: string) =>
    to === '/stories' ? location.pathname === '/stories' : location.pathname.startsWith(to);

  return (
    <header className="sticky top-0 z-40 bg-forest-900 text-ivory-100 border-b border-forest-700/70">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 text-ivory-50 hover:text-copper-400 transition-colors shrink-0">
          <EventfyMark className="h-7 w-7 text-ivory-50" />
          <span className="font-editorial text-xl tracking-wide font-semibold">Eventfy</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`px-3 py-1.5 rounded text-sm transition-colors ${
                isActive(link.to)
                  ? 'bg-forest-800 text-copper-400 font-medium'
                  : 'text-ivory-200 hover:text-ivory-50 hover:bg-forest-800/70'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          {user ? (
            <>
              <Link
                to="/profile"
                className="flex items-center gap-2 px-3 py-1.5 rounded border border-forest-700 bg-forest-800/70 hover:bg-forest-800 text-sm text-ivory-100 transition-colors"
              >
                <UserIcon className="h-3.5 w-3.5 text-copper-400" />
                <span className="max-w-[140px] truncate">{user.displayName}</span>
                {user.isDemo && (
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-copper-600/30 text-copper-100">
                    Demo
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={openAuthModal}
                className="text-xs text-ivory-300 hover:text-copper-400 px-2 py-1 transition-colors"
                title="Switch local identity"
              >
                Switch
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Sign out"
                className="p-1.5 rounded text-ivory-300 hover:text-ivory-50 hover:bg-forest-800 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-sm font-medium transition-colors"
            >
              <Feather className="h-3.5 w-3.5" />
              Sign in
            </button>
          )}
        </div>

        <button
          type="button"
          className="md:hidden p-2 rounded text-ivory-100 hover:bg-forest-800"
          aria-expanded={menuOpen}
          aria-label="Toggle navigation menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-forest-700 bg-forest-900 px-4 py-3 space-y-2">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={() => setMenuOpen(false)}
              className={`block px-3 py-2 rounded text-sm ${
                isActive(link.to)
                  ? 'bg-forest-800 text-copper-400 font-medium'
                  : 'text-ivory-100 hover:bg-forest-800'
              }`}
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-forest-700 flex flex-col gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="px-3 py-2 rounded bg-forest-800 text-sm text-ivory-100 flex items-center justify-between"
                >
                  <span>{user.displayName}</span>
                  {user.isDemo && <span className="text-[10px] uppercase tracking-wider text-copper-400">Demo</span>}
                </Link>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      openAuthModal();
                    }}
                    className="flex-1 py-2 rounded border border-forest-600 text-xs text-ivory-100"
                  >
                    Switch identity
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOut();
                    }}
                    className="flex-1 py-2 rounded border border-forest-600 text-xs text-ivory-200"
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
                className="w-full py-2 rounded bg-copper-500 text-ivory-50 text-sm font-medium"
              >
                Sign in with demo account
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
