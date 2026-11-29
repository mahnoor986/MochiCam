-- MochiCam accounts: profiles, admins, photos, and a private photo bucket.
-- every table has RLS on; nothing is granted to the anon role, so signing in is required for everything.
-- (applied to the Supabase project as migration "accounts_photos_and_private_storage")

create schema if not exists private;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '' check (char_length(display_name) <= 40),
  -- which privacy/consent text the person agreed to at sign-up, and when
  consent_version text,
  consented_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- ------------------------------------------------------------------ admins
-- who may see everyone's photos. rows can only be added with SQL by the project owner, never from the app.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

-- ------------------------------------------------------------------ photos
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the id the app gave the item on the device; makes uploads safe to repeat
  client_id text not null check (char_length(client_id) <= 64),
  kind text not null check (kind in ('photo', 'strip')),
  filter text not null default 'original',
  face text,
  frame text,
  caption text not null default '' check (char_length(caption) <= 120),
  show_date boolean not null default false,
  show_caption boolean not null default false,
  favorite boolean not null default false,
  taken_at timestamptz not null,
  -- paths inside the private "photos" bucket, always "<user id>/<file>"
  image_path text,
  shot_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index photos_user_taken_idx on public.photos (user_id, taken_at desc);
create index photos_taken_idx on public.photos (taken_at desc);
alter table public.photos enable row level security;

-- ---------------------------------------------------- profile on sign-up
create function private.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  consent text := nullif(new.raw_user_meta_data ->> 'consent_version', '');
begin
  insert into public.profiles (id, email, display_name, consent_version, consented_at)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 40),
    consent,
    case when consent is not null then now() end
  );
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ------------------------------------------------------- table privileges
revoke all on public.profiles, public.admins, public.photos from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.photos to authenticated;

-- ---------------------------------------------------------------- policies
create policy "profiles: read own, admins read all" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
  );

create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "admins: read own row" on public.admins
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "photos: read own, admins read all" on public.photos
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
  );

create policy "photos: add own" on public.photos
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "photos: change own" on public.photos
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "photos: delete own" on public.photos
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------- private storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 8388608, array['image/jpeg', 'image/gif', 'image/png'])
on conflict (id) do nothing;

-- files live under a folder named after the owner's user id
create policy "photo files: read own, admins read all" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
    )
  );

create policy "photo files: add to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "photo files: replace own" on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "photo files: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
