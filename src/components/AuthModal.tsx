import { cloud, inviteMode } from '../lib/cloud';
import { useState } from 'react';
import { X, Check } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FallbackImage } from './FallbackImage';
import { EventfyMark } from './EventfyMark';

export function AuthModal() {
  const { authModalOpen, closeAuthModal, demoAccounts, signInEmail, signInDemo, signInGuest, user } = useAuth();
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [register,setRegister] = useState(false);
  const field = 'w-full p-3 border border-night-600 bg-night-950 text-parchment-100';
  if (!authModalOpen) return null;

  const handleDemo = async (handle: string) => {
    setBusy(true);
    setError(null);
    try {
      await signInDemo(handle);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in.');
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
      setError(err instanceof Error ? err.message : 'Could not create player.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-night-950/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-xl bg-night-900 border border-gold-500/35 shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-night-600/80 flex items-start justify-between gap-4 bg-night-950/70">
          <div className="flex items-center gap-3">
            <EventfyMark className="h-8 w-8 shrink-0" />
            <div>
              <h2 id="auth-modal-title" className="font-display text-xl tracking-wide text-parchment-50">
                Take your seat
              </h2>
              <p className="text-xs text-steel-400 mt-0.5">
                {cloud ? 'Use your Eventfy account.' : 'Pick a local demo player. Each browser tab keeps its own seat.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in dialog"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-steel-400 hover:text-parchment-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {error && (
            <div role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-500/40 px-3.5 py-2.5">
              {error}
            </div>
          )}

          {cloud ? (
            <form className="space-y-4" onSubmit={async e=>{
              e.preventDefault();
              const form=new FormData(e.currentTarget);
              setBusy(true);
              setError(null);
              try {
                await signInEmail(String(form.get('email')).trim(),String(form.get('password')),register,String(form.get('code')||'').trim());
              } catch(err) {
                setError(err instanceof Error?err.message:'Sign-in failed.');
              } finally {setBusy(false);}
            }}>
              <label className="block">Email<input className={field} name="email" type="email" autoComplete="email" required /></label>
              <label className="block">Password<input className={field} name="password" type="password" autoComplete={register?'new-password':'current-password'} required /></label>
              {register && inviteMode!=='none' && <label className="block">Account invite code<input className={field} name="code" required /></label>}
              <button className="btn-amber w-full" disabled={busy}>{register?'Create account':'Sign in'}</button>
              <button className="text-gold-400" type="button" disabled={busy} onClick={()=>{setRegister(!register);setError(null);}}>
                {register?'Already registered? Sign in':'Create an account'}
              </button>
            </form>
          ) : <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {demoAccounts.map((acc) => {
              const current = user?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDemo(acc.handle)}
                  className={`text-left p-3.5 min-h-[68px] border transition-colors flex items-center gap-3 ${
                    current
                      ? 'border-gold-500 bg-night-800'
                      : 'border-night-600 bg-night-950/60 hover:border-gold-500/60 hover:bg-night-850'
                  }`}
                >
                  <FallbackImage alt={acc.displayName} seed={acc.handle} className="w-10 h-10 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-parchment-100 truncate">{acc.displayName}</span>
                      {current && <Check className="h-4 w-4 text-gold-400 shrink-0" />}
                    </div>
                    <div className="text-xs text-steel-400 mt-0.5">Demo player</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="chapter-rule text-xs font-prose italic text-gold-400/90">
            or enter as someone new
          </div>

          <form onSubmit={(e) => void handleGuest(e)} className="space-y-3">
            <label htmlFor="guest-name" className="block text-sm text-parchment-200">
              New local player name
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="guest-name"
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Julian Mercer"
                minLength={2}
                maxLength={50}
                required
                className="flex-1 min-w-0 min-h-[44px] px-3.5 bg-night-950 border border-night-600 text-sm text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
              />
              <button type="submit" disabled={busy} className="btn-amber shrink-0">
                Enter
              </button>
            </div>
          </form>
          </>}
        </div>
      </div>
    </div>
  );
}
