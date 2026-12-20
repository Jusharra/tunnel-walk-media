create or replace function public.advance_episode_release(
 p_episode_id uuid,p_version integer,p_actor uuid,p_action text,p_youtube_url text default null
) returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare e public.episodes%rowtype; pack public.release_packages%rowtype; role text; vid text;
begin
 select role into role from public.admin_members where user_id=p_actor;
 if role not in ('owner','editor') then raise exception 'Release operations require owner or editor';end if;
 select * into e from public.episodes where id=p_episode_id for update;
 if not found or e.content_version<>p_version then raise exception 'Episode changed';end if;
 select * into pack from public.release_packages where episode_id=e.id and episode_version=p_version for update;
 if not found then raise exception 'Release package not found';end if;
 if p_action='request_review' then
  if e.stage not in ('producing','qa') or pack.stage<>'draft' or pack.qa_status<>'passed'
   then raise exception 'Release package must pass QA before review';end if;
  if not exists(select 1 from public.production_artifacts a where a.id=pack.master_artifact_id
    and a.episode_id=e.id and a.episode_version=e.content_version and a.role='master_video' and a.status='approved')
   then raise exception 'Approved master has changed';end if;
  update public.episodes set stage='awaiting_release_approval',updated_at=now() where id=e.id;
  update public.release_packages set stage='review_requested',updated_at=now() where id=pack.id;
 elsif p_action='mark_published' then
  if e.stage<>'release_approved' or pack.stage<>'review_requested' or pack.qa_status<>'passed' then
   raise exception 'Explicit release approval required before marking published';end if;
  vid:=substring(coalesce(p_youtube_url,'') from '^(?:https://www\\.youtube\\.com/watch\\?v=|https://youtube\\.com/watch\\?v=|https://youtu\\.be/|https://www\\.youtube\\.com/shorts/)([A-Za-z0-9_-]{11})(?:[&#?].*)?$');
  if vid is null then raise exception 'A valid YouTube watch, Shorts, or youtu.be link is required';end if;
  update public.release_packages set stage='published',youtube_video_id=vid,
   published_url='https://www.youtube.com/watch?v='||vid,published_at=now(),updated_at=now()
  where id=pack.id;
  update public.episodes set stage='published',published_at=now(),updated_at=now() where id=e.id;
 else
  raise exception 'Invalid release action';
 end if;
 insert into public.workflow_events(episode_id,event_type,detail)
 values(e.id,'release_pipeline_transition',jsonb_build_object('actor',p_actor,'action',p_action,
 'episode_version',p_version,'youtube_video_id',vid));
 return jsonb_build_object('action',p_action,'episode_id',e.id,
  'stage',case when p_action='mark_published' then 'published' else 'awaiting_release_approval' end,
  'youtube_video_id',vid);
end $fn$;
revoke all on function public.advance_episode_release(uuid,integer,uuid,text,text) from public,anon,authenticated;
grant execute on function public.advance_episode_release(uuid,integer,uuid,text,text) to service_role;