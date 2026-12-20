import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const url=Deno.env.get("SUPABASE_URL")??"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
const key=Deno.env.get("OPENAI_API_KEY")??"";
const imageModel=Deno.env.get("OPENAI_IMAGE_MODEL")??"";
const voiceModel=Deno.env.get("OPENAI_SPEECH_MODEL")??"";
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const bucket="production-private";
function cors(req:Request){
 const origin=req.headers.get("origin")??"";
 const valid=origin==="https://tunnel-walk-media.netlify.app"||
  /^https:\/\/[a-z0-9-]+--tunnel-walk-media\.netlify\.app$/.test(origin);
 return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
  "Access-Control-Allow-Origin":valid?origin:"https://tunnel-walk-media.netlify.app",
  "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
}
function respond(req:Request,value:unknown,status=200){return new Response(JSON.stringify(value),{status,headers:cors(req)});}
const short=(v:unknown,max=2000)=>typeof v==="string"?v.trim().slice(0,max):"";
async function identify(req:Request){
 const match=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"");
 if(!match)return null;
 const {data,error}=await db.auth.getUser(match[1]);if(error||!data.user)return null;
 const {data:member}=await db.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();
 return member?{id:data.user.id,role:member.role as string}:null;
}
async function config(){
 const {data,error}=await db.from("app_settings").select("value").eq("key","production_engine").single();
 if(error||!data?.value)throw Error("Production settings unavailable");
 return data.value as Record<string,unknown>;
}
async function sourceFor(episodeId:string,kind:"image_panel"|"voiceover",narration?:string){
 const {data:episode,error}=await db.from("episodes")
  .select("id,universe_id,arc_id,episode_number,title,stage,content_version,logline,script,beats,panel_prompts,video_prompt")
  .eq("id",episodeId).single();
 if(error||!episode)throw Error("Episode not found");
 const {data:linked}=await db.from("episode_entities").select("entity_id").eq("episode_id",episodeId);
 const ids=(linked??[]).map(e=>e.entity_id);
 const {data:characters}=ids.length?await db.from("world_entities")
  .select("name,kind,look_notes,personality_voice,reference_sheet,prompt_snippet")
  .in("id",ids).limit(20):{data:[]};
 const bible=(characters??[]).map(e=>[e.name,e.kind,short(e.look_notes,360),short(e.prompt_snippet,360),short(e.reference_sheet,600)]
  .filter(Boolean).join(" | ")).join("\n");
 const base="Tunnel Walk Media. Fictional Bay City Ironhawks universe. Original fictional people, sports teams, uniforms and venues; no real persons, league logos, or copyrighted likenesses. Preserve canonical appearance and jersey numbers where specified; flag conflicting references rather than inventing resolutions.\nEpisode "+episode.episode_number+": "+episode.title+"\nLogline: "+short(episode.logline,1700)+"\nCharacter and venue reference:\n"+bible;
 const prompt=kind==="image_panel"
  ? [base,"Generate ONE cinematic hand-drawn 2D sports-anime/manhwa vertical storyboard panel, 9:16 composition, expressive acting, high-contrast dramatic arena lighting, fine ink details. No watermarks. No branded league graphics. Scene direction:",short(episode.panel_prompts,2900)||short(episode.beats,2000)||short(episode.logline,1000)].join("\n\n")
  : ["Create an original synthetic narrator voiceover from the following dialogue text. Disclose synthetic audio to audiences. No voice cloning.",short(narration||episode.logline,1400)].join("\n\n");
 return {episode,prompt:prompt.slice(0,9000),entityCount:ids.length};
}
function decodeB64(input:string):Uint8Array{
 const binary=atob(input);const bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return bytes;
}
async function imageGenerate(prompt:string){
 const response=await fetch("https://api.openai.com/v1/images/generations",{
  method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
  body:JSON.stringify({model:imageModel,prompt,n:1,size:"1024x1536",quality:"high",output_format:"jpeg",output_compression:88}),
  signal:AbortSignal.timeout(115000)
 });
 const parsed=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw Error("Image provider HTTP "+response.status);
 const items=Array.isArray(parsed.data)?parsed.data as Array<Record<string,unknown>>:[];
 const b64=items[0]?.b64_json;
 if(typeof b64!=="string"||b64.length>21000000)throw Error("Image response invalid or exceeds safe size");
 return {bytes:decodeB64(b64),mime:"image/jpeg",ext:"jpg",usage:parsed.usage??null};
}
async function speechGenerate(text:string){
 if(!text.trim()||text.length>1500)throw Error("Voiceover must contain 1-1500 characters");
 const response=await fetch("https://api.openai.com/v1/audio/speech",{
  method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
  body:JSON.stringify({model:voiceModel,voice:"coral",input:text,response_format:"mp3",speed:1}),
  signal:AbortSignal.timeout(105000),
 });
 if(!response.ok)throw Error("Voice provider HTTP "+response.status);
 const b=new Uint8Array(await response.arrayBuffer());
 if(!b.length||b.length>14000000)throw Error("Audio response invalid or exceeds safe size");
 return {bytes:b,mime:"audio/mpeg",ext:"mp3",usage:null};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(req)});
 try{
  const user=await identify(req);
  if(!user)return respond(req,{error:"Administrator authentication required"},403);
  const opts=await config();
  const status={
   image_ready:Boolean(key&&imageModel)&&opts.ai_enabled===true&&opts.image_enabled===true,
   voice_ready:Boolean(key&&voiceModel)&&opts.ai_enabled===true&&opts.voice_enabled===true,
   image_configured:Boolean(key&&imageModel),
   voice_configured:Boolean(key&&voiceModel),
   paid_enabled:opts.ai_enabled===true,
  };
  if(req.method==="GET"){
   const {data,error}=await db.from("production_jobs")
    .select("id,episode_id,job_type,run_mode,state,output_text,error_details,input_snapshot,created_at,completed_at,estimated_cost_usd")
    .in("job_type",["image_panel","voiceover"]).order("created_at",{ascending:false}).limit(50);
   if(error)throw Error("Could not list media jobs");
   const {data:assets, error:assetError}=await db.from("media_assets")
    .select("id,episode_id,kind,storage_bucket,storage_path,status,provenance,created_at")
    .eq("storage_bucket",bucket).order("created_at",{ascending:false}).limit(40);
   if(assetError)throw Error("Could not load media artifacts");
   const decorated=await Promise.all((assets??[]).map(async a=>{
    const {data:signed}=await db.storage.from(a.storage_bucket).createSignedUrl(a.storage_path,600);
    return {id:a.id,episode_id:a.episode_id,kind:a.kind,status:a.status,
      created_at:a.created_at,provenance:a.provenance,signed_url:signed?.signedUrl??null};
   }));
   return respond(req,{jobs:data,assets:decorated,status});
  }
  if(req.method!=="POST")return respond(req,{error:"Unsupported method"},405);
  if(!["owner","editor","producer"].includes(user.role))return respond(req,{error:"Production permission required"},403);
  let input:Record<string,unknown>;
  try{input=await req.json()}catch{return respond(req,{error:"Invalid request body"},400)}
  const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(input.action==="queue"){
   const episodeId=String(input.episode_id??"");
   const kind=input.kind==="image_panel"?"image_panel":input.kind==="voiceover"?"voiceover":null;
   const mode=input.mode==="openai_media"?"openai_media":"prompt_preview";
   if(!idPattern.test(episodeId)||!kind)return respond(req,{error:"Invalid media request"},400);
   if(mode==="openai_media"&&kind==="image_panel")return respond(req,{error:"Storyboard image rendering now requires approved character visual references. Use Storyboard Pipeline in Production Engine."},409);
   if(mode==="openai_media"&&opts.pilot_mode===true&&(kind!=="image_panel"||episodeId!==opts.pilot_episode_id))return respond(req,{error:"Paid pilot is limited to The Tryout image panel"},409);
   if(mode==="openai_media"&&!status[kind==="image_panel"?"image_ready":"voice_ready"])
    return respond(req,{error:"Paid media provider is not enabled or configured"},409);
   const {episode,prompt,entityCount}=await sourceFor(episodeId,kind,short(input.narration,1300));
   const voiceText=short(input.narration,1300)||short(episode.logline,1300);
   if(kind==="voiceover"&&mode==="openai_media"&&voiceText.length<20)return respond(req,{error:"Narration must be at least 20 characters"},400);
   if(mode==="openai_media"&&!["producing","qa"].includes(episode.stage))
     return respond(req,{error:"Story and production approval required before paid media generation"},409);
   const {count}=await db.from("production_jobs").select("id",{head:true,count:"exact"}).eq("requested_by",user.id).gte("created_at",new Date(Date.now()-86400000).toISOString());
   if((count??0)>=25)return respond(req,{error:"Daily job creation limit reached"},429);
   const estimate=kind==="image_panel"?Number(opts.image_estimate_usd??0):Number(opts.voice_estimate_usd??0);
   const {data,error}=await db.from("production_jobs").insert({
    episode_id:episodeId,job_type:kind,run_mode:mode,
    provider:mode==="openai_media"?"openai":null,
    model_id:mode==="openai_media"?(kind==="image_panel"?imageModel:voiceModel):null,
    input_version:episode.content_version,
    input_snapshot:{episode_version:episode.content_version,entity_count:entityCount,narration:kind==="voiceover"?voiceText:null},
    prompt_text:prompt,requested_by:user.id, idempotency_key:crypto.randomUUID(),
    estimated_cost_usd:mode==="openai_media"?estimate:0,
    budget_usd:mode==="openai_media"?estimate:0,max_attempts:1
   }).select("id,job_type,run_mode,state").single();
   if(error)throw Error("Unable to queue media job");
   return respond(req,{job:data},201);
  }
  if(input.action==="execute"){
   const jobId=String(input.job_id??"");
   if(!idPattern.test(jobId))return respond(req,{error:"Invalid job id"},400);
   const {data:job,error}=await db.from("production_jobs").select("*").eq("id",jobId).single();
   if(error||!job||!["image_panel","voiceover"].includes(job.job_type))return respond(req,{error:"Media job not found"},404);
   if(job.state!=="queued")return respond(req,{error:"Job is not pending"},409);
   if(job.run_mode==="openai_media"&&job.job_type==="image_panel")return respond(req,{error:"Legacy image jobs may not bypass the approved-reference pipeline. Use the Storyboard Pipeline."},409);

   if(job.run_mode==="openai_media"&&opts.pilot_mode===true&&(job.job_type!=="image_panel"||job.episode_id!==opts.pilot_episode_id))return respond(req,{error:"Paid pilot limits apply"},409);
   const {data:ep}=await db.from("episodes").select("stage,content_version").eq("id",job.episode_id).single();
   if(!ep||ep.content_version!==job.input_version)return respond(req,{error:"Episode changed, create a new job"},409);
   if(job.run_mode==="openai_media"&&!["producing","qa"].includes(ep.stage))return respond(req,{error:"Production stage no longer authorized"},409);
   let claimed=false;
   if(job.run_mode==="openai_media"){
    if(!status[job.job_type==="image_panel"?"image_ready":"voice_ready"])return respond(req,{error:"Generator is disabled"},409);
    const {data:ok,error:claimError}=await db.rpc("claim_ai_production_job",{p_job_id:job.id});
    if(claimError)return respond(req,{error:claimError.message},409);
    claimed=ok===true;
   }else{
    const {data:ok}=await db.from("production_jobs").update({state:"running",started_at:new Date().toISOString(),attempts:job.attempts+1,updated_at:new Date().toISOString()})
      .eq("id",job.id).eq("state","queued").select("id").maybeSingle();
    claimed=Boolean(ok);
   }
   if(!claimed)return respond(req,{error:"Job already in progress"},409);
   try{
    if(job.run_mode!=="openai_media"){
     const {data:done,error:saveError}=await db.from("production_jobs").update({
      output_text:job.prompt_text,state:"completed",completed_at:new Date().toISOString(),
      updated_at:new Date().toISOString()
     }).eq("id",job.id).select("id,state,output_text").single();
     if(saveError)throw Error("Unable to save creative brief");
     return respond(req,{job:done});
    }
    const output=job.job_type==="image_panel"
      ?await imageGenerate(String(job.prompt_text??""))
      :await speechGenerate(String(job.input_snapshot?.narration??""));
    const path=job.episode_id+"/"+job.id+"."+output.ext;
    const {error:uploadError}=await db.storage.from(bucket).upload(path,output.bytes,{contentType:output.mime,upsert:false,cacheControl:"3600"});
    if(uploadError)throw Error("Media generation completed but secure upload failed: "+uploadError.message);
    const {data:asset,error:assetError}=await db.from("media_assets").insert({
     episode_id:job.episode_id,kind:job.job_type==="image_panel"?"panel":"audio",
     storage_bucket:bucket,storage_path:path,status:"review",asset_version:job.input_version,
     provenance:{job_id:job.id,model:job.model_id,generated_by:"openai",synthetic:job.job_type==="voiceover",review_required:true}
    }).select("id").single();
    if(assetError)throw Error("Asset stored but metadata creation failed");
    const {error:saveError}=await db.from("production_jobs").update({
     state:"needs_review",result:{media_asset_id:asset.id},
     usage_tokens:output.usage,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()
    }).eq("id",job.id);
    if(saveError)throw Error("Generated asset saved but job status update failed");
    await db.from("workflow_events").insert({job_id:job.id,episode_id:job.episode_id,
      event_type:"media_generated",detail:{asset_id:asset.id,kind:job.job_type,actor:user.id}});
    return respond(req,{job:{id:job.id,state:"needs_review"},asset_id:asset.id});
   }catch(e){
    const reason=e instanceof Error?e.message:"Media provider error";
    await db.from("production_jobs").update({state:"failed",error_details:reason.slice(0,300),completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",job.id);
    return respond(req,{error:reason},502);
   }
  }
  return respond(req,{error:"Unknown action"},400);
 }catch(e){return respond(req,{error:e instanceof Error?e.message:"Internal error"},500)}
});
