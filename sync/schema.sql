-- Fach für die Gym-App: speichert nur Geheimtext. Mehrfach ausführbar.
-- Legt genau eine Tabelle und zwei Funktionen an, alles andere im Projekt bleibt unberührt.
create table if not exists public.gym_fach (
  id text primary key,
  blob text not null,
  vorher text,
  at timestamptz default now(),
  bis timestamptz -- Ablaufdatum: WHOOP-Werte dürfen nicht dauerhaft liegen bleiben
);

-- Zeilenschutz an und KEINE Regeln: direkt kommt niemand an die Tabelle, nur über die Funktionen.
alter table public.gym_fach enable row level security;
revoke all on table public.gym_fach from public, anon, authenticated;

create or replace function public.gym_lesen(p_id text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object('blob', f.blob, 'at', f.at)
  from public.gym_fach as f
  where f.id = p_id and p_id ~ '^[0-9a-f]{32,64}$' and (f.bis is null or f.bis > now());
$$;

create or replace function public.gym_schreiben(p_id text, p_blob text, p_tage int default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  zeit timestamptz;
begin
  if p_id is null or p_id !~ '^[0-9a-f]{32,64}$' then
    raise exception 'ungueltige Kennung';
  end if;
  if p_blob is null or length(p_blob) > 1500000 then
    raise exception 'Daten fehlen oder sind zu gross';
  end if;
  -- Nacheinander schreiben, damit die Grenze von 12 Zeilen sicher hält.
  perform pg_advisory_xact_lock(hashtext('public.gym_fach'));
  delete from public.gym_fach as f where f.bis < now();
  if not exists (select 1 from public.gym_fach as f where f.id = p_id)
     and (select count(*) from public.gym_fach) >= 12 then
    raise exception 'Fach voll';
  end if;
  -- Mit Ablaufdatum wird kein voriger Stand aufgehoben.
  insert into public.gym_fach as f (id, blob, at, bis)
  values (p_id, p_blob, now(), now() + make_interval(days => p_tage))
  on conflict (id) do update set vorher = case when p_tage is null then f.blob end, blob = excluded.blob, at = now(), bis = excluded.bis
  returning f.at into zeit;
  return zeit;
end;
$$;

revoke all on function public.gym_lesen(text) from public;
revoke all on function public.gym_schreiben(text, text, int) from public;
grant execute on function public.gym_lesen(text) to anon, authenticated;
grant execute on function public.gym_schreiben(text, text, int) to anon, authenticated;

-- Damit die Schnittstelle die neuen Funktionen sofort kennt.
notify pgrst, 'reload schema';
