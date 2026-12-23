-- Apply once to a v1 database through 0020. No reseed or ID conversion.
begin;
alter table public.users add column bio text not null default '';
alter table public.stories
  add column v2_phase text check (v2_phase in ('open','active','archived')),
  add column tone text, add column theme text, add column completed_at timestamptz,
  add column revision bigint not null default 0;
alter table public.characters add column motivation text;
alter table public.story_messages
  add column client_action_id text, add column reply_to uuid,
  add column finale boolean not null default false, add column provider text;
create unique index eventfy_retry on public.story_messages(story_id,character_id,client_action_id)
  where client_action_id is not null;
create index eventfy_history on public.story_messages(story_id,created_at,id);
create index eventfy_cast on public.characters(story_id,user_id);
create table public.story_invites (
  id uuid primary key default gen_random_uuid(), story_id uuid not null references public.stories on delete cascade,
  code text unique not null default replace(gen_random_uuid()::text,'-',''),
  created_by uuid not null references public.users, created_at timestamptz not null default now(),
  max_uses int not null default 10, redeemed_by uuid[] not null default '{}'
);
create table public.completion_votes (
  story_id uuid references public.stories on delete cascade,
  user_id uuid references public.users on delete cascade, primary key(story_id,user_id)
);
create table public.message_votes (
  message_id uuid references public.story_messages on delete cascade,
  user_id uuid references public.users on delete cascade, value int not null check(value in (-1,1)),
  primary key(message_id,user_id)
);
alter table public.story_invites enable row level security;
alter table public.completion_votes enable row level security;
alter table public.message_votes enable row level security;
grant select on public.story_invites,public.completion_votes,public.message_votes to anon,authenticated;

-- Runs after the v1 on_auth_user_created trigger, including when email
-- confirmation delays the first authenticated browser session.
create function public.eventfy_claim_signup() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.raw_user_meta_data->>'signup_invite' is not null then
    update public.user_invites set used_by=new.id,used_at=now()
      where code=new.raw_user_meta_data->>'signup_invite' and used_by is null;
    if not found then raise exception 'Invalid or exhausted account invitation'; end if;
  end if;
  return new;
end $$;
create trigger z_eventfy_claim_signup after insert on auth.users
  for each row execute function public.eventfy_claim_signup();

-- Restrictive policies also apply alongside the permissive public reads in v1.
create function public.eventfy_visible(sid uuid) returns boolean language sql stable
security definer set search_path = pg_catalog, public as $$
  select exists(select 1 from public.stories s where s.id=sid and
    (not s.is_private or s.created_by=auth.uid()
     or exists(select 1 from public.characters c where c.story_id=sid and c.user_id=auth.uid() and c.status='active')
     or exists(select 1 from public.story_invites i where i.story_id=sid and auth.uid()=any(i.redeemed_by))))
$$;
create policy v2_story on public.stories as restrictive for select using(public.eventfy_visible(id));
create policy v2_cast on public.characters as restrictive for select using(public.eventfy_visible(story_id));
create policy v2_messages on public.story_messages as restrictive for select using(public.eventfy_visible(story_id));
create policy v2_invites on public.story_invites for select using(created_by=auth.uid());
create policy v2_finish on public.completion_votes for select using(public.eventfy_visible(story_id));
create policy v2_votes on public.message_votes for select using(exists(select 1 from public.story_messages m where m.id=message_id));

-- All v2 writes use the caller's JWT and lock the story for the transaction.
-- Prevent direct writes from bypassing host checks, capacity and vote accounting.
revoke insert,update,delete on public.stories,public.characters,public.story_messages,public.karma_points,
  public.story_invites,public.completion_votes,public.message_votes from public,anon,authenticated;
revoke execute on function public.complete_story(uuid), public.increment_story_authors(uuid),
 public.decrement_story_authors(uuid),public.archive_character(uuid),public.add_karma_points(uuid,int,text,uuid),
 public.start_story_round(uuid),public.record_player_action(uuid,uuid) from public,anon,authenticated;

