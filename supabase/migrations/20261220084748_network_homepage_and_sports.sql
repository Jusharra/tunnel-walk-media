-- Curated public fields are independent of production notes and private reference files.
create function public.network_directory()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'home',coalesce((select value from public.app_settings where key='network_home'),'{}'::jsonb),
 'sports',coalesce((select jsonb_agg(jsonb_build_object('slug',s.slug,'name',s.name,'status',s.launch_status) order by s.created_at) from public.sports s where s.launch_status<>'retired'),'[]'::jsonb),
 'shows',coalesce((select jsonb_agg(jsonb_build_object('slug',case when u.id='29900e1d-1e29-4a78-bad0-6148068228d3' then 'the-late-bloom' else u.slug end,
 'title',case when u.id='29900e1d-1e29-4a78-bad0-6148068228d3' then 'The Late Bloom' else u.title end,
 'sport',s.slug,'episodes',(select jsonb_agg(e.id) from public.episodes e join public.website_catalog() wc on wc.id=e.id where e.universe_id=u.id),
 'poster',s.theme->'poster')) from public.universes u join public.sports s on s.id=u.sport_id
 where exists(select from public.website_catalog() wc join public.episodes e on e.id=wc.id where e.universe_id=u.id)),'[]'::jsonb));
$$;
revoke all on function public.network_directory() from public;
grant execute on function public.network_directory() to anon,authenticated;

create function public.network_studio(task text default 'read',payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member text; scope uuid; n text:=trim(payload->>'name'); handle text:=lower(trim(payload->>'slug'));
 link text:=coalesce(trim(payload->>'poster'),''); chosen text:=payload->>'featured'; ident uuid;
begin
 select role into member from public.admin_members where user_id=actor;
 if member is null then raise exception 'Staff only';end if;
 if task<>'read' and member<>'owner' then raise exception 'Owner only';end if;
 if link<>'' and (link !~ '^https://[A-Za-z0-9.-]+/[a-zA-Z0-9_./%-]+$' or length(link)>600 or link ilike '%production-private%') then raise exception 'Use a permanent public HTTPS image URL without query parameters'; end if;
 if task='home' then
  if chosen not in ('latest','the-tryout') and not exists(select from public.website_catalog() where id::text=chosen) then raise exception 'Select a website release';end if;
  if nullif(payload->>'person','') is not null and not exists(select from public.world_entities w join public.character_designs d on d.entity_id=w.id where w.id::text=payload->>'person' and d.status='approved') then raise exception 'Select an approved character'; end if;
  insert into public.app_settings(key,value) values('network_home',jsonb_build_object('featured',chosen,'poster',link,
   'headline',left(trim(payload->>'headline'),58),'intro',left(trim(payload->>'intro'),300),
   'star',(select name from public.world_entities where id::text=payload->>'person' and kind='character'),
   'game',coalesce(payload->>'game','football')))
  on conflict(key) do update set value=excluded.value,updated_at=now();
 elsif task in ('sport','series','team','league') then
  if coalesce(length(n),0) not between 2 and 100 then raise exception 'Enter a name';end if;
  if task in ('sport','series') and (handle is null or handle !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(handle)>80 or handle='the-late-bloom') then raise exception 'Enter a unique lowercase URL slug';end if;
  scope:=nullif(payload->>'parent','')::uuid;
  if task='sport' then
   insert into public.sports(name,slug,launch_status,theme) values(n,handle,'coming_soon',jsonb_build_object('poster',link)) returning id into ident;
  elsif task='series' then
   insert into public.universes(sport_id,slug,title,synopsis) values(scope,handle,n,left(payload->>'summary',2000)) returning id into ident;
  else
   if task='team' and nullif(payload->>'league','') is not null and not exists(select from public.world_entities where id::text=payload->>'league' and universe_id=scope and kind='organization') then raise exception 'Choose a league from this series'; end if;
   insert into public.world_entities(universe_id,name,kind,slug,role,metadata) values(scope,n,case when task='league' then 'organization' else 'team' end,task||'-'||gen_random_uuid(),task,jsonb_build_object('league_id',nullif(payload->>'league',''))) returning id into ident;
  end if;
 elsif task='sport_status' then
  update public.sports set launch_status=payload->>'status',theme=coalesce(theme,'{}')||jsonb_build_object('poster',link)
   where id=(payload->>'id')::uuid and payload->>'status' in ('active','coming_soon') returning id into ident;
  if ident is null then raise exception 'Check sport and launch status';end if;
 elsif task is distinct from 'read' then raise exception 'Invalid operation';end if;
 if task<>'read' then insert into public.workflow_events(event_type,detail) values('network_studio_change',jsonb_build_object('task',task,'actor',actor,'id',ident));end if;
 return jsonb_build_object('directory',public.network_directory(),
  'sports',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',launch_status,'poster',theme->>'poster') order by created_at) from public.sports where launch_status<>'retired'),
  'series',(select jsonb_agg(jsonb_build_object('id',id,'name',title,'parent',sport_id) order by created_at) from public.universes where status<>'archived'),
  'roster',(select jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'kind',w.kind,'parent',w.universe_id,'league',w.metadata->>'league_id','approved',exists(select from public.character_designs d where d.entity_id=w.id and d.status='approved')) order by w.name) from public.world_entities w where w.kind in ('team','organization','character') and w.status<>'archived'),
  'episodes',(select jsonb_agg(jsonb_build_object('id',e.id,'name',e.title,'parent',e.universe_id,'number',episode_number,'version',e.content_version,'story',e.logline,'stage',e.stage,'live',exists(select from public.website_catalog() where id=e.id),'cast',(select jsonb_agg(entity_id) from public.episode_entities where episode_id=e.id)) order by e.episode_number) from public.episodes e));
end $$;
revoke all on function public.network_studio(text,jsonb) from public,anon;
grant execute on function public.network_studio(text,jsonb) to authenticated;