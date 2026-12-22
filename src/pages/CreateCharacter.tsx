import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, UserPlus } from 'lucide-react';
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
          setError(err instanceof Error ? err.message : 'Unable to load story');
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
      setError(err instanceof Error ? err.message : 'Unable to join story');
    } finally {
      setBusy(false);
    }
  };

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
          <Lock className="h-8 w-8 text-copper-600 mx-auto" />
          <h1 className="font-editorial text-2xl text-forest-900">Private Chronicle</h1>
          <p className="text-sm text-ink-600">
            This story is private. Enter your invitation code on the story details page before creating a character.
          </p>
          <Link to={`/stories/${id}`} className="inline-block px-4 py-2 rounded bg-forest-900 text-ivory-50 text-sm">
            Enter invite code
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link to={id ? `/stories/${id}` : '/stories'} className="inline-flex items-center gap-1.5 text-sm text-ink-600 hover:text-forest-900">
          <ArrowLeft className="h-4 w-4" /> Back to story
        </Link>

        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
            Create your character
          </h1>
          {story && (
            <p className="text-sm text-ink-600 mt-1">
              Joining <strong className="text-ink-900">{story.title}</strong> ({story.characterCount}/{story.maxPlayers} seats filled).
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="bg-ivory-50 border border-ivory-300 rounded-md p-6 sm:p-8 space-y-5">
          {error && (
            <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4 pb-4 border-b border-ivory-200">
            <FallbackImage
              src={portraitUrl}
              alt={name || 'Character Portrait'}
              seed={`${name}-${ancestry}-${roleClass}`}
              className="w-16 h-16 rounded-full"
            />
            <div className="flex-1 min-w-0">
              <label htmlFor="char-portrait" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                Portrait URL (optional — hashed color monogram fallback)
              </label>
              <input
                id="char-portrait"
                type="url"
                value={portraitUrl}
                onChange={(e) => setPortraitUrl(e.target.value)}
                placeholder="https://... (optional)"
                className="w-full px-3 py-1.5 rounded border border-ivory-400 bg-white text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="char-name" className="block text-sm font-medium text-ink-800 mb-1.5">
              Character Name
            </label>
            <input
              id="char-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alistair Quay"
              required
              minLength={2}
              maxLength={60}
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm font-editorial text-base"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="char-ancestry" className="block text-sm font-medium text-ink-800 mb-1.5">
                Ancestry
              </label>
              <select
                id="char-ancestry"
                value={ancestry}
                onChange={(e) => setAncestry(e.target.value)}
                className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
              >
                {(story?.allowedAncestries || ['Human', 'Elf', 'Dwarf', 'Halfling', 'Gnome']).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="char-class" className="block text-sm font-medium text-ink-800 mb-1.5">
                Class / Role
              </label>
              <select
                id="char-class"
                value={roleClass}
                onChange={(e) => setRoleClass(e.target.value)}
                className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
              >
                {(story?.allowedClasses || ['Scholar', 'Ranger', 'Warden', 'Envoy', 'Artisan']).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="char-abilities" className="block text-sm font-medium text-ink-800 mb-1.5">
              Notable Abilities &amp; Keepsakes
            </label>
            <input
              id="char-abilities"
              type="text"
              value={abilities}
              onChange={(e) => setAbilities(e.target.value)}
              placeholder="e.g. Compass reading, lock-wires, quiet patience"
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm"
            />
          </div>

          <div>
            <label htmlFor="char-motivation" className="block text-sm font-medium text-ink-800 mb-1.5">
              Motivation
            </label>
            <textarea
              id="char-motivation"
              value={motivation}
              onChange={(e) => setMotivation(e.target.value)}
              placeholder="Why did they step into this story?"
              rows={2}
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-sm font-medium disabled:opacity-60 transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              {busy ? 'Taking seat…' : 'Take seat & enter story'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