create function public.eventfy_write(op text, sid uuid, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  actor uuid := auth.uid();
  s public.stories;
  seat public.characters;
  msg public.story_messages;
  target uuid := sid;
  mid uuid;
  previous int;
  delta int;
  cost int;
  invite_id uuid;
  opening text;
  action_text text := btrim(payload->>'content');
  narration text := btrim(payload->>'narration');
begin
  if actor is null then raise exception 'Sign in first'; end if;
  if op='karma' then
    select * into strict msg from public.story_messages where id=(payload->>'messageId')::uuid;
    target := msg.story_id;
  end if;
  if op<>'create' then
    select * into strict s from public.stories where id=target for update;
    if op='unlock' then
      if not public.eventfy_visible(target) then
        update public.story_invites set redeemed_by=array_append(redeemed_by,actor)
          where story_id=target and lower(code)=lower(btrim(payload->>'code')) and cardinality(redeemed_by)<max_uses;
        if not found then raise exception 'Invalid or exhausted invite'; end if;
      end if;
      return jsonb_build_object('id',target);
    end if;
    if not public.eventfy_visible(target) then raise exception 'Private story'; end if;
    if op in ('start','complete','archive','restart','invite','clone') and s.created_by is distinct from actor
      then raise exception 'Only the host can do that'; end if;
    select * into seat from public.characters where story_id=target and user_id=actor and status='active'
      order by created_at,id limit 1;
    if op='action' and seat.id is not null then
      select id into mid from public.story_messages where story_id=target and character_id=seat.id
        and client_action_id=payload->>'clientActionId';
      if found then return jsonb_build_object('id',target,'duplicate',true); end if;
    end if;
    if op in ('join','start','action','complete','vote') and (s.status='completed' or s.v2_phase='archived')
      then raise exception 'Story is closed'; end if;
  end if;
  if op='create' or op='clone' then
    if op='create' then
      s.title := btrim(payload->>'title');
      s.description := payload->>'premise';
      s.main_quest := payload->>'mainQuest';
      s.starting_scene := coalesce(nullif(payload->>'openingScene',''),s.description);
      s.max_authors := coalesce((payload->>'maxPlayers')::int,4);
      if s.max_authors not between 2 and 10 or s.title='' then raise exception 'Invalid story'; end if;
      s.is_private := coalesce((payload->>'isPrivate')::boolean,false);
      s.character_classes := array(select jsonb_array_elements_text(coalesce(payload->'allowedClasses','["Scholar","Ranger","Warden","Envoy","Artisan"]')));
      s.character_races := array(select jsonb_array_elements_text(coalesce(payload->'allowedAncestries','["Human","Elf","Dwarf","Halfling","Gnome"]')));
      s.tone := payload->>'tone';
      s.theme := payload->>'theme';
      s.image_style := payload->>'imageStyle';
      s.story_mechanics := payload->>'storyMechanics';
    else
      s.title := s.title || ' (Copy)';
    end if;
    insert into public.stories(title,description,main_quest,starting_scene,max_authors,is_private,
      character_classes,character_races,tone,theme,image_style,story_mechanics,created_by,cloned_from,v2_phase,image_url)
    values(s.title,s.description,s.main_quest,s.starting_scene,s.max_authors,s.is_private,
      s.character_classes,s.character_races,s.tone,s.theme,s.image_style,s.story_mechanics,actor,s.id,'open',s.image_url)
    returning id into target;
    opening := s.starting_scene;
  elsif op='join' then
    if seat.id is not null or (select count(*) from public.characters where story_id=target and status='active')>=s.max_authors
      then raise exception 'Already seated or no seats available'; end if;
    insert into public.characters(story_id,user_id,name,class,race,description,motivation,image_url)
      values(target,actor,payload->>'name',payload->>'roleClass',payload->>'ancestry',
      coalesce(payload->>'abilities',''),payload->>'motivation',nullif(payload->>'portraitUrl',''));
    update public.stories set current_authors=(select count(*) from public.characters where story_id=target and status='active') where id=target;
  elsif op='start' then
    update public.stories set v2_phase='active' where id=target;
  elsif op='archive' then
    update public.stories set v2_phase='archived' where id=target;
  elsif op='restart' then
    if payload->>'confirm' is distinct from 'true' then raise exception 'Confirmation required'; end if;
    delete from public.story_messages where story_id=target;
    delete from public.completion_votes where story_id=target;
    update public.stories set status='active',v2_phase='open',completed_at=null,story_context=null where id=target;
    opening := s.starting_scene;
  elsif op='vote' then
    if seat.id is null and s.created_by is distinct from actor then raise exception 'Join first'; end if;
    delete from public.completion_votes where story_id=target and user_id=actor;
    if not found then insert into public.completion_votes values(target,actor); end if;
  elsif op='karma' then
    if seat.id is null or msg.character_id is null or exists(select 1 from public.characters where id=msg.character_id and user_id=actor)
      then raise exception 'Only another player can vote'; end if;
    select value into previous from public.message_votes where message_id=msg.id and user_id=actor;
    delta := case when payload->>'direction'='down' then -1 else 1 end;
    if previous=delta then
      delete from public.message_votes where message_id=msg.id and user_id=actor;
      delta := 0;
      cost := -1;
    else
      cost := case when previous is null then 1 else 0 end;
      if cost>0 and seat.karma_points<1 then raise exception 'Not enough karma'; end if;
      insert into public.message_votes values(msg.id,actor,delta) on conflict(message_id,user_id) do update set value=excluded.value;
    end if;
    perform public.add_karma_points(msg.character_id,delta-coalesce(previous,0),'Peer vote',seat.id);
    if cost<>0 then perform public.add_karma_points(seat.id,-cost,'Vote cost',seat.id); end if;
  elsif op in ('action','complete') then
    if coalesce(narration,'')='' then raise exception 'Missing narration'; end if;
    if op='action' then
      if seat.id is null or coalesce(action_text,'')='' or coalesce(payload->>'clientActionId','')=''
        then raise exception 'A seated player and action are required'; end if;
      insert into public.story_messages(story_id,type,character_id,content,client_action_id,created_at)
        values(target,'character',seat.id,action_text,payload->>'clientActionId',clock_timestamp()) returning id into mid;
      update public.stories set v2_phase='active' where id=target;
    else
      update public.stories set status='completed',completed_at=now() where id=target;
    end if;
    insert into public.story_messages(story_id,type,content,reply_to,finale,provider,created_at)
      values(target,'narrator',narration,mid,op='complete',payload->>'provider',clock_timestamp()+interval '1 microsecond');
    if payload ? 'summary' then update public.stories set story_context=payload->>'summary' where id=target; end if;
  elsif op<>'invite' then raise exception 'Unknown operation';
  end if;
  if opening is not null then
    insert into public.story_messages(story_id,type,content) values(target,'narrator',coalesce(nullif(opening,''),s.description));
  end if;
  if op='invite' or (op in ('clone','create') and s.is_private) then
    insert into public.story_invites(story_id,created_by) values(target,actor) returning id into invite_id;
  end if;
  update public.stories set revision=revision+1 where id=target;
  return jsonb_build_object('id',target,'inviteId',invite_id);
end $$;
revoke all on function public.eventfy_write(text,uuid,jsonb) from public,anon;
grant execute on function public.eventfy_write(text,uuid,jsonb) to authenticated;
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') and
    not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='stories')
  then alter publication supabase_realtime add table public.stories; end if;
