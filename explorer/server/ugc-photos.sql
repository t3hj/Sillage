-- User-submitted bottle photos: a wearer's own photograph of their own
-- bottle, offered under an explicit CC BY 4.0 grant, moderated before
-- anything is published. Flow and moderation checklist:
-- docs/ugc-bottle-photos.md. Client validation lives in
-- explorer/dist/ugc-photo.mjs; the constraints below mirror it so a
-- hand-crafted request cannot skip a check the form makes.
--
-- Apply once in the Supabase SQL editor (or as a migration) for the
-- project the explorer syncs to. Until it is applied there is nowhere
-- for a submission to go, so the client must keep the submission entry
-- point hidden rather than collecting photos it cannot store.
--
-- Design:
--   * Nothing auto-publishes. A signed-in wearer can only insert their
--     own row, and a trigger forces it to pending-moderation with no
--     reviewer fields, whatever the request claimed.
--   * Pending and rejected rows are never public. The table itself is
--     readable only by its submitter; approved photos are read through
--     the ugc_bottle_photos_approved view, which exposes only the
--     credit and licence columns the catalogue renders — never the
--     submitter's account id, note or storage path.
--   * There is no update policy and no update grant, so no client can
--     approve, reject or edit a submission, including its own.
--     Moderation is done with the service-role key (which bypasses
--     row level security) from a trusted tool or the SQL editor, never
--     from the browser. If a moderator role is added later, give it an
--     update policy keyed on an app_metadata claim and keep the
--     transition checks below; do not widen the authenticated role.
--   * The image bytes live in a private storage bucket under the
--     submitter's own folder. Only the EXIF-stripped published copy of
--     an approved photo becomes public, through the reviewed ingest
--     into photos.json — the original upload is never served.
--   * One pending submission per wearer and scent, and at most ten
--     submissions per wearer per day: generous for someone working
--     through their shelf, useless for flooding the review queue.

