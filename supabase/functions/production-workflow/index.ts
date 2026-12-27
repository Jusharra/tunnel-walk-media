import {createClient} from "npm:@supabase/supabase-js@2.89.0";

const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{
 auth:{persistSession:false,autoRefreshToken:false}});
const bucket="production-private";
const uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const safe=(v:unknown,max=2000)=>typeof v==="string"?v.trim().slice(0,max):"";
const maxSize:Record<string,number>={scene_video:120*1024*1024,master_video:250*1024*1024,
 audio:30*1024*1024,thumbnail:5*1024*1024,other:20*1024*1024};
const mimes:Record<string,string[]>={
 scene_video:["video/mp4","video/webm","video/quicktime"],
 master_video:["video/mp4","video/webm","video/quicktime"],
 audio:["audio/mpeg","audio/wav","audio/x-wav","audio/mp4","audio/ogg"],
 thumbnail:["image/jpeg","image/png","image/webp"],
 other:["image/jpeg","image/png","image/webp","application/pdf","text/plain"]
};
const ext:Record<string,string>={"video/mp4":"mp4","video/webm":"webm",
 "video/quicktime":"mov","audio/mpeg":"mp3","audio/wav":"wav","audio/x-wav":"wav",
 "audio/mp4":"m4a","audio/ogg":"ogg","image/jpeg":"jpg","image/png":"png",
 "image/webp":"webp","application/pdf":"pdf","text/plain":"txt"};
