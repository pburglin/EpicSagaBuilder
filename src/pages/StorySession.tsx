import { NarrationError } from '../lib/llm';
import { useState, useEffect, useRef } from 'react';
import { Navigate, useParams, useNavigate } from 'react-router-dom';
import { CheckCircle, LogOut, Volume2, VolumeX, RotateCcw, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import StoryConsole from '../components/StoryConsole';
import StoryMessage from '../components/StoryMessage';
import CharacterList from '../components/CharacterList';
import { isSpeechSupported, speakText, stopSpeech } from '../lib/speech';
import { Story, Character } from '../types';
import { StorySessionManager } from '../lib/session-manager';
import { subscribeToStoryMessages } from '../lib/supabase-realtime';
import { loadStoryWithCharacters, loadStoryMessages, completeStory, sendCharacterMessage, restartStory } from '../lib/story-service';
import { archiveCharacter } from '../lib/character-service';
import { getProfile } from '../lib/user-service';
import Footer from '../components/Footer'; // Ensure Footer is imported

import type { Message } from '../types';

export default function StorySession() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  if (loading) return <main>Loading story session...</main>;
  if (!user || !id) return <Navigate to="/" replace />;
  return <ActiveSession key={`${id}:${user.id}`} id={id} userId={user.id} />;
}

