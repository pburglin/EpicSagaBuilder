import { useState } from 'react';
import { X, Feather, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FallbackImage } from './FallbackImage';

export function AuthModal() {
  const { authModalOpen, closeAuthModal, demoAccounts, signInDemo, signInGuest, user } = useAuth();
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const handleDemo = async (handle: string) => {
    setBusy(true);
    setError(null);
    try {
      await signInDemo(handle);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInGuest(guestName);
      setGuestName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create local author');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-lg bg-ivory-50 border border-ivory-300 rounded-lg shadow-xl overflow-hidden">
        <div className="bg-forest-900 text-ivory-50 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 id="auth-modal-title" className="font-editorial text-xl font-semibold">
              Choose a local author
            </h2>
            <p className="text-xs text-ivory-200 mt-0.5">
              Demo identities are isolated per browser tab for local multiplayer testing.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded text-ivory-200 hover:text-ivory-50 hover:bg-forest-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <p className="text-xs uppercase tracking-wider text-ink-500 font-medium mb-2.5">
              Clearly Marked Demo Accounts (no password)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {demoAccounts.map((acc) => {
                const current = user?.id === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDemo(acc.handle)}
                    className={`text-left p-3 rounded border transition-colors flex items-start gap-3 ${
                      current
                        ? 'border-copper-500 bg-copper-100/60'
                        : 'border-ivory-300 bg-ivory-100 hover:border-forest-700 hover:bg-ivory-200/70'
                    }`}
                  >
                    <FallbackImage
                      alt={acc.displayName}
                      seed={acc.handle}
                      className="w-9 h-9 rounded-full mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-sm text-ink-900 truncate">{acc.displayName}</span>
                        {current && <UserCheck className="h-3.5 w-3.5 text-copper-600 shrink-0" />}
                      </div>
                      <div className="text-xs text-ink-500">@{acc.handle} · Demo</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ornament-divider text-xs font-editorial italic">or write as someone new</div>

          <form onSubmit={(e) => void handleGuest(e)} className="space-y-3">
            <label htmlFor="guest-name" className="block text-sm font-medium text-ink-700">
              Create a fresh local guest author
            </label>
            <div className="flex gap-2">
              <input
                id="guest-name"
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Julian Mercer"
                minLength={2}
                maxLength={50}
                required
                className="flex-1 min-w-0 px-3 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900 placeholder:text-ink-400"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium shrink-0 disabled:opacity-60"
              >
                <Feather className="h-3.5 w-3.5 text-copper-400" />
                Enter
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
