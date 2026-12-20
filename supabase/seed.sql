-- The first two records have already been created on the existing remote project.
-- This seed is for reproducible new environments only.
insert into public.sports (slug,name,launch_status,theme)
values ('football','Football','active','{"environment":"stadium_tunnel"}'::jsonb)
on conflict (slug) do nothing;
insert into public.universes(sport_id,slug,title,synopsis,status)
select id,'ironhawks','Bay City Ironhawks','Fictional football universe for The Late Bloom','draft'
from public.sports where slug='football'
on conflict(slug) do nothing;
