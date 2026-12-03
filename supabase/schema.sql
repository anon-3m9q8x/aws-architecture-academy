-- Academy-only table and function; existing NutriPath data is not changed.
-- Run once in the Supabase SQL Editor. Safe to rerun for this schema version.
create table if not exists public.academy_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint academy_data_shape check (
    jsonb_typeof(data) = 'object'
    and data ?& array['format', 'records']
    and coalesce(data ->> 'format', '') = 'aws-academy-v1'
    and jsonb_typeof(data -> 'records') = 'object'
    and octet_length(data::text) <= 4194304
  )
);

alter table public.academy_accounts enable row level security;
revoke all on public.academy_accounts from public, anon, authenticated;
grant select, insert, update on public.academy_accounts to authenticated;

drop policy if exists "Read own Academy data" on public.academy_accounts;
create policy "Read own Academy data" on public.academy_accounts
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Insert own Academy data" on public.academy_accounts;
create policy "Insert own Academy data" on public.academy_accounts
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Update own Academy data" on public.academy_accounts;
create policy "Update own Academy data" on public.academy_accounts
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Compare-and-swap prevents two devices silently overwriting each other.
-- SECURITY INVOKER keeps RLS enforced, including for calls to this RPC.
create or replace function public.save_academy_state(
  p_data jsonb, p_expected_revision bigint, p_user_id uuid
) returns setof public.academy_accounts
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or uid is distinct from p_user_id then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expected_revision = 0 then
    return query insert into public.academy_accounts (user_id, data)
      values (uid, p_data) on conflict (user_id) do nothing returning *;
  else
    return query update public.academy_accounts
      set data = p_data, revision = revision + 1, updated_at = now()
      where user_id = uid and revision = p_expected_revision returning *;
  end if;
  if not found then
    raise exception 'Data changed on another device' using errcode = 'PT409';
  end if;
end;
$$;

revoke all on function public.save_academy_state(jsonb, bigint, uuid) from public, anon;
grant execute on function public.save_academy_state(jsonb, bigint, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- アカウント名の重複防止: 1 つの名前は 1 人だけが使える。
-- 名前は大文字小文字・全角半角・空白の違いを無視して比べる(「Taro」と「ｔａｒｏ」は同じ名前)。
-- 表は関数からだけ読み書きする(他人の名前の一覧は取得できない)。再実行しても安全。
create table if not exists public.academy_names (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  name_key text not null unique,
  updated_at timestamptz not null default now()
);
alter table public.academy_names enable row level security;
revoke all on public.academy_names from public, anon, authenticated;

create or replace function public.academy_name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select lower(normalize(regexp_replace(coalesce(p_name, ''), '\s+', '', 'g'), NFKC))
$$;

-- 名前が空いているか(自分が使っている名前は「空いている」と答える)。未ログインでも確認できる。
create or replace function public.academy_name_available(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.academy_names n
    where n.name_key = public.academy_name_key(p_name)
      and n.user_id is distinct from auth.uid()
  )
$$;

-- 名前を自分のものとして登録する。空文字なら登録を解除する。ほかの人が使っていれば NAME_TAKEN で失敗する。
create or replace function public.claim_academy_name(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v = '' then
    delete from public.academy_names where user_id = uid;
    return '';
  end if;
  if char_length(v) > 30 or public.academy_name_key(v) = '' then
    raise exception 'NAME_INVALID' using errcode = '22023';
  end if;
  begin
    insert into public.academy_names (user_id, name, name_key)
      values (uid, v, public.academy_name_key(v))
      on conflict (user_id) do update
        set name = excluded.name, name_key = excluded.name_key, updated_at = now();
  exception when unique_violation then
    raise exception 'NAME_TAKEN' using errcode = '23505';
  end;
  return v;
end;
$$;

revoke all on function public.academy_name_key(text) from public, anon, authenticated;
revoke all on function public.academy_name_available(text) from public;
revoke all on function public.claim_academy_name(text) from public, anon;
grant execute on function public.academy_name_available(text) to anon, authenticated;
grant execute on function public.claim_academy_name(text) to authenticated;

-- すでに設定済みの名前を登録する(同じ名前が複数あるときは、先に更新した人のものにする)。
insert into public.academy_names (user_id, name, name_key)
select a.user_id, left(btrim(a.data -> 'records' -> 'aaa.profile.v1' ->> 'name'), 30),
       public.academy_name_key(left(btrim(a.data -> 'records' -> 'aaa.profile.v1' ->> 'name'), 30))
from public.academy_accounts a
where public.academy_name_key(a.data -> 'records' -> 'aaa.profile.v1' ->> 'name') <> ''
order by a.updated_at
on conflict do nothing;
