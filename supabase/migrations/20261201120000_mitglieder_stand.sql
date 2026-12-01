-- Mitglieder-Übersicht für die interne Seite /intern/mitglieder/ der Website.
--
-- Nur für Admins (profiles.is_admin) – die Prüfung steckt in der Funktion, die
-- Website selbst kann nichts erzwingen. Ohne Anmeldung (anon) nicht aufrufbar.
-- Das Review-Konto zählt nirgends mit (wie in allen Ranglisten der App).
-- Alle Tage in Europe/Berlin.

create or replace function public.club_admin_mitglieder_stand(p_tage int default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_heute date := (now() at time zone 'Europe/Berlin')::date;
  v_review uuid := public.club_reviewkonto_id();
  v_tage int := greatest(7, least(coalesce(p_tage, 90), 400));
begin
  if not public.is_club_admin() then
    raise exception 'Nicht berechtigt';
  end if;

  return (
    with m as (
      select p.id, p.display_name, p.username, p.app_plattform, p.app_version,
             p.created_at, (p.created_at at time zone 'Europe/Berlin')::date as reg_tag,
             greatest(p.app_stand_at, p.last_sync_at) as zuletzt
      from public.profiles p
      where v_review is null or p.id <> v_review
    ),
    s as (
      select l.user_id, l.date, l.steps
      from public.step_logs l join m on m.id = l.user_id
      where l.date > v_heute - v_tage and l.steps > 0
    ),
    tage as (
      select d::date as tag from generate_series(v_heute - v_tage + 1, v_heute, interval '1 day') d
    )
    select jsonb_build_object(
      'stand', now(),
      'summe', (select jsonb_build_object(
          'gesamt', count(*),
          'ios', count(*) filter (where app_plattform = 'ios'),
          'android', count(*) filter (where app_plattform = 'android'),
          'ohne', count(*) filter (where app_plattform is null),
          'neu_heute', count(*) filter (where reg_tag = v_heute),
          'neu_7', count(*) filter (where reg_tag > v_heute - 7),
          'neu_30', count(*) filter (where reg_tag > v_heute - 30),
          'premium', count(*) filter (where public.club_ist_premium(id)),
          'aktiv_heute', (select count(*) from s where date = v_heute),
          'aktiv_7', (select count(distinct user_id) from s where date > v_heute - 7),
          'aktiv_30', (select count(distinct user_id) from s where date > v_heute - 30)
        ) from m),
      'tage', (select coalesce(jsonb_agg(jsonb_build_object(
          'tag', t.tag,
          'neu', (select count(*) from m where m.reg_tag = t.tag),
          'neu_ios', (select count(*) from m where m.reg_tag = t.tag and m.app_plattform = 'ios'),
          'neu_android', (select count(*) from m where m.reg_tag = t.tag and m.app_plattform = 'android'),
          'gesamt', (select count(*) from m where m.reg_tag <= t.tag),
          'aktiv', (select count(*) from s where s.date = t.tag)
        ) order by t.tag), '[]'::jsonb) from tage t),
      'mitglieder', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', coalesce(nullif(trim(m.display_name), ''), m.username, 'Mitglied'),
          'registriert', m.created_at,
          'plattform', m.app_plattform,
          'version', m.app_version,
          'zuletzt', m.zuletzt,
          'heute', (select s.steps from s where s.user_id = m.id and s.date = v_heute),
          'tage_7', (select count(*) from s where s.user_id = m.id and s.date > v_heute - 7),
          'premium', public.club_ist_premium(m.id),
          'geworben_von', (select coalesce(nullif(trim(w.display_name), ''), w.username)
                           from public.club_referrals r join public.profiles w on w.id = r.referrer_id
                           where r.referred_id = m.id limit 1)
        ) order by m.created_at desc), '[]'::jsonb) from m)
    )
  );
end;
$$;

revoke all on function public.club_admin_mitglieder_stand(int) from public, anon;
grant execute on function public.club_admin_mitglieder_stand(int) to authenticated;
