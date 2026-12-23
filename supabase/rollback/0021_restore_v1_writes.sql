-- For a coordinated return to the original v1 frontend only.
-- Restore the authenticated access used by v1. This also restores the
-- weaker v1 write checks. Keep private-story read policies and all records.
begin;
grant insert on public.stories,public.characters,public.story_messages,public.karma_points to authenticated;
grant delete on public.story_messages to authenticated;
grant update (story_context) on public.stories to authenticated;
grant execute on function public.complete_story(uuid), public.increment_story_authors(uuid),
 public.decrement_story_authors(uuid),public.archive_character(uuid),public.add_karma_points(uuid,int,text,uuid),
 public.start_story_round(uuid),public.record_player_action(uuid,uuid) to authenticated;
commit;
