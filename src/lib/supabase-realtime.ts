import { supabase } from './supabase';
import { mapMessage } from './story-service';
import type { Database } from '../types/supabase';
import type { Message } from '../types';

let subscriptionId = 0;

export function subscribeToStoryMessages(
  storyId: string,
  onMessage: (message: Message) => void,
  onError: (error: Error) => void,
  onConnected?: () => void
): () => void {
  // Supabase reuses a topic until asynchronous channel removal finishes.
  // A quick remount must not attach new bindings to a joining channel.
  const channel = supabase.channel(`story_messages:${storyId}:${++subscriptionId}`);
  let active = true;
  channel.on(
    'postgres_changes',
    {
      event: 'INSERT',
      schema: 'public',
      table: 'story_messages',
      filter: `story_id=eq.${storyId}`
    },
    (payload) => {
      if (!active) return;
      try {
        onMessage(mapMessage(payload.new as Database['public']['Tables']['story_messages']['Row']));
      } catch {
        onError(new Error('Could not read an incoming story message.'));
      }
    }
  );

  // The client handles reconnects. Register bindings and subscribe only once.
  channel.subscribe(status => {
    if (!active) return;
    if (status === 'SUBSCRIBED') onConnected?.();
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      onError(new Error('Live story updates interrupted. Reconnecting…'));
    }
  });

  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}
