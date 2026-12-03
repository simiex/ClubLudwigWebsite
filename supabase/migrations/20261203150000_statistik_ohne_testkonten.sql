-- Testkonten zählen in der internen Statistik nirgends mit (wie das Review-Konto).
-- Liste von Hand: neue Testkonten einfach eintragen. Eigene Tabelle ohne Lese-Regeln.
-- Außerdem: „Aktiv heute“ als Anteil nicht mehr an allen Mitgliedern gemessen, sondern an
-- denen, die in den letzten 30 Tagen gelaufen sind (`aktiv_30`) – nie Gelaufene und
-- eingeschlafene alte Konten (skymarshall82, crawlerrobo, jfrenzi85 …) verwässern sonst.
-- Dazu `nie_gelaufen` (seit der Registrierung kein Tag mit Schritten) für die Kachel.

create table if not exists public.club_statistik_ohne (
  user_id uuid primary key references auth.users(id) on delete cascade,
  grund text
);
alter table public.club_statistik_ohne enable row level security;
revoke all on public.club_statistik_ohne from public, anon, authenticated;

insert into public.club_statistik_ohne (user_id, grund)
select id, 'Testkonto' from public.profiles
where display_name in ('freiburg.zarro', 'simon.lanzrath', 'apletest', 'testuser_ludwig_123', 'Test123',
                       'Testerchen', 'Android Simon', 'Tablet', 'Piz')
on conflict do nothing;

create or replace function public.club_statistik_zaehlt(p_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select (public.club_reviewkonto_id() is null or p_id <> public.club_reviewkonto_id())
     and not exists (select 1 from public.club_statistik_ohne o where o.user_id = p_id);
$$;
revoke all on function public.club_statistik_zaehlt(uuid) from public, anon;
grant execute on function public.club_statistik_zaehlt(uuid) to authenticated;

do $$
declare
  f text;
  alt text;
begin
  -- Mitglieder-Stand
  f := pg_get_functiondef('public.club_admin_mitglieder_stand(int)'::regprocedure);
  alt := f;
  f := replace(f, 'where v_review is null or p.id <> v_review', 'where public.club_statistik_zaehlt(p.id)');
  f := replace(f, $a$'aktiv_30', (select count(distinct user_id) from s where date > v_heute - 30)$a$,
    $a$'aktiv_30', (select count(distinct user_id) from s where date > v_heute - 30),
          'nie_gelaufen', count(*) filter (where not exists (select 1 from public.step_logs l2
                            where l2.user_id = m.id and l2.steps > 0 and l2.date >= m.reg_tag))$a$);
  if f = alt or position('nie_gelaufen' in f) = 0 or position('club_statistik_zaehlt(p.id)' in f) = 0 then
    raise exception 'club_admin_mitglieder_stand: Patch passte nicht';
  end if;
  execute f;

  -- Statistik
  f := pg_get_functiondef('public.club_admin_statistik(int)'::regprocedure);
  alt := f;
  f := replace(f, 'from public.profiles p where v_review is null or p.id <> v_review',
                  'from public.profiles p where public.club_statistik_zaehlt(p.id)');
  if f = alt then
    raise exception 'club_admin_statistik: Patch passte nicht';
  end if;
  execute f;
end $$;
