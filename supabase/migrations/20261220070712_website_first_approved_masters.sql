-- Explicitly release only the current, reviewed MP4. Never expose the entire bucket.
create function public.publish_website_episode(episode uuid, version_no integer, master uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
 e public.episodes%rowtype;
 p public.release_packages%rowtype;
 actor uuid := auth.uid();
 link text := 'https://tunnel-walk-media.netlify.app/watch/' || episode::text;
begin
 if not exists(select 1 from public.admin_members m where m.user_id=actor and m.role in ('owner','editor')) then
   raise exception 'Owner or editor required';
 end if;
 select * into e from public.episodes where id=episode and stage='release_approved' and content_version=version_no for update;
 if not found then raise exception 'Refresh and check release approval'; end if;
 select * into p from public.release_packages where episode_id=episode and episode_version=version_no
   and master_artifact_id=master and stage in ('review_requested','release_approved') and qa_status='passed'
   and music_rights_confirmed and likeness_rights_confirmed and captions_checked and creator_reviewed
   and video_specs_confirmed and audio_mix_checked and thumbnail_checked for update;
 if not found then raise exception 'Release package changed or QA incomplete'; end if;
 perform 1 from public.production_artifacts a join storage.objects o on o.name=a.upload_path
   and o.bucket_id='production-private' where a.id=master and a.episode_id=episode
   and a.episode_version=version_no and a.status='approved' and a.role='master_video'
   and a.mime_type='video/mp4' for update of a;
 if not found then raise exception 'Approved master unavailable'; end if;
 update public.release_packages set stage='published',published_url=link,published_at=now(),updated_at=now(),updated_by=actor where id=p.id;
 update public.episodes set stage='published',published_at=now(),updated_at=now() where id=episode;
 insert into public.workflow_events(episode_id,event_type,detail) values
 (episode,'release_pipeline_transition',jsonb_build_object('actor',actor,'action','publish_website','episode_version',version_no,'master',master));
 return link;
end $$;
revoke all on function public.publish_website_episode(uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public.publish_website_episode(uuid,integer,uuid) to authenticated;

create function public.website_catalog()
returns table(id uuid,title text,episode_number integer,logline text,video_path text)
language sql stable security definer set search_path='' as $$
 select e.id,e.title::text,e.episode_number::integer,e.logline::text,a.upload_path::text
 from public.episodes e join public.release_packages p on p.episode_id=e.id and p.episode_version=e.content_version
 join public.production_artifacts a on a.id=p.master_artifact_id and a.episode_id=e.id and a.episode_version=e.content_version
 where e.stage='published' and p.stage='published' and p.qa_status='passed'
 and p.published_url='https://tunnel-walk-media.netlify.app/watch/'||e.id::text
 and a.status='approved' and a.role='master_video' and a.mime_type='video/mp4'
 order by e.published_at desc
$$;
revoke all on function public.website_catalog() from public;
grant execute on function public.website_catalog() to anon,authenticated;
create policy "Read only website release masters" on storage.objects for select to anon,authenticated
using (bucket_id='production-private' and name in (select video_path from public.website_catalog()));
