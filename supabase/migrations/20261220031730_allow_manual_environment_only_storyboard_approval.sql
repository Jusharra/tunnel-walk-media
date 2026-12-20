CREATE OR REPLACE FUNCTION public.review_storyboard_shot(p_shot_id uuid, p_actor uuid, p_decision text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare sh public.storyboard_shots%rowtype; ep public.episodes%rowtype;
 ref jsonb; ch public.world_entities%rowtype; cd public.character_designs%rowtype; ar public.media_assets%rowtype;
begin
 if p_decision not in ('approved','rejected') then raise exception 'Invalid storyboard decision';end if;
 if length(coalesce(p_note,''))>2000 or (p_decision='rejected' and length(trim(coalesce(p_note,'')))<10) then
  raise exception 'Review note is invalid';end if;
 select * into sh from public.storyboard_shots where id=p_shot_id for update;
 if not found or sh.status<>'needs_review' or sh.asset_id is null then
  raise exception 'Shot is not eligible for visual review';end if;
 select * into ep from public.episodes where id=sh.episode_id for update;
 if not found or ep.content_version<>sh.episode_version or ep.stage not in ('producing','qa') then
  raise exception 'Storyboard source episode has changed';end if;
 if not exists(select 1 from public.media_assets where id=sh.asset_id and kind='panel' and
    episode_id=sh.episode_id and status='review') then
  raise exception 'Private storyboard image awaiting review was not found';end if;
 if jsonb_array_length(sh.reference_manifest)=0 and sh.environment_only is not true then
  raise exception 'Approved character references are required for storyboard review';end if;
 for ref in select value from jsonb_array_elements(sh.reference_manifest) loop
  select * into ch from public.world_entities where id=(ref->>'entity_id')::uuid for share;
  if not found or ch.kind<>'character' or ch.canonical_version<>(ref->>'canonical_version')::integer
     or ch.metadata->>'approved_character_design_id' is distinct from ref->>'design_id'
     or ch.metadata->>'approved_character_asset_id' is distinct from ref->>'asset_id'
     or ch.metadata->>'visual_reference_needs_revalidation'='true' then
    raise exception 'Character canon changed since storyboard generation';end if;
  select * into cd from public.character_designs where id=(ref->>'design_id')::uuid;
  if not found or cd.status<>'approved' or cd.entity_id<>ch.id
     or cd.asset_id is distinct from (ref->>'asset_id')::uuid
     or cd.source_canon_version+1<>ch.canonical_version then
    raise exception 'Canonical character design no longer matches the storyboard';end if;
  select * into ar from public.media_assets where id=(ref->>'asset_id')::uuid;
  if not found or ar.status<>'approved' or ar.kind<>'reference' or ar.entity_id<>ch.id then
    raise exception 'Canonical image asset is no longer approved';end if;
 end loop;
 update public.storyboard_shots set status=p_decision,reviewer_id=p_actor,
  review_note=nullif(trim(coalesce(p_note,'')),''),
  reviewed_at=now(),updated_at=now() where id=sh.id;
 update public.media_assets set status=case when p_decision='approved' then 'approved' else 'rejected' end
  where id=sh.asset_id;
 insert into public.workflow_events(episode_id,job_id,event_type,detail)
 values(sh.episode_id,sh.job_id,'storyboard_shot_review',
  jsonb_build_object('actor',p_actor,'decision',p_decision,'shot_id',sh.id,
   'shot_number',sh.shot_number,'asset_id',sh.asset_id,
   'reference_manifest',sh.reference_manifest,'note',left(coalesce(p_note,''),2000)));
 return jsonb_build_object('shot_id',sh.id,'decision',p_decision,'asset_id',sh.asset_id);
end $function$;