import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';

const INSPIRATIONS = [
  {
    title: 'The Bell-Foundry Covenant',
    premise:
      'Every bronze bell cast in the valley rings one note lower than intended. Now the cathedral bell is silent, and three guilds blame each other.',
    mainQuest:
      'Find who cracked the master mold and ring the solstice chime before dawn.',
    openingScene:
      'Coal smoke hangs between the brick arches. A pale hairline crack splits the rim of the cooling bell.',
    tone: 'Civic Mystery',
    theme: 'river',
  },
  {
    title: 'Letters from the Glass Cairn',
    premise:
      'Travelers leave sealed promises inside hollow sea-glass cairns along the north road. This winter they cracked open with replies dated twenty years ahead.',
    mainQuest:
      'Follow the three earliest postmarks to the abandoned watch-post before the thaw.',
    openingScene:
      'Salt wind bends the cliff grass. At your boot lies a folded slip of oiled linen sealed in dark plum wax.',
    tone: 'Wistful Fantasy',
    theme: 'highland',
  },
  {
    title: 'The Cedar Lantern Theatre',
    premise:
      'A wandering shadow-puppet troupe performs once a year in the orchard town. On opening night, their oldest leather puppet spoke after the curtain fell.',
    mainQuest:
      'Uncover the banned ballad hidden backstage before the magistrate closes the tent.',
    openingScene:
      'Pine resin warms the backstage air. The calico screen still glows amber, casting a shadow nobody remembers cutting.',
    tone: 'Folklore Intrigue',
    theme: 'forest',
  },
];

export default function CreateStory() {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [premise, setPremise] = useState('');
  const [mainQuest, setMainQuest] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const [openingScene, setOpeningScene] = useState('');
  const [storyMechanics, setStoryMechanics] = useState('');
  const [tone, setTone] = useState('Atmospheric Fantasy');
  const [theme, setTheme] = useState('maritime');
  const [imageStyle, setImageStyle] = useState('painterly dark fantasy');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [isPrivate, setIsPrivate] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspIndex, setInspIndex] = useState(0);

  const applyInspiration = () => {
    const pick = INSPIRATIONS[inspIndex % INSPIRATIONS.length];
    setTitle(pick.title);
    setPremise(pick.premise);
    setMainQuest(pick.mainQuest);
    setOpeningScene(pick.openingScene);
    setTone(pick.tone);
    setTheme(pick.theme);
    setInspIndex((i) => i + 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.createStory({
        title,
        premise,
        mainQuest,
        openingScene,
        tone,
        theme,
        imageStyle,
        storyMechanics,
        maxPlayers,
        isPrivate,
      });
      navigate(`/stories/${res.story.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create chronicle.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-night-600/80">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl text-parchment-50">New chronicle</h1>
            <p className="font-prose text-lg text-steel-300 mt-1">
              Set the title, premise, and quest. Keep extra rules tucked below.
            </p>
          </div>
          <button type="button" onClick={applyInspiration} className="btn-watch !text-xs">
            <Sparkles className="h-3.5 w-3.5 text-gold-400" />
            Suggest an idea
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="panel-watch p-6 sm:p-8 space-y-5">
          {error && (
            <div role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-500/40 px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="story-title" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">
              Title
            </label>
            <input
              id="story-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="The Lanterns of Saltmere"
              required
              minLength={3}
              maxLength={120}
              className="w-full min-h-[44px] px-3.5 bg-night-950 border border-night-600 font-display text-base text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
            />
          </div>

          <div>
            <label htmlFor="story-premise" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">
              Premise
            </label>
            <textarea
              id="story-premise"
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="What changed in this world tonight?"
              required
              minLength={10}
              rows={3}
              className="w-full px-3.5 py-2.5 bg-night-950 border border-night-600 font-prose text-base text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
            />
          </div>

          <div>
            <label htmlFor="story-quest" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">
              Quest
            </label>
            <textarea
              id="story-quest"
              value={mainQuest}
              onChange={(e) => setMainQuest(e.target.value)}
              placeholder="What brings the players together?"
              required
              minLength={6}
              rows={2}
              className="w-full px-3.5 py-2.5 bg-night-950 border border-night-600 font-prose text-base text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
            />
          </div>

          <div className="border-t border-night-600/80 pt-4">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              className="w-full min-h-[44px] flex items-center justify-between text-sm text-gold-400 hover:text-gold-300"
            >
              <span>World details, capacity &amp; privacy</span>
              {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showDetails && (
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="story-opening" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">
                    Opening scene
                  </label>
                  <textarea
                    id="story-opening"
                    value={openingScene}
                    onChange={(e) => setOpeningScene(e.target.value)}
                    placeholder="Where do the players begin?"
                    rows={3}
                    className="w-full px-3.5 py-2.5 bg-night-950 border border-night-600 font-prose text-base text-parchment-100"
                  />
                </div>
                <div>
                  <label htmlFor="story-mechanics" className="block text-xs uppercase tracking-wider text-steel-300 mb-1.5">
                    Table rules
                  </label>
                  <textarea
                    id="story-mechanics"
                    value={storyMechanics}
                    onChange={(e) => setStoryMechanics(e.target.value)}
                    placeholder="Grounded stakes, keep dialogue open..."
                    rows={2}
                    className="w-full px-3.5 py-2.5 bg-night-950 border border-night-600 text-sm text-parchment-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="story-tone" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Tone</label>
                    <input id="story-tone" type="text" value={tone} onChange={(e) => setTone(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100" />
                  </div>
                  <div>
                    <label htmlFor="story-theme" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Artwork realm</label>
                    <select id="story-theme" value={theme} onChange={(e) => setTheme(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100">
                      <option value="maritime">Saltmere Coast</option>
                      <option value="highland">Sky Observatory</option>
                      <option value="forest">Glass Herbarium</option>
                      <option value="river">Broken Bridge</option>
                      <option value="nocturne">Sunken Vault</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="story-style" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Visual style</label>
                    <input id="story-style" type="text" value={imageStyle} onChange={(e) => setImageStyle(e.target.value)} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100" />
                  </div>
                  <div>
                    <label htmlFor="story-max" className="block text-xs uppercase tracking-wider text-steel-400 mb-1">Players (2–10)</label>
                    <input id="story-max" type="number" min={2} max={10} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} className="w-full min-h-[44px] px-3 bg-night-950 border border-night-600 text-sm text-parchment-100" />
                  </div>
                </div>
                <label className="flex items-center gap-3 min-h-[44px] cursor-pointer text-sm text-parchment-200">
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="accent-gold-500 h-4 w-4" />
                  Require an invite code to read or join
                </label>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-steel-400">
              {user ? `Hosting as ${user.displayName}` : 'You will pick a demo player next.'}
            </span>
            <button type="submit" disabled={busy} className="btn-amber">
              {busy ? 'Opening…' : 'Open chronicle'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
