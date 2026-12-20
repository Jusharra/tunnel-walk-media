-- Client writes from the intermediate draft schema are disabled until a validated Edge API exists.
do $$ declare tbl text; begin
foreach tbl in array array['sports','universes','world_entities','story_arcs','episodes','episode_entities','media_assets','distribution_posts'] loop
execute format('drop policy if exists editor_insert on public.%I',tbl);
execute format('drop policy if exists editor_update on public.%I',tbl);
end loop; end $$;
revoke insert,update on public.sports,public.universes,public.world_entities,public.story_arcs,public.episodes,public.episode_entities,public.media_assets,public.distribution_posts from authenticated;
alter table public.story_arcs add column if not exists migration_source jsonb;
alter table public.episodes add column if not exists migration_source jsonb;
alter table public.distribution_posts add column if not exists migration_source jsonb;
