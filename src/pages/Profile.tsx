import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { FallbackImage } from '../components/FallbackImage';
import { StoryCard } from '../components/StoryCard';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import type { Character, Story } from '../types';

export default function Profile() {
  const { user, openAuthModal, updatePreferences } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [stories, setStories] = useState<Story[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setBio(user.bio);
    api
      .getMyLibrary()
      .then((res) => {
        setStories(res.stories);
        setCharacters(res.characters);
      })
      .catch(() => {
        setStories([]);
        setCharacters([]);
      });
  }, [user]);

  if (!user) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
          <h1 className="font-editorial text-3xl text-forest-900">Author Desk</h1>
          <p className="text-sm text-ink-600">
            Choose a local demo account or create a guest author to track your stories and preferences.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="px-5 py-2.5 rounded bg-forest-900 text-ivory-50 text-sm font-medium"
          >
            Sign in
          </button>
        </div>
      </Layout>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await updatePreferences({ displayName, bio });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ivory-300 pb-5">
          <div className="flex items-center gap-4">
            <FallbackImage alt={user.displayName} seed={user.handle} className="w-14 h-14 rounded-full" />
            <div>
              <h1 className="font-editorial text-3xl font-semibold text-forest-900">{user.displayName}</h1>
              <p className="text-xs text-ink-500">
                @{user.handle} {user.isDemo ? '· Local demo identity' : '· Local guest author'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className="px-3.5 py-2 rounded border border-ivory-400 bg-ivory-50 hover:border-forest-700 text-xs font-medium text-ink-800"
          >
            Switch identity
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => void handleSave(e)} className="bg-ivory-50 border border-ivory-300 rounded-md p-5 space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-forest-900">Preferences</h2>
            <div>
              <label htmlFor="prof-name" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                Display Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-bio" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                Author Note
              </label>
              <textarea
                id="prof-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm text-ink-800 cursor-pointer">
              <input
                type="checkbox"
                checked={user.showImages}
                onChange={(e) => void updatePreferences({ showImages: e.target.checked })}
                className="accent-forest-900"
              />
              Show illustrated covers
            </label>
            <label className="flex items-center gap-2.5 text-sm text-ink-800 cursor-pointer">
              <input
                type="checkbox"
                checked={user.enableAudioNarration}
                onChange={(e) => void updatePreferences({ enableAudioNarration: e.target.checked })}
                className="accent-forest-900"
              />
              Enable read-aloud preference
            </label>
            <button
              type="submit"
              className="w-full py-2 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium"
            >
              {saved ? 'Saved' : 'Save profile'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-6">
            <section className="space-y-3">
              <h2 className="font-editorial text-xl font-semibold text-forest-900">Your Stories</h2>
              {stories.length === 0 ? (
                <p className="text-sm text-ink-500 bg-ivory-50 border border-ivory-300 rounded-md p-6">
                  You have not joined or hosted a story yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {stories.map((story) => (
                    <StoryCard key={story.id} story={story} showCover={user.showImages} />
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-editorial text-xl font-semibold text-forest-900">Your Characters</h2>
              {characters.length === 0 ? (
                <p className="text-sm text-ink-500">No characters created yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {characters.map((c) => (
                    <div key={c.id} className="p-3 rounded border border-ivory-300 bg-ivory-50 flex items-center gap-3">
                      <FallbackImage src={c.portraitUrl} alt={c.name} seed={c.portraitSeed} className="w-10 h-10 rounded-full" />
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-ink-900 truncate">{c.name}</p>
                        <p className="text-xs text-copper-700">{c.ancestry} {c.roleClass}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </Layout>
  );
}