function ActiveSession({ id, userId }: { id: string; userId: string }) {
  const navigate = useNavigate();
  const [connectionError, setConnectionError] = useState('');
  const [story, setStory] = useState<Story | null>(null);
  const [character, setCharacter] = useState<Character | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [retryPending, setRetryPending] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (!remaining) setRetryAt(0);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const [error, setError] = useState('');
  const [isActionEnabled, setIsActionEnabled] = useState(true);
  const sessionManagerRef = useRef<StorySessionManager | null>(null);
  const storyCharactersRef = useRef<Map<string, Character>>(new Map());
  const [isNarrationEnabled, setIsNarrationEnabled] = useState(false);
  const [areStoryImagesHidden, setAreStoryImagesHidden] = useState(true);
  const messagesContainerRef = useRef<HTMLDivElement>(null!);
  const narrationEnabledRef = useRef(false);
  const autoScrollRef = useRef(true);
  const speechSupportedRef = useRef(isSpeechSupported());

  // Update narration ref when state changes
  useEffect(() => {
    narrationEnabledRef.current = isNarrationEnabled;
  }, [isNarrationEnabled]);

  const scrollToBottom = () => {
    if (!autoScrollRef.current || !messagesContainerRef.current) return;

    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Handle scroll events to detect manual scrolling
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    function handleScroll() {
      const { scrollTop, scrollHeight, clientHeight } = container;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
      autoScrollRef.current = isAtBottom;
    }

    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const speechTimers = new Set<ReturnType<typeof setTimeout>>();
    const seen = new Set<string>();

    function receive(message: Message) {
      if (!active || seen.has(message.id)) return;
      seen.add(message.id);
      const enhanced = {
        ...message,
        character: message.characterId ? storyCharactersRef.current.get(message.characterId) : undefined
      };
      setMessages(prev => [...prev, enhanced].sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
      ));
      if (narrationEnabledRef.current && message.type === 'narrator') {
        const timer = setTimeout(() => {
          speechTimers.delete(timer);
          if (active && narrationEnabledRef.current) speakText(message.content);
        }, 100);
        speechTimers.add(timer);
      }
    }

    async function initialize() {
      try {
        const loadedStory = await loadStoryWithCharacters(id, true);
        if (!active) return;
        const player = loadedStory.characters.find(char => char.userId === userId);
        if (!player) throw new Error('No active character found for this story.');
        const manager = new StorySessionManager(loadedStory);
        await manager.initialize();
        if (!active) return;
        const history = await loadStoryMessages(id);
        if (!active) return;

        sessionManagerRef.current = manager;
        storyCharactersRef.current = new Map(loadedStory.characters.map(char => [char.id, char]));
        setStory(loadedStory);
        setCharacter(player);
        history.forEach(message => seen.add(message.id));
        setMessages(history);
        unsubscribe = subscribeToStoryMessages(
          id, receive, err => setConnectionError(err.message), () => setConnectionError('')
        );
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load story');
      } finally {
        if (active) setLoading(false);
      }
    }

    void getProfile(userId).then(profile => {
      if (!active || !profile) return;
      setIsNarrationEnabled(profile.enableAudioNarration ?? false);
      setAreStoryImagesHidden(!(profile.showImages ?? true));
    }).catch(() => console.warn('Failed to load preferences'));
    void initialize();
    return () => {
      active = false;
      unsubscribe?.();
      sessionManagerRef.current = null;
      speechTimers.forEach(timer => clearTimeout(timer));
      stopSpeech();
    };
  }, [id, userId]);

  async function handleSendMessage(content?: string) {
    const manager = sessionManagerRef.current;
    if (!story || !character || !manager || !isActionEnabled || retryAt > Date.now()) return;
    setError('');
    setIsActionEnabled(false);
    try {
      if (retryPending) await manager.retryNarration();
      else if (content) await manager.submitAction(character, content);
      setRetryPending(false);
    } catch (err) {
      setRetryPending(err instanceof NarrationError);
      const deadline = err instanceof NarrationError ? err.retryAt : 0;
      setRetryAt(deadline);
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setIsActionEnabled(true);
    }
  }

  async function handleCompleteStory() {
    if (!story || !character || !sessionManagerRef.current) return;

    setIsActionEnabled(false);

    const confirmMessage =
      'Are you sure you want to mark this story as completed?\n\n' +
      'This will generate an epic finale and permanently close the story for further actions.';

    if (window.confirm(confirmMessage)) {
      try {
        // Generate and send the finale
        await sessionManagerRef.current.completeStory(character);

        // Mark the story as completed
        await completeStory(story.id);

        // Update local story status
        setStory(prevStory =>
          prevStory ? { ...prevStory, status: 'completed' } : null
        );

        // Archive all active characters
        const archivePromises = story.characters
          .filter(char => char.status === 'active')
          .map(char => archiveCharacter(char.id, story.id));

        await Promise.all(archivePromises);

        // Redirect to story details page
        navigate(`/stories/${story.id}`);
      } catch (error) {
        setIsActionEnabled(true);
        setError(error instanceof Error ? error.message : 'Failed to complete story');
      }
    } else {
      setIsActionEnabled(true);
    }
  }

  async function handleLeaveStory() {
    if (!character || !story) return;

    const confirmMessage =
      'Are you sure you want to leave this story?\n\n' +
      'WARNING: Leaving will delete your character. If you want to rejoin the story later, ' +
      'you will need to create a new character.';

    if (window.confirm(confirmMessage)) {
      try {
        // Send the leaving message
        await sendCharacterMessage(story.id, character.id, 'leaves the party');

        // Archive the character and navigate
        await archiveCharacter(character.id, story.id);
        navigate(`/stories/${story.id}`);
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to leave story');
      }
    }
  }

  async function handleRestartStory() {
    if (!story) return;

    const confirmMessage =
      'Are you sure you want to restart this story?\n\n' +
      'WARNING: This will delete all story progress except for the initial setup. ' +
      'This action cannot be undone.';

    if (window.confirm(confirmMessage)) {
      try {
        await restartStory(story.id);
        // Reload messages after restart
        const loadedMessages = await loadStoryMessages(story.id);
        setMessages(loadedMessages);
        // Re-initialize session manager
        if (sessionManagerRef.current) {
          await sessionManagerRef.current.initialize();
          setRetryPending(false);
          setSecondsLeft(0);
          setRetryAt(0);
          setError('');
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to restart story');
      }
    }
  }

  // Handle narration toggle
  function handleNarrationToggle() {
    if (!isNarrationEnabled) {
      setIsNarrationEnabled(true);
    } else {
      setIsNarrationEnabled(false);
      stopSpeech();
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-grow flex items-center justify-center">
          <div className="text-gray-600">Loading story session...</div>
        </main>
      </div>
    );
  }

  if (!story || !character) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-grow flex items-center justify-center">
          <div className="text-red-600">
            {error || 'Unable to load story session.'}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-grow container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-lg shadow-lg p-6 mb-4">
              <div className="flex items-center justify-between mb-4">
              <h1 className="text-2xl font-bold">{story.title}</h1>
              <div className="flex space-x-2">
                <div className="flex items-center space-x-2">
                {speechSupportedRef.current && (
                  <>
                  <button
                    onClick={() => setAreStoryImagesHidden(!areStoryImagesHidden)}
                    title={areStoryImagesHidden ? "Hide Images" : "Show Images"}
                    className={`p-2 rounded-md hover:bg-opacity-80 transition-colors ${
                    areStoryImagesHidden
                      ? 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    {areStoryImagesHidden ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                  <button
                    onClick={handleNarrationToggle}
                    title={isNarrationEnabled ? "Disable Audio Narration" : "Enable Audio Narration"}
                    className={`p-2 rounded-md hover:bg-opacity-80 transition-colors ${
                    isNarrationEnabled
                      ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                    }`}
                  >
                    {isNarrationEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
                  </button>
                  </>
                )}
                <button
                  onClick={handleRestartStory}
                  title="Restart Story"
                  className="p-2 bg-yellow-600 text-white rounded-md hover:bg-yellow-700 transition-colors"
                >
                  <RotateCcw className="h-5 w-5" />
                </button>
                <button
                  onClick={handleLeaveStory}
                  title="Leave Story"
                  className="p-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
                >
                  <LogOut className="h-5 w-5" />
                </button>
                <button
                  onClick={handleCompleteStory}
                  title="Complete Story"
                  className="p-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors"
                >
                  <CheckCircle className="h-5 w-5" />
                </button>
                </div>
              </div>
              </div>
            </div>

            <div
              className="bg-white rounded-lg shadow-lg overflow-y-auto flex flex-col-reverse"
              style={{ height: '60vh' }}
              ref={messagesContainerRef}
            >
              <div className="flex flex-col">
              {messages
                .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
                .map((message, index) => {
                const messageIndex = message.type === 'narrator' ?
                  messages
                  .slice(0, index + 1)
                  .filter(msg => msg.type === 'narrator')
                  .findIndex(msg => msg.id === message.id) + 1 : undefined;
                return (
                  <StoryMessage
                  key={message.id}
                  content={message.content}
                  type={message.type}
                  character={message.character}
                  timestamp={message.createdAt}
                  currentCharacter={character}
                  messageIndex={messageIndex}
                  areStoryImagesHidden={areStoryImagesHidden}
                  />
                );
                })}
              </div>
            </div>

            {connectionError && <p role="status">{connectionError}</p>}
            {error && (
              <div role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
                {error}
                {retryPending && (
                  <button className="ml-3 font-semibold underline" disabled={!isActionEnabled || secondsLeft > 0}
                    onClick={() => handleSendMessage()}>
                    {secondsLeft ? `Retry in ${secondsLeft}s` : 'Retry narration'}
                  </button>
                )}
              </div>
            )}
            <StoryConsole
              story={story}
              onSendMessage={handleSendMessage}
              character={character}
              onLeaveStory={handleLeaveStory}
              onCompleteStory={handleCompleteStory}
              isEnabled={isActionEnabled && !retryPending && story.status === 'active'}
              paused={retryPending && isActionEnabled}
            />
            </div>

          <div className="lg:col-span-1">
            <CharacterList
              characters={story.characters}
              currentUserId={userId}
            />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}