function headers(req:Request){
 const origin=req.headers.get("origin")??"";
 const trusted=origin==="https://tunnelwalkmedia.netlify.app"||
  /^https:\/\/[a-z0-9-]+--tunnelwalkmedia\.netlify\.app$/.test(origin);
 return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
  "Access-Control-Allow-Origin":trusted?origin:"https://tunnelwalkmedia.netlify.app",
  "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
}
function reply(req:Request,value:unknown,status=200){return new Response(JSON.stringify(value),{status,headers:headers(req)});}
async function currentUser(req:Request){
 const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"")?.[1];
 if(!token)return null;
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const {data:member}=await db.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();
 return member?{id:data.user.id,role:member.role as string}:null;
}
async function episode(id:string){
 if(!uid.test(id))throw Error("Invalid episode ID");
 const {data,error}=await db.from("episodes")
  .select("id,title,stage,content_version,script,logline,episode_number,updated_at")
  .eq("id",id).single();
 if(error||!data)throw Error("Episode not found");
 return data;
}
async function asset(id:string){
 if(!uid.test(id))throw Error("Invalid production asset ID");
 const {data,error}=await db.from("production_artifacts").select("*").eq("id",id).single();
 if(error||!data)throw Error("Production asset not found");
 return data;
}
async function packageFor(ep:Record<string,unknown>){
 const {data,error}=await db.from("release_packages").select("*")
  .eq("episode_id",ep.id).eq("episode_version",ep.content_version).maybeSingle();
 if(error)throw Error("Release package lookup failed");
 return data;
}
async function approvedScript(ep:Record<string,unknown>){
 const {data,error}=await db.from("script_reviews").select("id").eq("episode_id",ep.id)
  .eq("decision","approved").eq("reviewed_script",String(ep.script??"")).limit(1);
 if(error||!data?.length)throw Error("Canonical episode screenplay must be editorially approved");
}
async function artifactsFor(ep:Record<string,unknown>){
 const {data,error}=await db.from("production_artifacts").select("*")
  .eq("episode_id",ep.id).eq("episode_version",ep.content_version)
  .order("created_at",{ascending:false}).limit(100);
 if(error)throw Error("Could not load production asset metadata");
 return data??[];
}
async function getQa(ep:Record<string,unknown>,pkg:Record<string,unknown>,arts:Array<Record<string,unknown>>){
 const blockers:string[]=[],advisories:string[]=[],checks:Array<Record<string,unknown>>=[];
 const add=(code:string,pass:boolean,detail:string)=>{
  checks.push({code,pass,detail});
  if(!pass)blockers.push(detail);
 };
 const {data:sr}=await db.from("script_reviews").select("id").eq("episode_id",ep.id)
  .eq("decision","approved").eq("reviewed_script",String(ep.script??"")).limit(1);
 add("script",Boolean(sr?.length),"An approved screenplay matching the current episode is required.");
 add("title",typeof pkg.title==="string"&&pkg.title.trim().length>=8&&pkg.title.length<=100,
  "YouTube title must contain 8-100 characters.");
 add("description",typeof pkg.description==="string"&&pkg.description.trim().length>=30,
  "YouTube description must contain at least 30 characters.");
 const master=arts.find(a=>a.id===pkg.master_artifact_id&&a.role==="master_video"&&a.status==="approved"
  &&a.mime_type==="video/mp4"&&a.byte_size>50000);
 add("master",Boolean(master),"An approved MP4 master video is required.");
 const thumbs=arts.find(a=>a.id===pkg.thumbnail_artifact_id&&a.role==="thumbnail"&&a.status==="approved");
 if(pkg.thumbnail_artifact_id)add("thumbnail_asset",Boolean(thumbs),"Selected thumbnail must be approved.");
 else advisories.push("No approved thumbnail selected; YouTube can generate one, but custom branding is recommended.");
 add("rights",pkg.music_rights_confirmed===true&&pkg.likeness_rights_confirmed===true,
  "Confirm rights for music, sound effects, fictional likenesses, and any third-party material.");
 add("specs",pkg.video_specs_confirmed===true,
  "Manually confirm final MP4 is 9:16, 1080x1920, playable, and has correct duration/codec.");
 add("captions",pkg.captions_checked===true,"Manually review captions or subtitle availability.");
 add("mix",pkg.audio_mix_checked===true,"Manually listen to the final sound mix and dialogue.");
 add("thumbnail",pkg.thumbnail_checked===true,
  "Confirm thumbnail suitability (or YouTube-generated thumbnail selection).");
 add("creator",pkg.creator_reviewed===true,
  "Watch the entire exported episode and confirm it is complete and ready for release.");
 const {data:shots}=await db.from("storyboard_shots").select("id,shot_number,status")
  .eq("episode_id",ep.id).eq("episode_version",ep.content_version).order("shot_number");
 const scenes=arts.filter(a=>a.role==="scene_video"&&a.status==="approved");
 if((shots??[]).length&&!scenes.length)
  advisories.push("This release uses a manually produced master; storyboard shot approvals are optional for this route.");
 if((shots??[]).length&&scenes.length<(shots??[]).length)
  advisories.push("Not all storyboard scenes have approved video clips; confirm the master contains every required scene.");
 advisories.push("Container metadata and media duration are NOT automatically probed server-side; specs are human-attested.");
 return {passed:blockers.length===0,blockers,advisories,checks,shot_count:(shots??[]).length,
  approved_clips:scenes.length,generated_at:new Date().toISOString(),
  validator:"free_first_editorial_qa_v1",human_attestations_required:true};
}
// Staff-only launch summary. Never sign media, run QA, or mutate a release here.
async function readiness(ep:any,arts:any[],pkg:any,shots:any[]){
 const [reviews,links]=await Promise.all([
  db.from("script_reviews").select("reviewed_script").eq("episode_id",ep.id).eq("decision","approved"),
  db.from("episode_entities").select("world_entities!inner(id,name,canonical_version,metadata)").eq("episode_id",ep.id).eq("world_entities.kind","character")
 ]);
 if(reviews.error||links.error)throw Error("Could not check the screenplay and cast");
 const cast=(links.data??[]).map((row:any)=>row.world_entities);
 const ids=cast.map(c=>c.id);
 let characters:{name:string;art:boolean;voice:boolean}[]=[];
 if(ids.length){
  const [art,voices,assets]=await Promise.all([
   db.from("character_designs").select("id,entity_id,source_canon_version,asset_id").in("entity_id",ids).eq("status","approved"),
   db.from("app_settings").select("key").in("key",ids.map(id=>"twm_voice_"+id)),
   db.from("media_assets").select("id,entity_id").in("entity_id",ids)
    .eq("kind","reference").eq("status","approved").eq("storage_bucket",bucket)
  ]);
  if(art.error||voices.error||assets.error)throw Error("Could not check character references or casting");
  characters=cast.map(c=>({name:c.name,
   // Design approval increments canonical_version. Match the Storyboard Pipeline.
   art:c.metadata?.visual_reference_needs_revalidation!==true&&!!art.data?.some(a=>
    a.entity_id===c.id&&a.source_canon_version+1===c.canonical_version&&a.id===c.metadata?.approved_character_design_id&&
    a.asset_id===c.metadata?.approved_character_asset_id&&assets.data?.some(m=>m.entity_id===c.id&&m.id===a.asset_id)),
   voice:!!voices.data?.some(v=>v.key==="twm_voice_"+c.id)}));
 }
 const masters=arts.filter(a=>a.role==="master_video"&&a.status==="approved"&&a.mime_type==="video/mp4"&&a.byte_size>50000);
 return {
  id:ep.id,stage:ep.stage,version:ep.content_version,title:ep.title,
  script:!!ep.script&&!!reviews.data?.some(r=>r.reviewed_script===ep.script),characters,
  panels:shots.length,approved:shots.filter(s=>s.status==="approved").length,
  assets:arts.filter(a=>a.status==="approved").length,master:masters.length>0,
  selected:masters.some(m=>m.id===pkg?.master_artifact_id),
  release:pkg?.stage??null,qa:pkg?.qa_status??"not_run",
  blockers:pkg?.qa_status==="blocked"?(pkg.qa_report?.blockers??[]):[]
 };
}
function isDraftAnimation(role:string,source:string,note:string){
 return role==="scene_video"&&source==="manual"&&[
  "Astra scene direction and local browser rendering. Silent 3D scene based on the approved screenplay.",
  "Marcus Reed’s approved portrait and jersey animated in the 3D scene using saved Astra direction.",
 ].includes(note);
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:headers(req)});
 try{
  const user=await currentUser(req);
  if(!user)return reply(req,{error:"Admin authentication required"},403);
  const editor=["owner","editor"].includes(user.role);
  const producer=editor||user.role==="producer";
  if(req.method==="GET"){
   const id=new URL(req.url).searchParams.get("episode_id")??"";
   if(!uid.test(id))return reply(req,{error:"Valid episode_id required"},400);
   const ep=await episode(id);
   const [arts,pkg,shots]=await Promise.all([
    artifactsFor(ep),packageFor(ep),
    db.from("storyboard_shots").select("id,scene_title,shot_number,status,episode_version")
      .eq("episode_id",id).eq("episode_version",ep.content_version).order("shot_number")
   ]);
   if(shots.error)throw Error("Shot lookup failed");
   if(new URL(req.url).searchParams.get("checklist")==="1")
    return reply(req,await readiness(ep,arts,pkg,shots.data??[]));
   const decorated=await Promise.all(arts.map(async a=>{
    if(!a.asset_id||a.status==="pending_upload")return {...a,signed_url:null};
    const {data}=await db.storage.from(bucket).createSignedUrl(a.upload_path,600);
    return {...a,signed_url:data?.signedUrl??null};
   }));
   return reply(req,{episode:{id:ep.id,title:ep.title,stage:ep.stage,
    version:ep.content_version},artifacts:decorated,release:pkg,
    shots:shots.data??[],permissions:{producer,editor,owner:user.role==="owner"},
    upload_limits_mb:{scene_video:120,master_video:250,audio:30,thumbnail:5,other:20},
    route:"manual_youtube_studio",paid_ai_required:false});
  }
  if(req.method!=="POST")return reply(req,{error:"Method not allowed"},405);
  if(!producer)return reply(req,{error:"Production role required"},403);
  let input:Record<string,unknown>;
  try{input=await req.json()}catch{return reply(req,{error:"Invalid JSON body"},400)}
  const action=String(input.action??"");
  if(action==="init_upload"){
   const ep=await episode(String(input.episode_id??""));
   await approvedScript(ep);
   if(!["producing","qa"].includes(ep.stage))return reply(req,{error:"Episode not open for production uploads"},409);
   const role=String(input.role??""),mime=String(input.mime_type??"");
   const bytes=Number(input.size_bytes),shotId=String(input.shot_id??"");
   if(!maxSize[role]||!mimes[role].includes(mime)||!Number.isSafeInteger(bytes)||bytes<512||bytes>maxSize[role])
    return reply(req,{error:"Unsupported format or file exceeds per-role upload limit"},400);
   if(isDraftAnimation(role,safe(input.source,32)||"manual",safe(input.license_note,1000)))
    return reply(req,{error:"Draft animation cannot be saved as episode footage."},409);
   if(role==="scene_video"){
    if(!uid.test(shotId))return reply(req,{error:"Storyboard scene required for clip uploads"},400);
    const {data:shot}=await db.from("storyboard_shots").select("id,episode_id,episode_version,status")
     .eq("id",shotId).single();
    if(!shot||shot.episode_id!==ep.id||shot.episode_version!==ep.content_version
      ||shot.status==="stale")return reply(req,{error:"Storyboard scene is not current"},409);
   }
   const id=crypto.randomUUID();
   const path=ep.id+"/manual-production/v"+ep.content_version+"/"+id+"."+ext[mime];
   const {data:token,error:signError}=await db.storage.from(bucket).createSignedUploadUrl(path);
   if(signError||!token?.token)throw Error("Could not initialize private signed upload");
   const {error}=await db.from("production_artifacts").insert({
    id,episode_id:ep.id,episode_version:ep.content_version,
    role,shot_id:role==="scene_video"?shotId:null,
    mime_type:mime,bytes_limit:maxSize[role],upload_path:path,
    upload_expires_at:new Date(Date.now()+2*60*60*1000).toISOString(),
    name:safe(input.name,160),source:safe(input.source,32)||"manual",
    license_note:safe(input.license_note,1000),created_by:user.id
   });
   if(error)throw Error("Unable to store pending asset metadata: "+error.message);
   return reply(req,{upload:{id,path,token:token.token,expires_at:new Date(Date.now()+2*60*60*1000).toISOString()}},201);
  }
  if(action==="complete_upload"){
   const a=await asset(String(input.artifact_id??""));
   if(a.status!=="pending_upload")return reply(req,{error:"Asset upload already finalized"},409);
   if(user.id!==a.created_by&&!editor)return reply(req,{error:"Not authorized to finalize this upload"},403);
   if(new Date(a.upload_expires_at).getTime()<Date.now())return reply(req,{error:"Upload token expired. Create a new upload."},409);
   const ep=await episode(a.episode_id);
   if(ep.content_version!==a.episode_version||!["producing","qa"].includes(ep.stage))
    return reply(req,{error:"Episode version or stage changed"},409);
   const {data:info,error:infoError}=await db.storage.from(bucket).info(a.upload_path);
   if(infoError||!info) return reply(req,{error:"Storage file not found. Complete the upload first."},409);
   // Supabase Storage .info() returns size at the top level; metadata.size may be absent.
   const shape=info as {size?:number;metadata?:{size?:number;contentLength?:number}};
   const bytes=Number(shape.size??shape.metadata?.size??shape.metadata?.contentLength??0);
   if(!Number.isSafeInteger(bytes)||bytes<512||bytes>a.bytes_limit)
    return reply(req,{error:"Stored file exceeds allowed size or storage metadata is unavailable"},409);
   if(Math.abs(bytes-Number(input.size_bytes??bytes))>0)return reply(req,{error:"Upload size mismatch"},409);
   const kind=a.role==="audio"?"audio":a.role==="thumbnail"?"cover":a.role==="other"?"other":"video";
   const {data:stored,error:assetError}=await db.from("media_assets").insert({
    episode_id:a.episode_id,kind,storage_bucket:bucket,storage_path:a.upload_path,
    asset_version:a.episode_version,status:"review",
    provenance:{source:a.source,role:a.role,artifact_id:a.id,shot_id:a.shot_id,
      mime_type:a.mime_type,byte_size:bytes,license_note:a.license_note,
      provider:"manual_or_local",paid_ai:false,review_required:true}
   }).select("id").single();
   if(assetError)throw Error("Private file stored but asset metadata creation failed; contact support with artifact "+a.id);
   const {data:updated,error:updateError}=await db.from("production_artifacts").update({
    status:"review",byte_size:bytes,asset_id:stored.id,updated_at:new Date().toISOString()
   }).eq("id",a.id).eq("status","pending_upload").is("asset_id",null).select("id").maybeSingle();
   if(updateError||!updated)throw Error("Private file stored but artifact linking failed; contact support with artifact "+a.id);
   await db.from("workflow_events").insert({episode_id:a.episode_id,event_type:"local_asset_uploaded",
    detail:{actor:user.id,artifact_id:a.id,asset_id:stored.id,role:a.role,byte_size:bytes}});
   return reply(req,{artifact_id:a.id,status:"review"});
  }
  if(action==="review_asset"){
   if(!editor)return reply(req,{error:"Owner/editor must review assets"},403);
   const decision=String(input.decision??""),note=safe(input.note,2000);
   if(!["approved","rejected"].includes(decision))return reply(req,{error:"Invalid review decision"},400);
   const artifactId=String(input.artifact_id??"");
   if(decision==="approved"){
    const {data:artifact,error:lookupError}=await db.from("production_artifacts")
     .select("role,source,license_note").eq("id",artifactId).maybeSingle();
    if(lookupError)throw Error("Could not check the asset before review.");
    if(artifact&&isDraftAnimation(artifact.role,artifact.source,artifact.license_note))
     return reply(req,{error:"This draft animation is excluded from episode assembly."},409);
   }
   const {data,error}=await db.rpc("approve_production_artifact",{p_artifact_id:artifactId,
    p_actor:user.id,p_decision:decision,p_note:note||null});
   if(error)return reply(req,{error:error.message},409);
   return reply(req,{review:data});
  }
  if(action==="save_release"){
   if(!editor)return reply(req,{error:"Owner/editor required to edit release metadata"},403);
   const ep=await episode(String(input.episode_id??""));
   if(!["producing","qa"].includes(ep.stage))return reply(req,{error:"Release package is locked after review request"},409);
   await approvedScript(ep);
   const pkg=await packageFor(ep),arts=await artifactsFor(ep);
   const masterId=String(input.master_artifact_id??"")||null;
   const thumbId=String(input.thumbnail_artifact_id??"")||null;
   if(masterId&&!arts.some(a=>a.id===masterId&&a.role==="master_video"&&a.status==="approved"))
    return reply(req,{error:"Select a current approved master video"},409);
   if(thumbId&&!arts.some(a=>a.id===thumbId&&a.role==="thumbnail"&&a.status==="approved"))
    return reply(req,{error:"Select an approved thumbnail"},409);
   const title=safe(input.title,101),description=safe(input.description,5001);
   if(title.length>100||description.length>5000)return reply(req,{error:"YouTube metadata is too long"},400);
   const row={
    episode_id:ep.id,episode_version:ep.content_version,updated_by:user.id,
    created_by:pkg?.created_by??user.id,title,description,tags:safe(input.tags,500),
    youtube_visibility:["private","unlisted","public"].includes(String(input.youtube_visibility))
      ?String(input.youtube_visibility):"private",
    master_artifact_id:masterId,thumbnail_artifact_id:thumbId,
    music_rights_confirmed:input.music_rights_confirmed===true,
    likeness_rights_confirmed:input.likeness_rights_confirmed===true,
    captions_checked:input.captions_checked===true,
    creator_reviewed:input.creator_reviewed===true,
    video_specs_confirmed:input.video_specs_confirmed===true,
    audio_mix_checked:input.audio_mix_checked===true,
    thumbnail_checked:input.thumbnail_checked===true,
    qa_status:"not_run",qa_report:{},qa_checked_at:null,
    stage:"draft",updated_at:new Date().toISOString()
   };
   const {data,error}=await db.from("release_packages").upsert(row,
    {onConflict:"episode_id,episode_version"}).select("id").single();
   if(error)throw Error("Could not save release metadata: "+error.message);
   await db.from("workflow_events").insert({episode_id:ep.id,event_type:"release_package_saved",
    detail:{actor:user.id,package_id:data.id,episode_version:ep.content_version,paid:false}});
   return reply(req,{saved:true,package_id:data.id});
  }
  if(action==="run_qa"){
   if(!editor)return reply(req,{error:"Owner/editor required for QA"},403);
   const ep=await episode(String(input.episode_id??""));
   if(!["producing","qa"].includes(ep.stage))return reply(req,{error:"QA must run before release approval"},409);
   const pkg=await packageFor(ep);
   if(!pkg||pkg.stage!=="draft")return reply(req,{error:"Save the release package before running QA"},409);
   const results=await getQa(ep,pkg,await artifactsFor(ep));
   const {error}=await db.from("release_packages").update({
     qa_status:results.passed?"passed":"blocked",qa_report:results,
     qa_checked_at:new Date().toISOString(),updated_at:new Date().toISOString()
   }).eq("id",pkg.id).eq("stage","draft");
   if(error)throw Error("Could not record QA results");
   await db.from("workflow_events").insert({episode_id:ep.id,event_type:"episode_qa_checked",
    detail:{actor:user.id,package_id:pkg.id,passed:results.passed,blockers:results.blockers}});
   return reply(req,{qa:results});
  }
  if(action==="request_release_review"){
   if(!editor)return reply(req,{error:"Only owner/editor can request release approval"},403);
   const ep=await episode(String(input.episode_id??""));
   const {data,error}=await db.rpc("advance_episode_release",{p_episode_id:ep.id,
    p_version:ep.content_version,p_actor:user.id,p_action:"request_review",p_youtube_url:null});
   if(error)return reply(req,{error:error.message},409);
   return reply(req,{transition:data});
  }
  if(action==="mark_published"){
   if(!editor)return reply(req,{error:"Only owner/editor can confirm a published YouTube video"},403);
   if(input.confirm_published!==true)return reply(req,{error:"Explicit YouTube publication confirmation required"},400);
   const ep=await episode(String(input.episode_id??""));
   const {data,error}=await db.rpc("advance_episode_release",{p_episode_id:ep.id,
    p_version:ep.content_version,p_actor:user.id,p_action:"mark_published",
    p_youtube_url:safe(input.youtube_url,220)});
   if(error)return reply(req,{error:error.message},409);
   return reply(req,{transition:data});
  }
  return reply(req,{error:"Unknown production workflow action"},400);
 }catch(e){return reply(req,{error:e instanceof Error?e.message:"Production workflow error"},500);}
});
