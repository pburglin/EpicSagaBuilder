import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, Feather, Sparkles } from 'lucide-react';
import { Layout } from '../components/Layout';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';

const INSPIRATIONS = [
  {
    title: 'The Bell-Foundry Covenant',
    premise:
      'Every bronze bell cast in the valley rings one note lower than the forge master intended. Now the cathedral bell has fallen silent, and three rival guilds suspect sabotage beneath the foundry floor.',
    mainQuest:
      'Uncover who tampered with the master mold and ring the solstice chime before the frost market collapses.',
    openingScene:
      'Coal smoke hangs sweet and bitter between the brick arches. A hairline crack runs like pale lightning across the cooled bronze lip of the great bell.',
    tone: 'Civic Mystery',
    theme: 'river',
  },
  {
    title: 'Letters from the Glass Cairn',
    premise:
      'Along the salt road north, travelers leave sealed promises inside hollow sea-glass cairns. This winter the cairns opened from the inside, spilling replies dated twenty years ahead.',
    mainQuest:
      'Follow the three earliest postmarks to the abandoned watch-post and decide which warnings deserve to be delivered.',
    openingScene:
      'Sea-wind worries the dry grass along the cliff edge. At your boot lies a folded slip of oiled linen, sealed with beeswax the color of bruised plum.',
    tone: 'Wistful Fantasy',
    theme: 'highland',
  },
  {
    title: 'The Cedar Lantern Theatre',
    premise:
      'A wandering shadow-puppet troupe performs once a year in the orchard town. On opening night, their oldest leather puppet refused to fall silent after the curtain dropped.',
    mainQuest:
      'Piece together the forgotten ballad hiding behind the curtain before the town magistrate bans the troupe at dawn.',
    openingScene:
      'Backstage smells of pine resin and lamp oil. The calico screen still glows amber behind you, casting a tall crooked silhouette nobody remembers cutting.',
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
  const [imageStyle, setImageStyle] = useState('engraved watercolor ink');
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
      setError(err instanceof Error ? err.message : 'Unable to create story');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
              Start a new story
            </h1>
            <p className="text-sm text-ink-600 mt-1">
              Begin with title, premise, and quest. Tuck table mechanics and privacy under details.
            </p>
          </div>
          <button
            type="button"
            onClick={applyInspiration}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-copper-500/40 bg-copper-100/70 hover:bg-copper-100 text-copper-700 text-xs font-medium transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Offer inspiration
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="bg-ivory-50 border border-ivory-300 rounded-md p-6 sm:p-8 space-y-5">
          {error && (
            <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="story-title" className="block text-sm font-medium text-ink-800 mb-1.5">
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
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900 font-editorial text-base"
            />
          </div>

          <div>
            <label htmlFor="story-premise" className="block text-sm font-medium text-ink-800 mb-1.5">
              Premise
            </label>
            <textarea
              id="story-premise"
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="Set the world and what just shifted..."
              required
              minLength={10}
              rows={3}
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900 leading-relaxed"
            />
          </div>

          <div>
            <label htmlFor="story-quest" className="block text-sm font-medium text-ink-800 mb-1.5">
              Main Quest
            </label>
            <textarea
              id="story-quest"
              value={mainQuest}
              onChange={(e) => setMainQuest(e.target.value)}
              placeholder="What brings the authors together toward a shared ending?"
              required
              minLength={6}
              rows={2}
              className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900 leading-relaxed"
            />
          </div>

          <div className="border-t border-ivory-200 pt-4">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              className="w-full flex items-center justify-between text-sm font-medium text-forest-900 hover:text-copper-700 py-1"
            >
              <span>World &amp; table details (opening scene, mechanics, style, capacity, privacy)</span>
              {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showDetails && (
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="story-opening" className="block text-sm font-medium text-ink-800 mb-1.5">
                    Opening Scene (optional)
                  </label>
                  <textarea
                    id="story-opening"
                    value={openingScene}
                    onChange={(e) => setOpeningScene(e.target.value)}
                    placeholder="Where do the characters stand on page one?"
                    rows={3}
                    className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900"
                  />
                </div>

                <div>
                  <label htmlFor="story-mechanics" className="block text-sm font-medium text-ink-800 mb-1.5">
                    Mechanics &amp; Tone Notes (optional)
                  </label>
                  <textarea
                    id="story-mechanics"
                    value={storyMechanics}
                    onChange={(e) => setStoryMechanics(e.target.value)}
                    placeholder="Grounded stakes, focus on dialogue, no sudden deaths..."
                    rows={2}
                    className="w-full px-3.5 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="story-tone" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                      Tone
                    </label>
                    <input
                      id="story-tone"
                      type="text"
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="story-theme" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                      Cover Theme
                    </label>
                    <select
                      id="story-theme"
                      value={theme}
                      onChange={(e) => setTheme(e.target.value)}
                      className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
                    >
                      <option value="maritime">Maritime Harbor</option>
                      <option value="highland">Highland Observatory</option>
                      <option value="forest">Conservatory &amp; Forest</option>
                      <option value="river">River Bridge</option>
                      <option value="nocturne">Candlelit Vault</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="story-style" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                      Visual Style
                    </label>
                    <input
                      id="story-style"
                      type="text"
                      value={imageStyle}
                      onChange={(e) => setImageStyle(e.target.value)}
                      className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="story-max" className="block text-xs uppercase tracking-wider text-ink-500 mb-1">
                      Author Capacity (2–10)
                    </label>
                    <input
                      id="story-max"
                      type="number"
                      min={2}
                      max={10}
                      value={maxPlayers}
                      onChange={(e) => setMaxPlayers(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={(e) => setIsPrivate(e.target.checked)}
                    className="mt-0.5 accent-forest-900"
                  />
                  <span className="text-sm text-ink-700">
                    Make this story private (invite code required even on direct links)
                  </span>
                </label>
              </div>
            )}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-ink-500">
              {user ? `Creating as ${user.displayName}` : 'You will be prompted to pick a local demo author.'}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium disabled:opacity-60 transition-colors"
            >
              <Feather className="h-4 w-4 text-copper-400" />
              {busy ? 'Opening book…' : 'Open story'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
