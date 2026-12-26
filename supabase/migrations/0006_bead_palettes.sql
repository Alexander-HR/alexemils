create table public.bead_palettes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  colors jsonb not null check (jsonb_typeof(colors) = 'array' and jsonb_array_length(colors) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index bead_palettes_user_id on public.bead_palettes (user_id, updated_at desc);

create function public.touch_bead_palette()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'A bead palette cannot change owner';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger bead_palettes_before_update
  before update on public.bead_palettes
  for each row execute function public.touch_bead_palette();

alter table public.bead_palettes enable row level security;

create policy "users read own bead palettes" on public.bead_palettes
  for select to authenticated
  using (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy "users insert own bead palettes" on public.bead_palettes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy "users update own bead palettes" on public.bead_palettes
  for update to authenticated
  using (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

create policy "users delete own bead palettes" on public.bead_palettes
  for delete to authenticated
  using (
    user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

grant select, insert, update, delete on public.bead_palettes to authenticated;
