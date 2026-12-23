import { cloud } from '../lib/cloud';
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
        <div className="max-w-md mx-auto px-4 py-24 text-center space-y-5">
          <h1 className="font-display text-3xl text-parchment-50">Your desk</h1>
          <p className="font-prose text-lg text-steel-300">
            Sign in to see your characters and saved chronicles.
          </p>
          <button type="button" onClick={() => openAuthModal()} className="btn-amber">
            {cloud ? 'Sign in' : 'Choose a player'}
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
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-night-600/80">
          <div className="flex items-center gap-4">
            <FallbackImage alt={user.displayName} seed={user.handle} className="w-16 h-16 rounded-full" />
            <div>
              <h1 className="font-display text-3xl text-parchment-50">{user.displayName}</h1>
              <p className="text-xs text-steel-400 mt-0.5">
                {cloud ? 'Eventfy account' : user.isDemo ? 'Local demo player' : 'Local guest player'} ·{' '}
                <span className="text-gold-400">{user.karmaBalance} karma pts</span>
              </p>
            </div>
          </div>
          <button type="button" onClick={() => openAuthModal()} className="btn-watch !text-xs">
            Switch player
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => void handleSave(e)} className="panel-watch p-6 space-y-4">
            <h2 className="font-display text-lg text-parchment-50">Settings</h2>
            <div>
              <label htmlFor="prof-name" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Display name</label>
              <input id="prof-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100 focus:border-gold-500" />
            </div>
            <div>
              <label htmlFor="prof-bio" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Short note</label>
              <textarea id="prof-bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3 py-2 bg-night-950 border border-night-600 text-sm text-parchment-100 focus:border-gold-500" />
            </div>
            <label className="flex items-center gap-3 min-h-[40px] text-sm text-parchment-200 cursor-pointer">
              <input type="checkbox" checked={user.showImages} onChange={(e) => void updatePreferences({ showImages: e.target.checked })} className="accent-gold-500 h-4 w-4" />
              Show artwork
            </label>
            <label className="flex items-center gap-3 min-h-[40px] text-sm text-parchment-200 cursor-pointer">
              <input type="checkbox" checked={user.enableAudioNarration} onChange={(e) => void updatePreferences({ enableAudioNarration: e.target.checked })} className="accent-gold-500 h-4 w-4" />
              Read aloud preference
            </label>
            <button type="submit" className="btn-amber w-full">
              {saved ? 'Saved' : 'Save changes'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-6">
            <section className="space-y-3">
              <h2 className="font-display text-lg text-parchment-50">Your chronicles</h2>
              {stories.length === 0 ? (
                <p className="panel-watch p-6 text-sm text-steel-400">You have not joined or hosted a story yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {stories.map((story) => (
                    <StoryCard key={story.id} story={story} compact showCover={user.showImages} />
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-lg text-parchment-50">Your characters</h2>
              {characters.length === 0 ? (
                <p className="text-sm text-steel-400">No characters yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {characters.map((c) => (
                    <div key={c.id} className="panel-watch p-3.5 flex items-center gap-3">
                      <FallbackImage src={c.portraitUrl} alt={c.name} seed={c.portraitSeed} className="w-10 h-10 rounded-full" />
                      <div className="min-w-0">
                        <p className="font-display text-sm text-parchment-100 truncate">{c.name}</p>
                        <p className="text-xs text-gold-400/90">{c.ancestry} {c.roleClass}</p>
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
