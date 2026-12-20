-- One website premiere per episode. Only the server worker can execute queued releases.
create extension if not exists pg_cron;
create table private.website_premieres (
 episode_id uuid primary key references public.episodes(id),
 version_no integer not null,
 run_at timestamptz not null,
 scheduled_by uuid not null,
 master_id uuid not null,
 package_id uuid not null,
 package_updated timestamptz not null,
 object_id uuid not null,
 object_updated timestamptz,
 paused boolean not null default false
);
alter table private.website_premieres enable row level security;
revoke all on private.website_premieres from public,anon,authenticated;

create function private.website_release(
 p_id uuid, v integer, video uuid, actor uuid, mode text,
 target timestamptz default null, expected timestamptz default null
) returns text language plpgsql security definer set search_path='' as $$
declare
 e public.episodes%rowtype;
 p public.release_packages%rowtype;
 q private.website_premieres%rowtype;
 obj uuid;
 modified timestamptz;
 link text := 'https://tunnelwalkmedia.netlify.app/watch/'||p_id::text;
begin
 if not exists(select 1 from public.admin_members m where m.user_id=actor and m.role in ('owner','editor')) then
   raise exception 'Owner or editor required';
 end if;
 select * into strict e from public.episodes where id=p_id for update;
 select * into q from private.website_premieres where episode_id=p_id for update;
 if v is distinct from e.content_version or expected is distinct from q.run_at
    or e.stage is distinct from (case when q.episode_id is null then 'release_approved' else 'scheduled' end)
    or (q.episode_id is not null and e.planned_release_at is distinct from q.run_at) then
   raise exception 'Release changed. Refresh and check approval and premiere time.';
 end if;
 if mode='cancel' and q.episode_id is not null then
   delete from private.website_premieres where episode_id=p_id;
   update public.episodes set stage='release_approved',planned_release_at=null,updated_at=now() where id=p_id;
   insert into public.workflow_events(episode_id,event_type,detail) values
   (p_id,'release_pipeline_transition',jsonb_build_object('actor',actor,'action','cancel_premiere','episode_version',v,'previous',expected));
   return 'cancelled';
 end if;
 if (select decision from public.editorial_approvals where episode_id=p_id and episode_version=v
     and approval_kind='release' and reviewer_id is not null order by reviewed_at desc limit 1) is distinct from 'approved' then
   raise exception 'Human release approval required';
 end if;
 select * into p from public.release_packages where episode_id=p_id and episode_version=v
   and master_artifact_id=video and stage in ('review_requested','release_approved') and qa_status='passed'
   and music_rights_confirmed and likeness_rights_confirmed and captions_checked and creator_reviewed
   and video_specs_confirmed and audio_mix_checked and thumbnail_checked for update;
 if not found then raise exception 'Release package changed or QA incomplete'; end if;
 select o.id,o.updated_at into obj,modified from public.production_artifacts a join storage.objects o on o.name=a.upload_path
   and o.bucket_id='production-private' where a.id=video and a.episode_id=p_id
   and a.episode_version=v and a.status='approved' and a.role='master_video'
   and a.mime_type='video/mp4' for update of a,o;
 if not found then raise exception 'Approved master unavailable'; end if;
 if q.episode_id is not null and (q.version_no<>v or q.master_id<>video or q.package_id<>p.id
    or q.package_updated<>p.updated_at or q.object_id<>obj or q.object_updated is distinct from modified) then
    raise exception 'Scheduled package changed. Review it before scheduling again.';
 end if;
 if mode='schedule' then
   if target is null or not isfinite(target) or target<=clock_timestamp() then raise exception 'Choose a future time'; end if;
   insert into private.website_premieres(episode_id,version_no,run_at,scheduled_by,master_id,package_id,package_updated,object_id,object_updated)
    values(p_id,v,target,actor,video,p.id,p.updated_at,obj,modified)
    on conflict(episode_id) do update set scheduled_by=actor,run_at=target,paused=false;
   update public.episodes set stage='scheduled',planned_release_at=target,updated_at=now() where id=p_id;
   insert into public.workflow_events(episode_id,event_type,detail) values
    (p_id,'release_pipeline_transition',jsonb_build_object('actor',actor,'action','schedule_premiere','episode_version',v,'master',video,'at',target,'previous',expected));
   return 'scheduled';
 elsif mode='due' and q.run_at<=now() and not q.paused and q.scheduled_by=actor then
   delete from private.website_premieres where episode_id=p_id;
 elsif mode='now' and q.episode_id is null then
   null;
 else
   raise exception 'This premiere cannot be published now';
 end if;
 update public.release_packages set stage='published',published_url=link,published_at=now(),updated_at=now(),updated_by=actor where id=p.id;
 update public.episodes set stage='published',published_at=now(),updated_at=now() where id=p_id;
 insert into public.workflow_events(episode_id,event_type,detail) values
 (p_id,'release_pipeline_transition',jsonb_build_object('actor',actor,'action','publish_website','episode_version',v,'master',video,'scheduled_for',expected));
 return link;
