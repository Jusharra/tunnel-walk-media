
create table if not exists public.character_designs (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.world_entities(id) on delete restrict,
  design_version integer not null check(design_version>0),
  design_type text not null check(design_type in ('model_sheet','portrait','expressions','wardrobe')),
  source text not null default 'upload' check(source in ('upload','sunburst')),
  status text not null default 'draft' check(status in ('draft','review','approved','rejected','changes_requested','superseded')),
  prompt_text text not null check(length(prompt_text) between 30 and 8000),
  direction_notes text,
  asset_id uuid unique references public.media_assets(id) on delete restrict,
  generation_job_id uuid unique references public.production_jobs(id) on delete restrict,
  created_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(entity_id,design_version)
);
create unique index if not exists one_active_approved_character_design
 on public.character_designs(entity_id) where status='approved';
create index if not exists character_designs_entity_created
 on public.character_designs(entity_id,created_at desc);
alter table public.character_designs enable row level security;
revoke all on public.character_designs from public,anon,authenticated;
grant select,insert,update on public.character_designs to service_role;

create table if not exists public.character_profile_revisions (
 id uuid primary key default gen_random_uuid(),
 entity_id uuid not null references public.world_entities(id) on delete restrict,
 prior_version integer not null,
 new_version integer not null,
 before_look_notes text, after_look_notes text not null,
 before_prompt_snippet text, after_prompt_snippet text not null,
 actor uuid not null references auth.users(id),
 note text not null default '',
 created_at timestamptz not null default now()
);
alter table public.character_profile_revisions enable row level security;
revoke all on public.character_profile_revisions from public,anon,authenticated;
grant select,insert on public.character_profile_revisions to service_role;

alter table public.production_jobs drop constraint if exists production_jobs_supported_job_type_check;
alter table public.production_jobs add constraint production_jobs_supported_job_type_check
 check(job_type in ('script_draft','storyboard_draft','video_prompt','continuity_review','image_panel','voiceover','character_sheet'));

create or replace function public.review_character_design(
 p_design_id uuid,p_actor uuid,p_decision text,p_note text default null
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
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
 if not exists(select 1 from public.media_assets where id=d.asset_id and entity_id=d.entity_id and kind='reference' and status='review') then
  raise exception 'Reviewable reference asset missing';end if;
 if p_decision='approved' then
  update public.character_designs set status='superseded',updated_at=now()
   where entity_id=e.id and status='approved' and id<>d.id;
  update public.media_assets set status='approved' where id=d.asset_id;
  update public.world_entities set metadata=coalesce(metadata,'{}'::jsonb)||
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
end $fn$;
revoke all on function public.review_character_design(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_character_design(uuid,uuid,text,text) to service_role;

create or replace function public.update_character_profile(
 p_entity_id uuid,p_expected_version integer,p_actor uuid,p_look_notes text,p_prompt_snippet text,p_note text default ''
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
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
 update public.world_entities set look_notes=p_look_notes,prompt_snippet=p_prompt_snippet,
  canonical_version=canonical_version+1,updated_at=now() where id=e.id;
 insert into public.workflow_events(event_type,detail)
 values('character_profile_updated',jsonb_build_object('entity_id',e.id,'actor',p_actor,
 'prior_version',e.canonical_version,'new_version',e.canonical_version+1));
 return jsonb_build_object('entity_id',e.id,'canonical_version',e.canonical_version+1);
end $fn$;
revoke all on function public.update_character_profile(uuid,integer,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.update_character_profile(uuid,integer,uuid,text,text,text) to service_role;
