-- Community votes: longevity, trail and best season per scent.
--
-- Apply once in the Supabase SQL editor (or as a migration) for the
-- project the explorer syncs to. Until it is applied the client
-- degrades gracefully: votes stay on the device and the profile says
-- community results are not available yet. Nothing is backfilled and
-- no result is ever seeded.
--
-- Design:
--   * One vote per account, scent and dimension (the primary key), so
--     results cannot be stuffed by repeat voting. Casting therefore
--     requires sign-in; reading aggregates does not.
--   * The table itself is unreachable from the API: row level
--     security is on, no policies exist, and table privileges are
--     revoked. The only paths in or out are the two functions below,
--     which never return another voter's identity.
--   * Aggregates are suppressed below 5 voters per dimension, on the
--     server as well as the client, so a small result is neither
--     noise presented as fact nor near-identifying.
--   * Casting is rate limited per account. There is no free text,
--     no scent creation and nothing to moderate beyond the fixed
--     vocabularies enforced by the check constraints.

create table if not exists public.scent_votes (
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  scent_id text not null
    check (scent_id ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  dimension text not null
    check (dimension in ('longevity', 'sillage', 'season')),
  value text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, scent_id, dimension),
  check (
    (dimension in ('longevity', 'sillage')
      and value in ('Light', 'Moderate', 'Strong', 'Very Strong'))
    or (dimension = 'season'
      and value in ('Spring', 'Summer', 'Autumn', 'Winter'))
  )
);

create index if not exists scent_votes_scent_dimension_idx
  on public.scent_votes (scent_id, dimension);
create index if not exists scent_votes_user_updated_idx
  on public.scent_votes (user_id, updated_at);

alter table public.scent_votes enable row level security;
revoke all on table public.scent_votes from anon, authenticated;

-- Anonymous-safe read: thresholded totals per dimension plus, when
-- signed in, the caller's own votes so another device can show them.
create or replace function public.scent_vote_summary(p_scent_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'summary', coalesce((
      select jsonb_object_agg(dimension, payload)
      from (
        select
          dimension,
          case
            when total >= 5 then jsonb_build_object(
              'total', total,
              'counts', counts
            )
            else jsonb_build_object('total', null, 'counts', '{}'::jsonb)
          end as payload
        from (
          select
            dimension,
            count(*)::integer as total,
            jsonb_object_agg(value, votes) as counts
          from (
            select dimension, value, count(*)::integer as votes
            from public.scent_votes
            where scent_id = p_scent_id
            group by dimension, value
          ) per_value
          group by dimension
        ) per_dimension
      ) thresholded
    ), '{}'::jsonb),
    'mine', coalesce((
      select jsonb_object_agg(dimension, value)
      from public.scent_votes
      where scent_id = p_scent_id and user_id = auth.uid()
    ), '{}'::jsonb)
  )
  where p_scent_id ~ '^[a-z0-9][a-z0-9-]{0,119}$';
$$;

-- Cast, change or retract (p_value null) the caller's vote, then
-- return the same shape as scent_vote_summary so the client can re-render
-- from the server's numbers rather than adjusting its own copy.
create or replace function public.cast_scent_vote(
  p_scent_id text,
  p_dimension text,
  p_value text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_recent integer;
begin
  if v_user_id is null then
    raise exception 'Sign in to vote' using errcode = '42501';
  end if;
  if p_scent_id !~ '^[a-z0-9][a-z0-9-]{0,119}$' then
    raise exception 'Unknown scent' using errcode = '22023';
  end if;
  if p_dimension not in ('longevity', 'sillage', 'season') then
    raise exception 'Unknown vote' using errcode = '22023';
  end if;
  if p_value is not null and not (
    (p_dimension in ('longevity', 'sillage')
      and p_value in ('Light', 'Moderate', 'Strong', 'Very Strong'))
    or (p_dimension = 'season'
      and p_value in ('Spring', 'Summer', 'Autumn', 'Winter'))
  ) then
    raise exception 'Unknown vote value' using errcode = '22023';
  end if;

  -- Generous for a person working through their shelf, useless for
  -- a script: at most 60 cast/change/retract writes per hour. The
  -- primary key already caps each scent at one vote per dimension.
  select count(*) into v_recent
  from public.scent_votes
  where user_id = v_user_id
    and updated_at > now() - interval '1 hour';
  if v_recent >= 60 then
    raise exception 'Too many votes; try again later' using errcode = '54000';
  end if;

  if p_value is null then
    delete from public.scent_votes
    where user_id = v_user_id
      and scent_id = p_scent_id
      and dimension = p_dimension;
  else
    insert into public.scent_votes (user_id, scent_id, dimension, value)
    values (v_user_id, p_scent_id, p_dimension, p_value)
    on conflict (user_id, scent_id, dimension) do update
      set value = excluded.value, updated_at = now()
      where public.scent_votes.value is distinct from excluded.value;
  end if;

  return public.scent_vote_summary(p_scent_id);
end;
$$;

-- Used by "Delete synced data": removes every vote the caller cast.
create or replace function public.delete_my_scent_votes()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your votes' using errcode = '42501';
  end if;
  delete from public.scent_votes where user_id = auth.uid();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.scent_vote_summary(text) from public;
revoke all on function public.cast_scent_vote(text, text, text) from public;
revoke all on function public.delete_my_scent_votes() from public;
grant execute on function public.scent_vote_summary(text) to anon, authenticated;
grant execute on function public.cast_scent_vote(text, text, text) to authenticated;
grant execute on function public.delete_my_scent_votes() to authenticated;

-- Verify after applying (expect: RLS on, no policies, three functions):
--   select relrowsecurity from pg_class where relname = 'scent_votes';
--   select count(*) from pg_policies where tablename = 'scent_votes';
--   select proname from pg_proc
--   where pronamespace = 'public'::regnamespace
--     and proname in ('scent_vote_summary', 'cast_scent_vote', 'delete_my_scent_votes');
--
-- Rollback (removes all votes):
--   drop function if exists public.delete_my_scent_votes();
--   drop function if exists public.cast_scent_vote(text, text, text);
--   drop function if exists public.scent_vote_summary(text);
--   drop table if exists public.scent_votes;