end $$;
revoke all on function private.website_release(uuid,integer,uuid,uuid,text,timestamptz,timestamptz) from public,anon,authenticated;

create or replace function public.publish_website_episode(episode uuid,version_no integer,master uuid)
 returns text language sql security definer set search_path='' as $$
 select private.website_release(episode,version_no,master,auth.uid(),'now')
$$;
create function public.schedule_website_premiere(episode uuid,version_no integer,master uuid,run_at timestamptz,expected_at timestamptz)
 returns text language sql security definer set search_path='' as $$
 select private.website_release(episode,version_no,master,auth.uid(),case when run_at is null then 'cancel' else 'schedule' end,run_at,expected_at)
$$;
create function public.website_premiere_status(episode uuid)
 returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('run_at',run_at,'paused',paused) from private.website_premieres
 where episode_id=episode and exists(select 1 from public.admin_members where user_id=auth.uid())
$$;
revoke all on function public.publish_website_episode(uuid,integer,uuid),public.schedule_website_premiere(uuid,integer,uuid,timestamptz,timestamptz),public.website_premiere_status(uuid) from public,anon;
grant execute on function public.publish_website_episode(uuid,integer,uuid),public.schedule_website_premiere(uuid,integer,uuid,timestamptz,timestamptz),public.website_premiere_status(uuid) to authenticated;

create function private.run_website_premieres() returns void language plpgsql security definer set search_path='' as $$
declare
 r private.website_premieres%rowtype;
begin
 for r in select q.* from private.website_premieres q join public.episodes e on e.id=q.episode_id
   where not q.paused and q.run_at<=now() order by q.run_at limit 50 for update of e,q skip locked
 loop
   begin
     perform private.website_release(r.episode_id,r.version_no,r.master_id,r.scheduled_by,'due',null,r.run_at);
   exception when others then
     update private.website_premieres set paused=true where episode_id=r.episode_id;
     insert into public.workflow_events(episode_id,event_type,detail) values
      (r.episode_id,'release_pipeline_transition',jsonb_build_object('action','premiere_paused','episode_version',r.version_no,'code',sqlstate));
   end;
 end loop;
end $$;
revoke all on function private.run_website_premieres() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.website_catalog()
 RETURNS TABLE(id uuid, title text, episode_number integer, logline text, video_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select e.id,e.title::text,e.episode_number::integer,e.logline::text,a.upload_path::text
 from public.episodes e join public.release_packages p on p.episode_id=e.id and p.episode_version=e.content_version
 join public.production_artifacts a on a.id=p.master_artifact_id and a.episode_id=e.id and a.episode_version=e.content_version
 where e.stage='published' and p.stage='published' and p.qa_status='passed'
 and p.published_url in ('https://tunnelwalkmedia.netlify.app/watch/'||e.id::text,
                         'https://tunnel-walk-media.netlify.app/watch/'||e.id::text)
 and a.status='approved' and a.role='master_video' and a.mime_type='video/mp4'
 order by e.published_at desc
$function$
;

select cron.schedule('twm-approved-website-premieres','* * * * *','select private.run_website_premieres()');
