export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Required extends keyof Row, Links = []> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Links;
};

type ForeignKey<TableName extends string, Column extends string, Target extends string> = {
  foreignKeyName: `${TableName}_${Column}_fkey`;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Target;
  referencedColumns: ['id'];
};

type Rpc<Args, Returns = undefined> = { Args: Args; Returns: Returns };

export type Database = {
  public: {
    Tables: {
      users: Table<{
        id: string;
        username: string;
        bio: string;
        avatar_url: string | null;
        created_at: string;
        theme_preference: 'dark' | 'light' | null;
        show_images: boolean;
        enable_audio_narration: boolean;
      }, 'username'>;
      user_invites: Table<{
        id: string;
        code: string;
        used_by: string | null;
        used_at: string | null;
      }, 'code'>;
      stories: Table<{
        id: string;
        title: string;
        description: string;
        status: 'active' | 'completed';
        max_authors: number;
        current_authors: number;
        created_at: string;
        image_url: string | null;
        character_classes: string[];
        character_races: string[];
        starting_scene: string;
        main_quest: string;
        story_mechanics: string | null;
        story_context: string | null;
        image_style: string | null;
        cloned_from: string | null;
        created_by: string | null;
        is_private: boolean;
      }, 'title' | 'description' | 'max_authors' | 'character_classes' | 'character_races' | 'starting_scene' | 'main_quest'>;
      characters: Table<{
        id: string;
        name: string;
        class: string;
        race: string;
        description: string;
        image_url: string | null;
        user_id: string;
        story_id: string;
        created_at: string;
        karma_points: number;
        status: 'active' | 'archived';
      }, 'name' | 'class' | 'race' | 'description' | 'user_id' | 'story_id', [
        ForeignKey<'characters', 'user_id', 'users'>,
        ForeignKey<'characters', 'story_id', 'stories'>
      ]>;
      story_messages: Table<{
        id: string;
        story_id: string;
        character_id: string | null;
        content: string;
        type: 'character' | 'narrator';
        created_at: string;
      }, 'story_id' | 'content' | 'type', [
        ForeignKey<'story_messages', 'character_id', 'characters'>,
        ForeignKey<'story_messages', 'story_id', 'stories'>
      ]>;
    };
    Views: Record<never, never>;
    Functions: {
      eventfy_read: Rpc<{sid: string | null}, Json>;
      eventfy_write: Rpc<{op:string;sid:string|null;payload:Json}, Json>;
      eventfy_rankings: Rpc<Record<never,never>, import('./index').LeaderboardEntry[]>;
      increment_story_authors: Rpc<{ story_id: string }>;
      decrement_story_authors: Rpc<{ story_id: string }>;
      archive_character: Rpc<{ character_id: string }>;
      complete_story: Rpc<{ story_id: string }>;
      start_story_round: Rpc<{ story_id_val: string }, string | null>;
      record_player_action: Rpc<{ round_id: string; character_id: string }>;
      add_karma_points: Rpc<{ character_id: string; points: number; reason: string; created_by: string }>;
      calculate_story_karma: Rpc<{ story_id: string }, number>;
      calculate_user_karma: Rpc<{ user_id: string }, number>;
    };
    Enums: Record<never, never>;
  };
};
