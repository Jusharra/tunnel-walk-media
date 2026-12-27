create or replace function public.approve_saved_screenplay(
 p_episode_id uuid, p_version integer, p_script text, p_actor uuid
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
 e public.episodes%rowtype;
 approved_job uuid;
 approved_review uuid;
begin
 if not exists(select from public.admin_members where user_id=p_actor and role in ('owner','editor')) then
  raise exception 'Owner or editor role required for script editorial approval';
 end if;
 select * into e from public.episodes where id=p_episode_id for update;
 if not found or e.stage<>'producing' then
  raise exception 'Authorize production in Episode Studio before approving a screenplay';
 end if;
 if e.content_version is distinct from p_version or e.script is distinct from p_script then
  raise exception 'The screenplay changed. Open the saved screenplay again before approving it';
 end if;
 if nullif(trim(e.script),'') is null then
  raise exception 'This episode has no saved screenplay to approve';
 end if;
 select s.id into approved_review from public.script_reviews s
 where s.episode_id=e.id and s.decision='approved' and s.reviewed_script=e.script
 order by s.created_at desc limit 1;
 if approved_review is not null then
  return jsonb_build_object('review_id',approved_review,'decision','approved','content_version',e.content_version);
 end if;
 insert into public.production_jobs(episode_id,job_type,run_mode,state,input_version,requested_by,
  idempotency_key,estimated_cost_usd,budget_usd,output_text,result,completed_at)
 values(e.id,'script_draft','prompt_preview','completed',e.content_version,p_actor,
  'saved-screenplay:'||gen_random_uuid(),0,0,e.script,
  jsonb_build_object('quality_status','saved_screenplay','editorial_status','approved','source','saved_screenplay'),now())
 returning id into approved_job;

 insert into public.script_reviews(job_id,episode_id,decision,reviewer_id,source_version,prior_script,reviewed_script)
 values(approved_job,e.id,'approved',p_actor,e.content_version,e.script,e.script)
 returning id into approved_review;

 insert into public.workflow_events(episode_id,job_id,event_type,detail)
 values(e.id,approved_job,'script_editorial_review',jsonb_build_object('decision','approved','actor',p_actor,
  'review_id',approved_review,'source_version',e.content_version,'version_after',e.content_version,'source','saved_screenplay'));
 return jsonb_build_object('review_id',approved_review,'decision','approved','episode_id',e.id,
  'content_version',e.content_version,'job_id',approved_job);
end
$fn$;

revoke all on function public.approve_saved_screenplay(uuid,integer,text,uuid) from public, anon, authenticated;
grant execute on function public.approve_saved_screenplay(uuid,integer,text,uuid) to service_role;
