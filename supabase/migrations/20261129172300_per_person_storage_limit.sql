-- each person may keep up to 100 MB of photos. enforced here, in the database, so the app can't get around it.
-- to change the limit, replace the number in private.storage_limit_bytes().
-- (applied to the Supabase project as migration "per_person_storage_limit")

create function private.storage_limit_bytes() returns bigint
language sql immutable
set search_path = ''
as $$ select 104857600::bigint $$;  -- 100 MB

-- how many bytes of photo files a person has (their own folder in the bucket). SECURITY INVOKER: it only adds up
-- files the caller is already allowed to see, so it bypasses nothing.
create function private.storage_used_bytes(uid uuid) returns bigint
language sql stable security invoker
set search_path = ''
as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
  from storage.objects o
  where o.bucket_id = 'photos' and (storage.foldername(o.name))[1] = uid::text
$$;

-- the policies call these functions as the signed-in role, which needs to be allowed to run them
grant usage on schema private to authenticated;
grant execute on function private.storage_limit_bytes() to authenticated;
grant execute on function private.storage_used_bytes(uuid) to authenticated;

-- a RESTRICTIVE policy is checked on top of the existing "add to own folder" rule (both must pass), so uploads
-- stop once someone has reached their limit. deleting photos frees room again.
create policy "photo files: stop uploads at the limit" on storage.objects
  as restrictive
  for insert to authenticated
  with check (
    bucket_id <> 'photos'
    or private.storage_used_bytes((select auth.uid())) < private.storage_limit_bytes()
  );

-- what the app shows: how much you've used and your limit
create function public.my_storage() returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'used', private.storage_used_bytes((select auth.uid())),
    'limit', private.storage_limit_bytes()
  )
$$;
revoke all on function public.my_storage() from public, anon;
grant execute on function public.my_storage() to authenticated;