end $$;
-- Read under the requesting user's RLS policies. Aggregate inside Postgres
-- so long novels are not truncated at the PostgREST row limit.
create function public.eventfy_read(sid uuid default null) returns jsonb language sql stable
security invoker set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
   'cast', (select jsonb_agg(to_jsonb(c) || jsonb_build_object('handle',u.username) order by c.created_at,c.id)
            from public.characters c left join public.users u on u.id=c.user_id where c.story_id=s.id),
   'host',(select username from public.users where id=s.created_by),
   'votes',(select jsonb_agg(user_id) from public.completion_votes where story_id=s.id),
   'invites',case when sid is not null then (select jsonb_agg(i) from public.story_invites i where i.story_id=s.id) end,
   'total',(select count(*) from public.story_messages where story_id=s.id),
   'actions',(select count(*) from public.story_messages where story_id=s.id and type='character'),
   'latest',(select jsonb_build_object('content',left(content,180),'created_at',created_at) from public.story_messages
             where story_id=s.id order by created_at desc,id desc limit 1),
   'messages',case when sid is not null then
     (select jsonb_agg(to_jsonb(m) || jsonb_build_object('votes',
       (select jsonb_agg(v) from public.message_votes v where v.message_id=m.id)) order by m.created_at,m.id)
      from public.story_messages m where m.story_id=s.id) end
 ) order by s.created_at desc),'[]'::jsonb) from public.stories s where sid is null or s.id=sid
$$;
-- The anon role needs column access for the joins. Existing users RLS
-- still suppresses profile rows for guests.
grant select (id,username) on public.users to anon;
grant execute on function public.eventfy_read(uuid) to anon,authenticated;
create function public.eventfy_rankings() returns table("userId" uuid,handle text,"displayName" text,
 "isDemo" boolean,karma bigint,"actionsPenned" bigint,"charactersCreated" bigint,"storiesCompleted" bigint)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select c.user_id,coalesce(u.username,'Player'),coalesce(u.username,'Player'),false,
   sum(c.karma_points),sum((select count(*) from public.story_messages m where m.character_id=c.id))::bigint,
   count(*),count(distinct s.id) filter(where s.status='completed')
 from public.characters c join public.stories s on s.id=c.story_id left join public.users u on u.id=c.user_id
 group by c.user_id,u.username order by 5 desc limit 100
$$;
grant execute on function public.eventfy_rankings() to anon,authenticated;
commit;
