-- 僅供全新、尚未建立 lyrics 的專案執行一次。已照先前教學建表者不用重跑。
begin;

-- 一個帳號可以有多首作品；作品 ID 沿用本機字串，兼容舊版非 UUID ID。
create table public.lyrics (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 200),
  content jsonb not null default '{}'::jsonb
    check (jsonb_typeof(content) = 'object'),
  first_written_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  revision_count bigint not null default 0 check (revision_count >= 0),
  revision_history_complete boolean not null default true,
  version bigint not null default 1 check (version >= 1),
  deleted_at timestamptz,
  primary key (user_id, id)
);

-- 匿名訪客不得讀寫；已登入者只取得必要的表級權限。
alter table public.lyrics enable row level security;
revoke all on table public.lyrics from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update on table public.lyrics to authenticated;

create policy lyrics_select_own
on public.lyrics for select to authenticated
using ((select auth.uid()) = user_id);

create policy lyrics_insert_own
on public.lyrics for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy lyrics_update_own
on public.lyrics for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- 由資料庫管理後續修改時間、修改次數與同步版本。
-- 沒有 SECURITY DEFINER；依呼叫者權限及 RLS 執行。
create function public.cijian_lyrics_guard_v1()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  content_changed boolean;
begin
  if TG_OP = 'INSERT' then
    -- 第一次上傳為版本 1；匯入的歷史時間及次數可保留。
    NEW.version := 1;
    return NEW;
  end if;

  if NEW.user_id is distinct from OLD.user_id
     or NEW.id is distinct from OLD.id then
    raise exception '作品 ID 與擁有者不得修改';
  end if;

  -- 第一次寫下與建立時間不因後續儲存而重設。
  NEW.first_written_at := OLD.first_written_at;
  NEW.created_at := OLD.created_at;
  NEW.revision_history_complete := OLD.revision_history_complete;

  -- 純顯示偏好（字級、行距等 prefs）不計入文字修改次數。
  content_changed := (NEW.content - 'prefs')
                     is distinct from (OLD.content - 'prefs');

  if content_changed
     or NEW.deleted_at is distinct from OLD.deleted_at then
    NEW.updated_at := clock_timestamp();
  else
    NEW.updated_at := OLD.updated_at;
  end if;

  NEW.revision_count := OLD.revision_count
                        + case when content_changed then 1 else 0 end;

  if NEW.content is distinct from OLD.content
     or NEW.deleted_at is distinct from OLD.deleted_at then
    NEW.version := OLD.version + 1;
  else
    NEW.version := OLD.version;
  end if;

  return NEW;
end;
$$;

create trigger cijian_lyrics_guard_v1
before insert or update on public.lyrics
for each row execute function public.cijian_lyrics_guard_v1();

-- 不動到其他資料表；僅將 lyrics 加入既有 Realtime publication。
do $$
begin
  if not exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    raise exception '找不到 supabase_realtime，請確認專案 Realtime 設定';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'lyrics'
  ) then
    alter publication supabase_realtime add table public.lyrics;
  end if;
end;
$$;

commit;
