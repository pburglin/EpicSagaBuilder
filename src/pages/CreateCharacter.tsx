import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { Layout } from '../components/Layout';
import { FallbackImage } from '../components/FallbackImage';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Story } from '../types';

export default function CreateCharacter() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, openAuthModal } = useAuth();

  const [story, setStory] = useState<Story | null>(null);
  const [name, setName] = useState('');
  const [ancestry, setAncestry] = useState('Human');
  const [roleClass, setRoleClass] = useState('Scholar');
  const [portraitUrl, setPortraitUrl] = useState('');
  const [abilities, setAbilities] = useState('');
  const [motivation, setMotivation] = useState('');
  const [busy, setBusy] = useState(false);
  const [privateLocked, setPrivateLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setPrivateLocked(false);
    setError(null);
    api
      .getStory(id)
      .then((res) => {
        setStory(res.story);
        if (res.story.allowedAncestries.length) setAncestry(res.story.allowedAncestries[0]);
        if (res.story.allowedClasses.length) setRoleClass(res.story.allowedClasses[0]);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403 && err.code === 'PRIVATE_STORY') {
          setPrivateLocked(true);
        } else {
          setError(err instanceof Error ? err.message : 'Could not load this adventure.');
        }
      });
  }, [id, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    if (!user) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createCharacter(id, {
        name,
        ancestry,
        roleClass,
        portraitUrl,
        abilities,
        motivation,
      });
      navigate(`/stories/${id}/session`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join this table.');
    } finally {
      setBusy(false);
    }
  };

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center space-y-5">
          <div className="mx-auto w-12 h-12 rounded-full border border-gold-500/50 bg-night-900 text-gold-400 flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl text-parchment-50">By invitation only</h1>
          <p className="text-sm text-steel-300">Enter your invite code on the adventure page before making a character.</p>
          <Link to={`/stories/${id}`} className="btn-amber">Enter invite code</Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link to={id ? `/stories/${id}` : '/stories'} className="inline-flex items-center gap-1.5 text-xs tracking-wider uppercase text-steel-300 hover:text-gold-300 min-h-[44px]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to adventure
        </Link>

        <div className="border-b border-night-600/80 pb-4">
          <h1 className="font-display text-3xl sm:text-4xl text-parchment-50">Character sheet</h1>
          {story && (
            <p className="font-prose text-lg text-steel-300 mt-1">
              Joining <span className="text-parchment-100">{story.title}</span> ({story.characterCount}/{story.maxPlayers} seated)
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="panel-watch p-6 sm:p-8 space-y-5">
          {error && (
            <div role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-500/40 px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4 pb-5 border-b border-night-600/80">
            <FallbackImage src={portraitUrl} alt={name || 'Character'} seed={`${name}-${ancestry}-${roleClass}`} className="w-16 h-16 rounded-full" />
            <div className="flex-1 min-w-0">
              <label htmlFor="char-portrait" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">
                Portrait URL (optional)
              </label>
              <input
                id="char-portrait"
                type="url"
                value={portraitUrl}
                onChange={(e) => setPortraitUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="char-name" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">Name</label>
            <input id="char-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alistair Quay" required minLength={2} maxLength={60} className="w-full min-h-[44px] px-3.5 bg-night-950 border border-night-600 font-display text-base text-parchment-100 focus:border-gold-500" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="char-ancestry" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">Ancestry</label>
              <select id="char-ancestry" value={ancestry} onChange={(e) => setAncestry(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100 focus:border-gold-500">
                {(story?.allowedAncestries || ['Human', 'Elf', 'Dwarf', 'Halfling', 'Gnome']).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="char-class" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">Role</label>
              <select id="char-class" value={roleClass} onChange={(e) => setRoleClass(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100 focus:border-gold-500">
                {(story?.allowedClasses || ['Scholar', 'Ranger', 'Warden', 'Envoy', 'Artisan']).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="char-abilities" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">Skills &amp; keepsakes</label>
            <input id="char-abilities" type="text" value={abilities} onChange={(e) => setAbilities(e.target.value)} placeholder="Compass reading, lock-wires, brass lantern" className="w-full min-h-[44px] px-3.5 bg-night-950 border border-night-600 text-sm text-parchment-100 placeholder:text-steel-500 focus:border-gold-500" />
          </div>

          <div>
            <label htmlFor="char-motivation" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">Why are you here?</label>
            <textarea id="char-motivation" value={motivation} onChange={(e) => setMotivation(e.target.value)} placeholder="What drives them into the dark?" rows={2} className="w-full px-3.5 py-2.5 bg-night-950 border border-night-600 font-prose text-base text-parchment-100 placeholder:text-steel-500 focus:border-gold-500" />
          </div>

          <div className="pt-2 flex justify-end">
            <button type="submit" disabled={busy} className="btn-amber">
              {busy ? 'Taking seat…' : 'Take seat'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