create table if not exists public.ugc_bottle_photos (
  id uuid primary key default gen_random_uuid(),
  submitter_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  scent_id text not null
    check (scent_id ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  credit_name text not null
    check (char_length(btrim(credit_name)) between 1 and 80)
    check (credit_name !~ '[<>]')
    check (credit_name !~* 'https?://')
    check (credit_name !~ '^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]{2,}$'),
  -- The grant the submitter ticked. Fixed values, not free text: a row
  -- that does not carry the CC BY 4.0 grant cannot exist.
  licence text not null default 'CC BY 4.0'
    check (licence = 'CC BY 4.0'),
  licence_url text not null
    default 'https://creativecommons.org/licenses/by/4.0/'
    check (licence_url = 'https://creativecommons.org/licenses/by/4.0/'),
  own_photo_attested boolean not null check (own_photo_attested),
  not_ai_generated_attested boolean not null
    check (not_ai_generated_attested),
  cc_by_grant boolean not null check (cc_by_grant),
  image_format text not null
    check (image_format in ('jpeg', 'png', 'webp')),
  byte_size bigint not null
    check (byte_size > 0 and byte_size <= 15000000),
  width integer,
  height integer,
  -- Private bucket path, e.g. <submitter-uuid>/<submission-uuid>.jpg.
  -- The storage policies below keep uploads inside the owner's folder;
  -- this check keeps the recorded path a plain relative object name.
  storage_path text not null unique
    check (storage_path ~ '^[A-Za-z0-9][A-Za-z0-9/_-]*\.(jpg|jpeg|png|webp)$'),
  submitter_note text
    check (submitter_note is null or char_length(submitter_note) <= 280),
  status text not null default 'pending-moderation'
    check (status in ('pending-moderation', 'approved', 'rejected', 'removed')),
  exact_variant_confirmed boolean not null default false,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  moderation_reason text
    check (moderation_reason is null
      or char_length(btrim(moderation_reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Dimensions are both-or-neither and, when present, inside the same
  -- bounds the reviewed ingest enforces on the bytes themselves.
  check (
    (width is null and height is null)
    or (
      width between 1 and 12000
      and height between 1 and 12000
      and greatest(width, height) >= 360
      and least(width, height) >= 230
      and width::numeric / height between 0.4 and 2.5
    )
  ),
  -- The moderation states, enforced whatever wrote the row: pending
  -- has no reviewer, approved has a reviewer who confirmed the exact
  -- variant, and rejected or removed always says why.
  check (
    (status = 'pending-moderation'
      and not exact_variant_confirmed
      and reviewed_by is null
      and reviewed_at is null
      and moderation_reason is null)
    or (status = 'approved'
      and exact_variant_confirmed
      and reviewed_by is not null
      and reviewed_at is not null)
    or (status in ('rejected', 'removed')
      and reviewed_by is not null
      and reviewed_at is not null
      and moderation_reason is not null)
  )
);

-- The review queue, the catalogue lookup and the per-wearer history.
create index if not exists ugc_bottle_photos_queue_idx
  on public.ugc_bottle_photos (status, created_at);
create index if not exists ugc_bottle_photos_scent_status_idx
  on public.ugc_bottle_photos (scent_id, status);
create index if not exists ugc_bottle_photos_submitter_idx
  on public.ugc_bottle_photos (submitter_id, created_at);
-- Resubmitting after a rejection is fine; stacking pending copies of
-- the same bottle is not.
create unique index if not exists ugc_bottle_photos_one_pending_idx
  on public.ugc_bottle_photos (submitter_id, scent_id)
  where status = 'pending-moderation';

-- Force every client insert to be exactly what the form promises:
-- the caller's own pending submission, unattributed to any reviewer,
-- timestamped by the server. The service role (auth.uid() is null)
-- is left alone so moderation tooling can maintain rows.
create or replace function public.ugc_bottle_photos_guard_insert()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_recent integer;
begin
  if auth.uid() is not null then
    new.submitter_id := auth.uid();
    new.status := 'pending-moderation';
    new.exact_variant_confirmed := false;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.moderation_reason := null;
    new.created_at := now();
    new.updated_at := now();

    select count(*) into v_recent
    from public.ugc_bottle_photos
    where submitter_id = new.submitter_id
      and created_at > now() - interval '24 hours';
    if v_recent >= 10 then
      raise exception 'Too many photo submissions; try again tomorrow'
        using errcode = '54000';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ugc_bottle_photos_guard_insert
  on public.ugc_bottle_photos;
create trigger ugc_bottle_photos_guard_insert
  before insert on public.ugc_bottle_photos
  for each row execute function public.ugc_bottle_photos_guard_insert();

create or replace function public.ugc_bottle_photos_touch()
returns trigger
language plpgsql
volatile
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ugc_bottle_photos_touch
  on public.ugc_bottle_photos;
create trigger ugc_bottle_photos_touch
  before update on public.ugc_bottle_photos
  for each row execute function public.ugc_bottle_photos_touch();

alter table public.ugc_bottle_photos enable row level security;
revoke all on table public.ugc_bottle_photos from anon, authenticated;
-- No update grant at all: moderation is service-role only (see above).
grant select, insert, delete on table public.ugc_bottle_photos
  to authenticated;

drop policy if exists "submit own pending bottle photo"
  on public.ugc_bottle_photos;
create policy "submit own pending bottle photo"
  on public.ugc_bottle_photos
  for insert
  to authenticated
  with check (
    submitter_id = auth.uid()
    and status = 'pending-moderation'
    and not exact_variant_confirmed
    and reviewed_by is null
    and reviewed_at is null
    and moderation_reason is null
  );

-- A submitter can follow their own submissions through moderation.
-- Nobody else can read the table: there is deliberately no policy
-- covering another wearer's pending or rejected row.
drop policy if exists "read own bottle photo submissions"
  on public.ugc_bottle_photos;
create policy "read own bottle photo submissions"
  on public.ugc_bottle_photos
  for select
  to authenticated
  using (submitter_id = auth.uid());

-- Withdrawing a submission that is not published. An approved row is
-- part of the catalogue's provenance record, so taking one down goes
-- through moderation (status "removed"), not a silent delete.
drop policy if exists "withdraw own unpublished bottle photo"
  on public.ugc_bottle_photos;
create policy "withdraw own unpublished bottle photo"
  on public.ugc_bottle_photos
  for delete
  to authenticated
  using (
    submitter_id = auth.uid()
    and status in ('pending-moderation', 'rejected')
  );

-- Approved photos, public read. The view runs with its owner's rights
-- and is the only public path to the table; it filters to approved,
-- exact-variant-confirmed rows and exposes only the columns the
-- catalogue renders (credit and licence included).
create or replace view public.ugc_bottle_photos_approved as
  select
    id,
    scent_id,
    credit_name,
    licence,
    licence_url,
    image_format,
    width,
    height,
    created_at,
    reviewed_at
  from public.ugc_bottle_photos
  where status = 'approved'
    and exact_variant_confirmed;

revoke all on table public.ugc_bottle_photos_approved
  from anon, authenticated;
grant select on table public.ugc_bottle_photos_approved
  to anon, authenticated;

-- The original uploads. Private bucket: no public URL, reads only by
-- the owner (and the service role, for moderation). The published
-- copy of an approved photo is a separate, EXIF-stripped file made by
-- the reviewed ingest; this bucket is never served to visitors.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ugc-bottle-photos',
  'ugc-bottle-photos',
  false,
  15000000,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "upload own bottle photo" on storage.objects;
create policy "upload own bottle photo"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'ugc-bottle-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "read own bottle photo upload" on storage.objects;
create policy "read own bottle photo upload"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'ugc-bottle-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- No storage update or delete policy: replacing or removing an upload
-- is a moderation action (service role), so the bytes a reviewer
-- approved are the bytes on record.

-- Verify after applying (expect: RLS on, three table policies, no
-- update policy, the approved view readable, the bucket private):
--   select relrowsecurity from pg_class where relname = 'ugc_bottle_photos';
--   select policyname, cmd from pg_policies
--   where tablename = 'ugc_bottle_photos' order by policyname;
--   select id, public, file_size_limit from storage.buckets
--   where id = 'ugc-bottle-photos';
--   select count(*) from public.ugc_bottle_photos_approved;
--
-- Rollback (removes all submissions; delete the bucket's objects in
-- the dashboard first, then the bucket):
--   drop view if exists public.ugc_bottle_photos_approved;
--   drop policy if exists "read own bottle photo upload" on storage.objects;
--   drop policy if exists "upload own bottle photo" on storage.objects;
--   drop table if exists public.ugc_bottle_photos;
--   drop function if exists public.ugc_bottle_photos_guard_insert();
--   drop function if exists public.ugc_bottle_photos_touch();
