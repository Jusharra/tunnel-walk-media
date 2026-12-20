create schema if not exists private;
create or replace function private.has_staff_role(allowed_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $$ select auth.uid() is not null and exists (
  select 1 from public.admin_members m
  where m.user_id = auth.uid() and m.role = any(allowed_roles)
) $$;
revoke all on function private.has_staff_role(text[]) from public;
grant usage on schema private to authenticated;
grant execute on function private.has_staff_role(text[]) to authenticated;
create policy sports_active_read on public.sports for select to anon, authenticated using (launch_status = 'active');
create policy universes_published_read on public.universes for select to anon,authenticated using (status='published');
create policy entities_published_read on public.world_entities for select to anon,authenticated using (status='published' and exists (select 1 from public.universes u where u.id=universe_id and u.status='published'));
create policy arcs_published_read on public.story_arcs for select to anon,authenticated using (status='published' and exists (select 1 from public.universes u where u.id=universe_id and u.status='published'));
create policy episodes_published_read on public.episodes for select to anon,authenticated using (stage='published' and exists(select 1 from public.universes u where u.id=universe_id and u.status='published'));
create policy published_episode_entity_read on public.episode_entities for select to anon,authenticated using (exists(select 1 from public.episodes e where e.id=episode_id and e.stage='published') and exists(select 1 from public.world_entities w where w.id=entity_id and w.status='published'));
create policy published_asset_read on public.media_assets for select to anon,authenticated using (status='published' and (episode_id is null or exists(select 1 from public.episodes e where e.id=episode_id and e.stage='published')));
create policy published_post_read on public.distribution_posts for select to anon,authenticated using(state='published');
do $$ declare tbl text; begin
foreach tbl in array array['sports','universes','world_entities','story_arcs','episodes','episode_entities','media_assets','production_jobs','editorial_approvals','distribution_posts','workflow_events','app_settings'] loop
execute format('create policy staff_select on public.%I for select to authenticated using ((select private.has_staff_role(array[''owner'',''editor'',''producer'',''viewer'']::text[])))',tbl);
end loop; end $$;
create policy member_self_read on public.admin_members for select to authenticated using (user_id=(select auth.uid()));
do $$ declare tbl text; begin
foreach tbl in array array['sports','universes','world_entities','story_arcs','episodes','episode_entities','media_assets','distribution_posts'] loop
execute format('create policy editor_insert on public.%I for insert to authenticated with check ((select private.has_staff_role(array[''owner'',''editor'']::text[])))',tbl);
execute format('create policy editor_update on public.%I for update to authenticated using ((select private.has_staff_role(array[''owner'',''editor'']::text[]))) with check ((select private.has_staff_role(array[''owner'',''editor'']::text[])))',tbl);
end loop; end $$;
grant select on public.sports,public.universes,public.world_entities,public.story_arcs,public.episodes,public.episode_entities,public.media_assets,public.distribution_posts to anon;
grant select on all tables in schema public to authenticated;
grant insert,update on public.sports,public.universes,public.world_entities,public.story_arcs,public.episodes,public.episode_entities,public.media_assets,public.distribution_posts to authenticated;
