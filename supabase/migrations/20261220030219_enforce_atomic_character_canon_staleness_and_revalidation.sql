CREATE OR REPLACE FUNCTION public.review_character_design(p_design_id uuid, p_actor uuid, p_decision text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 d public.character_designs%rowtype; e public.world_entities%rowtype; prior uuid;
begin
 if p_decision not in ('approved','rejected','changes_requested') then raise exception 'Invalid decision';end if;
 if length(coalesce(p_note,''))>2000 then raise exception 'Review note too long';end if;
 if p_decision<>'approved' and length(trim(coalesce(p_note,'')))<10 then
  raise exception 'Explanation of at least 10 characters required';end if;
 select entity_id into prior from public.character_designs where id=p_design_id;
 if prior is null then raise exception 'Design not found';end if;
 select * into e from public.world_entities where id=prior for update;
 if not found or e.kind<>'character' then raise exception 'Not a character';end if;
 select * into d from public.character_designs where id=p_design_id for update;
 if d.status<>'review' or d.asset_id is null then raise exception 'Design is not ready for review';end if;
 if d.source_canon_version<>e.canonical_version then raise exception 'Character canon changed since the design brief; approval blocked';end if;
 if not exists(select 1 from public.media_assets where id=d.asset_id and entity_id=d.entity_id and kind='reference' and status='review') then
  raise exception 'Reviewable reference asset missing';end if;
 if p_decision='approved' then
  update public.character_designs set status='superseded',updated_at=now()
   where entity_id=e.id and status='approved' and id<>d.id;
  update public.media_assets set status='approved' where id=d.asset_id;
  update public.world_entities set metadata=(coalesce(metadata,'{}'::jsonb) - 'visual_reference_needs_revalidation')||
   jsonb_build_object('approved_character_design_id',d.id,'approved_character_asset_id',d.asset_id,
      'approved_character_design_version',d.design_version),
   canonical_version=canonical_version+1,updated_at=now() where id=e.id;
 else
  update public.media_assets set status='rejected' where id=d.asset_id;
 end if;
 update public.character_designs set status=p_decision,reviewed_by=p_actor,review_note=nullif(trim(coalesce(p_note,'')),''),
   reviewed_at=now(),updated_at=now() where id=d.id;
 insert into public.workflow_events(event_type,detail)
 values('character_design_review',jsonb_build_object('entity_id',e.id,'design_id',d.id,'asset_id',d.asset_id,
   'actor',p_actor,'decision',p_decision,'design_version',d.design_version,'note',left(coalesce(p_note,''),2000)));
 return jsonb_build_object('design_id',d.id,'entity_id',e.id,'decision',p_decision,'asset_id',d.asset_id);
end $function$;
CREATE OR REPLACE FUNCTION public.update_character_profile(p_entity_id uuid, p_expected_version integer, p_actor uuid, p_look_notes text, p_prompt_snippet text, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.world_entities%rowtype;
begin
 if length(trim(coalesce(p_look_notes,'')))<30 or length(p_look_notes)>3500
    or length(trim(coalesce(p_prompt_snippet,'')))<30 or length(p_prompt_snippet)>3500
    or length(coalesce(p_note,''))>1000 then
   raise exception 'Profile fields must each contain 30-3500 characters';end if;
 select * into e from public.world_entities where id=p_entity_id for update;
 if not found or e.kind<>'character' then raise exception 'Character not found';end if;
 if e.canonical_version<>p_expected_version then raise exception 'Character canon changed; refresh before editing';end if;
 if e.look_notes is not distinct from p_look_notes and e.prompt_snippet is not distinct from p_prompt_snippet then
  return jsonb_build_object('entity_id',e.id,'canonical_version',e.canonical_version,'unchanged',true);
 end if;
 insert into public.character_profile_revisions(entity_id,prior_version,new_version,
  before_look_notes,after_look_notes,before_prompt_snippet,after_prompt_snippet,actor,note)
 values(e.id,e.canonical_version,e.canonical_version+1,e.look_notes,p_look_notes,
  e.prompt_snippet,p_prompt_snippet,p_actor,coalesce(p_note,''));
 update public.character_designs set status='superseded',updated_at=now()
  where entity_id=e.id and status='approved';
 update public.world_entities set look_notes=p_look_notes,prompt_snippet=p_prompt_snippet,
  metadata=(coalesce(metadata,'{}'::jsonb) -
   'approved_character_design_id' - 'approved_character_asset_id' - 'approved_character_design_version')
    ||jsonb_build_object('visual_reference_needs_revalidation',true),
  canonical_version=canonical_version+1,updated_at=now() where id=e.id;
 insert into public.workflow_events(event_type,detail)
 values('character_profile_updated',jsonb_build_object('entity_id',e.id,'actor',p_actor,
 'prior_version',e.canonical_version,'new_version',e.canonical_version+1));
 return jsonb_build_object('entity_id',e.id,'canonical_version',e.canonical_version+1);
end $function$;