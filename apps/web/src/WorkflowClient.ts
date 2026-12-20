import {supabase} from "./lib/supabase";
export type ArtifactRole="scene_video"|"master_video"|"audio"|"thumbnail"|"other";
export type Artifact={id:string;episode_id:string;episode_version:number;asset_id:string|null;
 shot_id:string|null;role:ArtifactRole;status:"pending_upload"|"review"|"approved"|"rejected";
 mime_type:string;byte_size:number|null;name:string;source:string;license_note:string;
 created_at:string;signed_url:string|null};
export type Shot={id:string;shot_number:number;scene_title:string;status:string};
export type ReleasePackage={id:string;episode_id:string;episode_version:number;title:string;
 description:string;tags:string;youtube_visibility:"private"|"unlisted"|"public";
 master_artifact_id:string|null;thumbnail_artifact_id:string|null;
 music_rights_confirmed:boolean;likeness_rights_confirmed:boolean;captions_checked:boolean;
 video_specs_confirmed:boolean;audio_mix_checked:boolean;thumbnail_checked:boolean;
 creator_reviewed:boolean;qa_status:"not_run"|"blocked"|"passed";
 qa_report?:{passed:boolean;blockers:string[];advisories:string[];
 checks:{code:string;pass:boolean;detail:string}[]}|null;
 stage:"draft"|"review_requested"|"release_approved"|"published";published_url:string|null};
export type WorkflowResponse={
 episode?:{id:string;title:string;stage:string;version:number};
 artifacts?:Artifact[];shots?:Shot[];release?:ReleasePackage|null;
 permissions?:{producer:boolean;editor:boolean;owner:boolean};
 upload_limits_mb?:Record<string,number>;upload?:{id:string;path:string;token:string;expires_at:string};
 artifact_id?:string;saved?:boolean;qa?:ReleasePackage["qa_report"];
 transition?:{stage:string;youtube_video_id?:string}};
export async function workflow(method:"GET"|"POST",episodeId:string,body?:Record<string,unknown>):
 Promise<WorkflowResponse>{
 if(!supabase)throw Error("Supabase connection is unavailable");
 const slug="production-workflow"+(method==="GET"?"?episode_id="+encodeURIComponent(episodeId):"");
 const {data,error}=await supabase.functions.invoke(slug,{method,...(body?{body}:{})});
 if(error){
  const context=(error as {context?:Response}).context;
  if(context&&typeof context.json==="function"){
   const details=await context.json().catch(()=>null) as {error?:string}|null;
   if(details?.error)throw Error(details.error);
  }
  throw Error(error.message);
 }
 if(data?.error)throw Error(data.error);
 return data as WorkflowResponse;
}
export function downloadJson(name:string,data:unknown){
 const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob),anchor=document.createElement("a");
 anchor.href=url;anchor.download=name;document.body.appendChild(anchor);anchor.click();anchor.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
}
