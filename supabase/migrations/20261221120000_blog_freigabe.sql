-- Blog: Freigabe der Entwürfe (Simon, 21.12.2026: „Blogposts … Wie können wir das automatisieren?“).
--
-- Ablauf: Die geplante Claude-Aufgabe „Club Ludwig: Blog schreiben“ legt einen Entwurf als src/blog/<slug>.md
-- mit `entwurf: true` an (Vorschau unter /blog/entwurf/<slug>/) und meldet ihn mit club_blog_entwurf_melden –
-- Simon bekommt einen Push. In /intern/#blog urteilt Simon (club_blog_urteilen): frei, überarbeiten (mit Notiz)
-- oder verwerfen. Beim nächsten Lauf liest die Aufgabe die offenen Urteile (erledigt_at is null), veröffentlicht,
-- überarbeitet oder löscht und setzt erledigt_at.
--
-- Tabelle ohne Lese-Regeln: Mitglieder sehen nichts, Admins nur über die Funktionen, die Aufgabe per SQL.

create table if not exists public.club_blog_urteile (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 90),
  titel text check (char_length(titel) <= 200),
  urteil text not null default 'offen' check (urteil in ('offen', 'frei', 'ueberarbeiten', 'verwerfen')),
  notiz text check (char_length(notiz) <= 2000),
  gemeldet_at timestamptz not null default now(),
  geurteilt_at timestamptz,
  von uuid references auth.users (id) on delete set null,
  erledigt_at timestamptz
);

alter table public.club_blog_urteile enable row level security;

-- Neuer oder überarbeiteter Entwurf: zurück auf „offen“ und Push an Simon. Nur für die Datenbank (die Aufgabe).
create or replace function public.club_blog_entwurf_melden(p_slug text, p_titel text, p_neu boolean default true)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_catalog' as $$
declare
  v_simon constant uuid := 'fb8c976f-bbc6-4cc3-95ab-6a63b05642ff';
  v_titel text := left(btrim(coalesce(p_titel, '')), 200);
  v_ziel jsonb;
begin
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return jsonb_build_object('fehler', 'adresse'); end if;
  insert into public.club_blog_urteile (slug, titel, urteil, notiz, gemeldet_at, geurteilt_at, von, erledigt_at)
  values (p_slug, v_titel, 'offen', null, now(), null, null, null)
  on conflict (slug) do update set titel = excluded.titel, urteil = 'offen', gemeldet_at = now(),
    geurteilt_at = null, von = null, erledigt_at = null;
  begin
    select jsonb_agg(jsonb_build_object('to', tok.token, 'sound', 'default',
             'title', case when p_neu then 'Blog-Entwurf zum Prüfen ✍️' else 'Blog-Entwurf überarbeitet ✍️' end,
             'body', v_titel || ' – freigeben unter clubludwig.app/intern/#blog',
             'data', jsonb_build_object()))
      into v_ziel from public.club_push_tokens tok where tok.user_id = v_simon;
    if v_ziel is not null then
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := v_ziel,
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'));
    end if;
  exception when others then
    raise warning 'Blog-Push: %', sqlerrm;
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Urteil aus /intern/#blog – nur Admins.
create or replace function public.club_blog_urteilen(p_slug text, p_urteil text, p_notiz text default null)
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_catalog' as $$
declare
  v_notiz text := nullif(left(btrim(coalesce(p_notiz, '')), 2000), '');
begin
  if not public.is_club_admin() then raise exception 'nicht erlaubt'; end if;
  if p_urteil not in ('frei', 'ueberarbeiten', 'verwerfen') then return jsonb_build_object('fehler', 'urteil'); end if;
  if p_urteil = 'ueberarbeiten' and v_notiz is null then return jsonb_build_object('fehler', 'notiz'); end if;
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then return jsonb_build_object('fehler', 'adresse'); end if;
  insert into public.club_blog_urteile (slug, urteil, notiz, gemeldet_at, geurteilt_at, von, erledigt_at)
  values (p_slug, p_urteil, v_notiz, now(), now(), auth.uid(), null)
  on conflict (slug) do update set urteil = excluded.urteil, notiz = excluded.notiz,
    geurteilt_at = now(), von = auth.uid(), erledigt_at = null;
  return jsonb_build_object('ok', true);
end $$;

-- Stand aller Urteile für /intern/#blog – nur Admins.
create or replace function public.club_blog_urteile_liste()
returns jsonb
language plpgsql security definer set search_path to 'public', 'pg_catalog' as $$
begin
  if not public.is_club_admin() then raise exception 'nicht erlaubt'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('slug', u.slug, 'titel', u.titel, 'urteil', u.urteil, 'notiz', u.notiz,
             'gemeldet_at', u.gemeldet_at, 'geurteilt_at', u.geurteilt_at, 'erledigt_at', u.erledigt_at)
             order by u.gemeldet_at desc)
    from public.club_blog_urteile u), '[]'::jsonb);
end $$;

revoke all on table public.club_blog_urteile from public, anon, authenticated;
revoke all on function public.club_blog_entwurf_melden(text, text, boolean) from public, anon, authenticated;
revoke all on function public.club_blog_urteilen(text, text, text) from public, anon;
revoke all on function public.club_blog_urteile_liste() from public, anon;
grant execute on function public.club_blog_urteilen(text, text, text) to authenticated;
grant execute on function public.club_blog_urteile_liste() to authenticated;
