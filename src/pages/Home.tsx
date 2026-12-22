import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowRight, Users } from 'lucide-react';
import { Layout } from '../components/Layout';
import { StoryCard } from '../components/StoryCard';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import { getStoryArtUrl, getStoryHook } from '../lib/artwork';
import type { Story } from '../types';

const MOTES = [
  { left: '62%', bottom: '18%', dur: '11s', delay: '0s' },
  { left: '66%', bottom: '24%', dur: '13s', delay: '2.4s' },
  { left: '70%', bottom: '14%', dur: '10s', delay: '4.1s' },
  { left: '44%', bottom: '42%', dur: '14s', delay: '1.2s' },
  { left: '52%', bottom: '36%', dur: '12s', delay: '5.5s' },
  { left: '78%', bottom: '28%', dur: '15s', delay: '3.2s' },
];

export default function Home() {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listStories({ filter: 'all' })
      .then((res) => {
        if (!active) return;
        // Put Saltmere first by default (or returning player's active joined game first)
        const sorted = [...res.stories].sort((a, b) => {
          if (a.isJoined !== b.isJoined) return a.isJoined ? -1 : 1;
          if (a.id === 'story-saltmere') return -1;
          if (b.id === 'story-saltmere') return 1;
          return 0;
        });
        setStories(sorted);
        setSlideIndex(0);
      })
      .catch(() => {
        if (active) setStories([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const heroStory = stories[slideIndex % Math.max(1, stories.length)] || null;
  // Exclude hero story AND deduplicate by artwork URL so no repeated cover art sits side by side.
  const shelfStories = (() => {
    const usedArt = new Set<string>(heroStory ? [getStoryArtUrl(heroStory)] : []);
    const result: Story[] = [];
    for (const s of stories) {
      if (s.id === heroStory?.id) continue;
      const art = getStoryArtUrl(s);
      if (usedArt.has(art)) continue;
      usedArt.add(art);
      result.push(s);
      if (result.length >= 3) break;
    }
    return result;
  })();

  const prevSlide = () => {
    if (stories.length <= 1) return;
    setSlideIndex((i) => (i - 1 + stories.length) % stories.length);
  };

  const nextSlide = () => {
    if (stories.length <= 1) return;
    setSlideIndex((i) => (i + 1) % stories.length);
  };

  const routeWithFreshStory = async (storyId: string) => {
    try {
      const { story: fresh } = await api.getStory(storyId);
      if (fresh.isJoined || fresh.status === 'completed' || fresh.status === 'archived') {
        navigate(`/stories/${fresh.id}/session`);
      } else if (fresh.characterCount < fresh.maxPlayers) {
        navigate(`/stories/${fresh.id}/create-character`);
      } else {
        navigate(`/stories/${fresh.id}`);
      }
    } catch {
      navigate(`/stories/${storyId}`);
    }
  };

  const handlePlayNow = () => {
    if (!heroStory) {
      navigate('/stories/new');
      return;
    }
    if (!user) {
      openAuthModal(() => {
        void routeWithFreshStory(heroStory.id);
      });
      return;
    }
    void routeWithFreshStory(heroStory.id);
  };

  return (
    <Layout>
      {/* Full-bleed cinematic lobby stage */}
      <section
        aria-label="Featured adventure"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') prevSlide();
          if (e.key === 'ArrowRight') nextSlide();
        }}
        className="relative w-full min-h-[480px] sm:min-h-[540px] lg:min-h-[570px] flex flex-col justify-end overflow-hidden bg-night-950"
      >
        {heroStory && (
          <img
            key={heroStory.id}
            src={getStoryArtUrl(heroStory)}
            alt={heroStory.title}
            className="hidden sm:block absolute inset-0 w-full h-full object-cover transition-opacity duration-500"
            style={{
              objectPosition: heroStory.id === 'story-saltmere' ? '82% 22%' : 'center center',
            }}
          />
        )}

        {/* Mobile dedicated art frame positioned so the ranger's face and lantern sit clearly above the title */}
        {heroStory && (
          <div className="sm:hidden relative w-full h-72 overflow-hidden bg-night-950">
            <img
              key={`${heroStory.id}-mobile`}
              src={getStoryArtUrl(heroStory)}
              alt={heroStory.title}
              className="w-full h-full object-cover"
              style={{
                objectPosition: heroStory.id === 'story-saltmere' ? '87% 12%' : 'center center',
              }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-night-950 via-transparent to-transparent"
            />
          </div>
        )}

        {/* Left-weighted scrim keeps title legible while leaving lighthouse, lantern and ranger bright */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(8,13,23,0.9) 0%, rgba(8,13,23,0.68) 28%, rgba(8,13,23,0.18) 50%, rgba(8,13,23,0) 68%)',
          }}
        />
        <div
          aria-hidden="true"
          className="hidden sm:block absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(8,13,23,0.14) 0%, rgba(8,13,23,0) 22%, rgba(8,13,23,0) 68%, rgba(8,13,23,0.96) 100%)',
          }}
        />

        {/* Subtle drifting lantern motes */}
        <div aria-hidden="true" className="hidden sm:block absolute inset-0 overflow-hidden pointer-events-none">
          {MOTES.map((m, idx) => (
            <span
              key={idx}
              className="lantern-mote"
              style={
                {
                  left: m.left,
                  bottom: m.bottom,
                  '--dur': m.dur,
                  '--delay': m.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-24 pb-10 sm:pb-12">
          {loading ? (
            <div className="max-w-xl space-y-4 animate-pulse">
              <div className="h-3 w-40 bg-night-700" />
              <div className="h-12 w-3/4 bg-night-700" />
              <div className="h-5 w-full bg-night-800" />
            </div>
          ) : heroStory ? (
            <div className="max-w-2xl space-y-5">
              <div className="flex items-center gap-3 text-gold-400">
                <span className="h-px w-8 bg-gold-500/80" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.26em] font-medium">
                  {heroStory.isJoined ? 'Continue your watch' : 'Featured adventure'}
                </span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-[0.03em] leading-[1.08] text-parchment-50 drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)]">
                {heroStory.title}
              </h1>

              <p className="font-prose text-lg sm:text-xl leading-relaxed text-parchment-100/92 max-w-xl">
                {getStoryHook(heroStory)}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" onClick={handlePlayNow} className="btn-amber">
                  {heroStory.isJoined ? 'Resume story' : 'Play now'}
                </button>
                <Link to={`/stories/${heroStory.id}`} className="btn-watch">
                  Details
                </Link>
                <span className="inline-flex items-center gap-1.5 text-xs text-steel-300 pl-2">
                  <Users className="h-3.5 w-3.5 text-gold-400" />
                  {heroStory.status === 'completed'
                    ? 'Finished book'
                    : `${heroStory.characterCount} of ${heroStory.maxPlayers} players`}
                </span>
              </div>
            </div>
          ) : (
            <div className="max-w-xl space-y-4">
              <h1 className="font-display text-4xl text-parchment-50">The Night Watch awaits</h1>
              <p className="font-prose text-lg text-steel-300">Open a fresh chronicle to begin.</p>
              <Link to="/stories/new" className="btn-amber">Start a chronicle</Link>
            </div>
          )}

          {/* Keyboard-accessible slide controls */}
          {stories.length > 1 && (
            <div className="mt-8 sm:mt-0 sm:absolute sm:right-6 lg:right-8 sm:bottom-12 flex items-center gap-2">
              <button
                type="button"
                onClick={prevSlide}
                aria-label="Previous featured story"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center border border-gold-500/35 bg-night-950/65 hover:border-gold-400 text-parchment-100 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 px-1" role="tablist" aria-label="Featured story slides">
                {stories.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === slideIndex}
                    aria-label={`Show ${s.title}`}
                    onClick={() => setSlideIndex(idx)}
                    className={`w-2.5 h-2.5 rotate-45 transition-all ${
                      idx === slideIndex
                        ? 'bg-gold-400 scale-110'
                        : 'bg-night-700 border border-gold-500/40 hover:bg-gold-500/40'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={nextSlide}
                aria-label="Next featured story"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center border border-gold-500/35 bg-night-950/65 hover:border-gold-400 text-parchment-100 transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Integrated adventure shelf — visible above the fold at 1440×900 */}
      <section aria-labelledby="shelf-heading" className="relative z-10 bg-night-950 border-t border-night-700/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-5">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rotate-45 bg-gold-500" aria-hidden="true" />
              <h2 id="shelf-heading" className="font-display text-lg sm:text-xl tracking-[0.08em] text-parchment-100">
                More adventures
              </h2>
            </div>
            <Link
              to="/stories"
              className="inline-flex items-center gap-1.5 text-xs tracking-wider uppercase text-gold-400 hover:text-gold-300 min-h-[44px]"
            >
              Browse all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="aspect-[16/9] bg-night-900 border border-night-700 animate-pulse" />
              ))}
            </div>
          ) : shelfStories.length === 0 ? (
            <p className="text-sm text-steel-400">
              No other public chronicles are open right now.{' '}
              <Link to="/stories/new" className="text-gold-400 underline underline-offset-4">
                Start one yourself
              </Link>
              .
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {shelfStories.slice(0, 3).map((story) => (
                <StoryCard key={story.id} story={story} compact showCover={user ? user.showImages : true} />
              ))}
            </div>
          )}
        </div>
      </section>
    </Layout>
  );
}
