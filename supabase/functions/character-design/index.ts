import {createClient} from "npm:@supabase/supabase-js@2.89.0";

const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{auth:{persistSession:false,autoRefreshToken:false}});
const bucket="production-private";
const imageKey=Deno.env.get("OPENAI_API_KEY")??"";
const imageModel=Deno.env.get("OPENAI_IMAGE_MODEL")??"";
const validId=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const txt=(x:unknown,n=2000)=>typeof x==="string"?x.trim().slice(0,n):"";
function cors(req:Request){
 const origin=req.headers.get("origin")??"";
 const allowed=origin==="https://tunnel-walk-media.netlify.app"||/^https:\/\/[a-z0-9-]+--tunnel-walk-media\.netlify\.app$/.test(origin);
 return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
 "Access-Control-Allow-Origin":allowed?origin:"https://tunnel-walk-media.netlify.app",
 "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info",
 "Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
}
function reply(req:Request,body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:cors(req)});}
async function actor(req:Request){
 const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"")?.[1];
 if(!token)return null;
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const {data:member}=await db.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();
 return member?{id:data.user.id,role:member.role as string}:null;
}
async function config(){
 const {data,error}=await db.from("app_settings").select("value").eq("key","production_engine").single();
 if(error||!data?.value)throw Error("Production budget settings unavailable");
 return data.value as Record<string,unknown>;
}
async function character(id:string){
 if(!validId.test(id))throw Error("Invalid character ID");
 const {data,error}=await db.from("world_entities").select("id,universe_id,name,kind,role,look_notes,prompt_snippet,reference_sheet,canonical_version,metadata").eq("id",id).single();
 if(error||!data||data.kind!=="character")throw Error("Character not found");
 return data;
}
async function design(id:string){
 if(!validId.test(id))throw Error("Invalid design ID");
 const {data,error}=await db.from("character_designs").select("*").eq("id",id).single();
 if(error||!data)throw Error("Design not found");
 return data;
}
function promptFor(e:Record<string,unknown>,type:string,direction:string){
 const variants:Record<string,string>={
  model_sheet:"One coherent character model sheet laid out as six professional reference views: front full-body, three-quarter full-body, side profile, back view, expressive face close-up and relaxed civilian look. Single consistent identity and proportions.",
  portrait:"A clear character identity portrait and a smaller side-profile identity reference, clean neutral background.",
  expressions:"Six distinct facial expressions of the SAME character, arranged as a clean reference sheet, with consistent skin, facial proportions, hair and distinguishing marks.",
  wardrobe:"A clean character wardrobe turnaround contrasting on-field uniform, casual clothes and an off-field story outfit; same person and consistent proportions."
 };
 return [
  "TUNNEL WALK MEDIA / CANONICAL CHARACTER DESIGN BRIEF",
  "Original fiction, Bay City Ironhawks universe. No real athlete likeness, real-league insignia, brand marks or existing anime character copies.",
  "Visual direction: premium hand-drawn 2D sports anime + manhwa, expressive faces, cinematic but suitable for a reusable animation character reference. Crisp line work, deliberate shapes and consistent colors.",
  "CHARACTER: "+txt(e.name,130),
  "ROLE: "+txt(e.role,300),
  "CANONICAL APPEARANCE (MUST RESPECT): "+txt(e.look_notes,2600),
  "CANONICAL PROMPT: "+txt(e.prompt_snippet,2200),
  "REFERENCE NOTES: "+txt(e.reference_sheet,1000),
  "REFERENCE TYPE: "+(variants[type]??variants.model_sheet),
  "ADDITIONAL ART DIRECTION (does not override canonical physical traits): "+(direction||"Keep the design faithful to established canon."),
  "Composition: portrait 2:3 sheet, uncluttered neutral background, no written labels, no watermark. Make every view of the same recognizable fictional person. Show distinguishing features clearly.",
  "This is a character asset reference, not an episode screenshot. Publication requires separate editorial authorization."
 ].join("\n\n").slice(0,7800);
}
function toBytes(b64:string){
 const raw=atob(b64);const out=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return out;
}
async function sunburst(prompt:string){
 const response=await fetch("https://api.openai.com/v1/images/generations",{
  method:"POST",headers:{"Authorization":"Bearer "+imageKey,"Content-Type":"application/json"},
  body:JSON.stringify({model:imageModel,prompt,n:1,size:"1024x1536",quality:"high",output_format:"jpeg",output_compression:88}),
  signal:AbortSignal.timeout(115000)
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw Error("Image generator HTTP "+response.status+"; check image API model/credits. No automatic retry.");
 const data=Array.isArray(body.data)?body.data as Array<Record<string,unknown>>:[];
 if(typeof data[0]?.b64_json!=="string"||data[0].b64_json.length>21000000)throw Error("Image provider returned no valid image bytes");
 return {bytes:toBytes(data[0].b64_json),usage:body.usage??null};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(req)});
 try{
  const user=await actor(req);if(!user)return reply(req,{error:"Authorized workspace session required"},403);
  const canEdit=["owner","editor"].includes(user.role);
  const canProduce=[...["owner","editor"],"producer"].includes(user.role);
  const cfg=await config();
  const ready=Boolean(imageKey&&imageModel&&cfg.ai_enabled===true&&cfg.image_enabled===true);
  if(req.method==="GET"){
   const [cr,dr,jr]=await Promise.all([
    db.from("world_entities").select("id,universe_id,name,role,kind,look_notes,prompt_snippet,reference_sheet,canonical_version,metadata").eq("kind","character").order("name").limit(150),
    db.from("character_designs").select("id,entity_id,design_version,design_type,source,source_canon_version,status,prompt_text,direction_notes,asset_id,generation_job_id,review_note,reviewed_at,created_at").order("created_at",{ascending:false}).limit(150),
    db.from("production_jobs").select("id,state,job_type,error_details,result,created_at").eq("job_type","character_sheet").order("created_at",{ascending:false}).limit(30)
   ]);
   if(cr.error||dr.error||jr.error)throw Error("Unable to load character studio records");
   const assetIds=(dr.data??[]).map(x=>x.asset_id).filter(Boolean);
   const a=assetIds.length?await db.from("media_assets").select("id,storage_bucket,storage_path,status,asset_version").in("id",assetIds):{data:[],error:null};
   if(a.error)throw Error("Character asset lookup failed");
   const signed=await Promise.all((a.data??[]).map(async x=>{
    const {data}=await db.storage.from(x.storage_bucket).createSignedUrl(x.storage_path,600);
    return {id:x.id,status:x.status,asset_version:x.asset_version,signed_url:data?.signedUrl??null};
   }));
   return reply(req,{characters:cr.data,designs:dr.data,assets:signed,jobs:jr.data,
    production:{can_edit:canEdit,can_produce:canProduce,can_authorize:user.role==="owner",
     image_ready:ready,image_model:imageModel||null,pilot_max_character_jobs:cfg.pilot_max_character_jobs??0,
     image_estimate_usd:cfg.image_estimate_usd??0.4,daily_estimated_usd:cfg.daily_estimated_usd,
     monthly_estimated_usd:cfg.monthly_estimated_usd}});
  }
  if(req.method!=="POST")return reply(req,{error:"Method not allowed"},405);
  let input:Record<string,unknown>;
  try{input=await req.json()}catch{return reply(req,{error:"Malformed JSON"},400)}
  const action=String(input.action??"");
  if(action==="save_profile"){
   if(!canEdit)return reply(req,{error:"Owner or editor required to modify canon"},403);
   const e=await character(String(input.entity_id??""));
   const look=txt(input.look_notes,3501),snippet=txt(input.prompt_snippet,3501),version=Number(input.expected_version);
   if(!Number.isSafeInteger(version)||look.length<30||look.length>3500||snippet.length<30||snippet.length>3500)
    return reply(req,{error:"Canon fields must each contain 30-3500 characters"},400);
   const {data,error}=await db.rpc("update_character_profile",{p_entity_id:e.id,p_expected_version:version,
     p_actor:user.id,p_look_notes:look,p_prompt_snippet:snippet,p_note:txt(input.note,1000)});
   if(error)return reply(req,{error:error.message},409);
   return reply(req,{profile:data});
  }
  if(action==="create_brief"){
   if(!canProduce)return reply(req,{error:"Production role required"},403);
   const e=await character(String(input.entity_id??""));
   const type=String(input.design_type??"model_sheet");
   if(!["model_sheet","portrait","expressions","wardrobe"].includes(type))return reply(req,{error:"Invalid design type"},400);
   const direction=txt(input.direction_notes,1200);
   const {data:last}=await db.from("character_designs").select("design_version").eq("entity_id",e.id).order("design_version",{ascending:false}).limit(1);
   const version=(last?.[0]?.design_version??0)+1;
   const {data,error}=await db.from("character_designs").insert({
    entity_id:e.id,design_version:version,design_type:type,source:"upload",status:"draft",
    prompt_text:promptFor(e,type,direction),direction_notes:direction,created_by:user.id,
    source_canon_version:e.canonical_version
   }).select("id,entity_id,design_version,status,prompt_text").single();
   if(error)return reply(req,{error:"Unable to create design brief; refresh and retry (another version may have been created)."},409);
   await db.from("workflow_events").insert({event_type:"character_design_brief_created",
     detail:{actor:user.id,entity_id:e.id,design_id:data.id,design_version:version}});
   return reply(req,{design:data},201);
  }
  if(action==="upload_reference"){
   if(!canProduce)return reply(req,{error:"Production role required"},403);
   const d=await design(String(input.design_id??""));
   if(d.status!=="draft"||d.asset_id||d.generation_job_id)return reply(req,{error:"Design already has a reference or generation attempt"},409);
   const e=await character(d.entity_id);
   if(e.canonical_version!==d.source_canon_version)return reply(req,{error:"Canon changed: create a fresh design brief"},409);
   const mime=String(input.mime_type??"");const base64=String(input.base64??"");
   if(!["image/jpeg","image/png","image/webp"].includes(mime)||base64.length<200||base64.length>7000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
    return reply(req,{error:"Provide a PNG, JPEG or WebP image under 5 MB"},400);
   let bytes:Uint8Array;try{bytes=toBytes(base64)}catch{return reply(req,{error:"Image data could not be decoded"},400)}
   if(bytes.length>5000000||bytes.length<100)return reply(req,{error:"Image file exceeds 5 MB or is empty"},400);
   const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
   const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71;
   const webp=String.fromCharCode(...bytes.subarray(0,4))==="RIFF"&&String.fromCharCode(...bytes.subarray(8,12))==="WEBP";
   if(!(mime==="image/jpeg"&&jpeg||mime==="image/png"&&png||mime==="image/webp"&&webp))
    return reply(req,{error:"File content does not match the declared image format"},400);
   const extension=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
   const path="character-designs/"+e.id+"/"+d.id+"."+extension;
   const {error:storeError}=await db.storage.from(bucket).upload(path,bytes,{contentType:mime,upsert:false,cacheControl:"3600"});
   if(storeError)return reply(req,{error:"Unable to save private reference image: "+storeError.message},409);
   const {data:a,error:ae}=await db.from("media_assets").insert({entity_id:e.id,kind:"reference",storage_bucket:bucket,
      storage_path:path,status:"review",asset_version:d.design_version,
      provenance:{design_id:d.id,source:"manual_upload",review_required:true,mime_type:mime}})
     .select("id").single();
   if(ae)throw Error("Image uploaded but metadata was not saved; contact support with design ID "+d.id);
   const {error:de}=await db.from("character_designs").update({asset_id:a.id,status:"review",source:"upload",
       updated_at:new Date().toISOString()}).eq("id",d.id).eq("status","draft").is("asset_id",null).select("id").single();
   if(de)throw Error("Reference uploaded but design could not be linked; contact support with design ID "+d.id);
   await db.from("workflow_events").insert({event_type:"character_reference_uploaded",
      detail:{actor:user.id,entity_id:e.id,design_id:d.id,asset_id:a.id}});
   return reply(req,{asset_id:a.id,design_id:d.id,status:"review"});
  }
  if(action==="review_design"){
   if(!canEdit)return reply(req,{error:"Owner/editor permission required"},403);
   const d=await design(String(input.design_id??"")); const e=await character(d.entity_id);
   if(e.canonical_version!==d.source_canon_version)
    return reply(req,{error:"Character canon changed since this brief; create a new design"},409);
   const decision=String(input.decision??"");
   if(!["approved","rejected","changes_requested"].includes(decision))return reply(req,{error:"Invalid review decision"},400);
   const note=txt(input.note,2000);
   if(decision!=="approved"&&note.length<10)return reply(req,{error:"Provide a review reason of at least 10 characters"},400);
   const {data,error}=await db.rpc("review_character_design",{p_design_id:d.id,p_actor:user.id,p_decision:decision,p_note:note||null});
   if(error)return reply(req,{error:error.message},409);
   return reply(req,{review:data});
  }
  if(action==="authorize_character_pilot"){
   if(user.role!=="owner")return reply(req,{error:"Owner role required to approve additional estimated AI spending"},403);
   if(input.confirm_extra_estimated_usd!==0.4)return reply(req,{error:"Explicit $0.40 estimated authorization required"},400);
   if(!ready||cfg.pilot_mode!==true||Number(cfg.pilot_max_character_jobs??0)!==0||
      Number(cfg.daily_estimated_usd)!==1.5||Number(cfg.monthly_estimated_usd)!==2)
    return reply(req,{error:"Pilot budget or provider configuration changed. No authorization recorded."},409);
   const {data:existing}=await db.from("production_jobs").select("id").eq("job_type","character_sheet").eq("run_mode","openai_media")
     .in("state",["running","needs_review","completed","waiting_external","failed"]).limit(1);
   if(existing?.length)return reply(req,{error:"Character image pilot has already been used"},409);
   const {error}=await db.from("app_settings").update({
     value:{...cfg,pilot_max_character_jobs:1,daily_estimated_usd:1.9}
   }).eq("key","production_engine");
   if(error)throw Error("Could not update budget authorization");
   await db.from("workflow_events").insert({event_type:"character_image_pilot_authorized",
    detail:{actor:user.id,estimated_additional_usd:0.4,daily_estimated_usd:1.9,monthly_estimated_usd:2,source:"owner_explicit_click"}});
   return reply(req,{authorized:true,estimated_extra_usd:0.4,daily_estimated_usd:1.9});
  }
  if(action==="queue_image"){
   if(!canProduce)return reply(req,{error:"Production role required"},403);
   if(!ready||Number(cfg.pilot_max_character_jobs??0)<1)return reply(req,{error:"Owner must authorize the one-time paid character pilot first"},409);
   const d=await design(String(input.design_id??""));const e=await character(d.entity_id);
   if(d.status!=="draft"||d.asset_id||d.generation_job_id)return reply(req,{error:"Design already has an image or pending generation"},409);
   if(e.canonical_version!==d.source_canon_version)return reply(req,{error:"Canon changed since brief creation"},409);
   const pilot=String(cfg.pilot_episode_id??"");
   const {data:link}=await db.from("episode_entities").select("entity_id").eq("episode_id",pilot).eq("entity_id",e.id).maybeSingle();
   const {data:ep}=await db.from("episodes").select("id,stage,content_version").eq("id",pilot).single();
   if(!link||ep?.stage!=="producing")return reply(req,{error:"Character must be linked to the approved Tryout pilot episode"},409);
   const {data:prior}=await db.from("production_jobs").select("id").eq("job_type","character_sheet").eq("run_mode","openai_media").neq("state","canceled").limit(1);
   if(prior?.length)return reply(req,{error:"Only one character Sunburst pilot job is permitted"},409);
   const estimate=Number(cfg.image_estimate_usd??0.4);
   const {data:job,error}=await db.from("production_jobs").insert({episode_id:pilot,job_type:"character_sheet",
     state:"queued",run_mode:"openai_media",provider:"openai",model_id:imageModel,
     input_version:ep.content_version,input_snapshot:{design_id:d.id,entity_id:e.id,canonical_version:e.canonical_version},
     prompt_text:d.prompt_text,idempotency_key:crypto.randomUUID(),requested_by:user.id,
     max_attempts:1,estimated_cost_usd:estimate,budget_usd:estimate}).select("id,state").single();
   if(error)throw Error("Could not queue character render");
   const {error:de}=await db.from("character_designs").update({generation_job_id:job.id,source:"sunburst",
     updated_at:new Date().toISOString()}).eq("id",d.id).eq("status","draft").is("generation_job_id",null).select("id").single();
   if(de)throw Error("Render job queued but design linking failed; do not repeat, contact support with job "+job.id);
   await db.from("workflow_events").insert({event_type:"character_image_queued",
    detail:{actor:user.id,entity_id:e.id,design_id:d.id,job_id:job.id,estimated_cost_usd:estimate}});
   return reply(req,{job},201);
  }
  if(action==="run_image"){
   if(!canProduce)return reply(req,{error:"Production role required"},403);
   const id=String(input.job_id??"");if(!validId.test(id))return reply(req,{error:"Invalid generation job ID"},400);
   const {data:job}=await db.from("production_jobs").select("*").eq("id",id).single();
   if(!job||job.state!=="queued"||job.job_type!=="character_sheet"||job.run_mode!=="openai_media")
    return reply(req,{error:"Character image job is not queued"},409);
   const d=await design(String(job.input_snapshot?.design_id??""));
   const e=await character(d.entity_id);
   const {data:ep}=await db.from("episodes").select("stage,content_version").eq("id",job.episode_id).single();
   if(d.generation_job_id!==job.id||d.asset_id||d.status!=="draft"||e.canonical_version!==d.source_canon_version
       ||ep?.stage!=="producing"||ep.content_version!==job.input_version)
    return reply(req,{error:"Source design or approved episode version changed. Cannot incur image API charge."},409);
   if(!ready)return reply(req,{error:"Image generation provider disabled"},409);
   const {data:claimed,error:claimErr}=await db.rpc("claim_ai_production_job",{p_job_id:job.id});
   if(claimErr)return reply(req,{error:claimErr.message},409);
   if(!claimed)return reply(req,{error:"Character image job already claimed"},409);
   try{
    const result=await sunburst(String(job.prompt_text??""));
    const path="character-designs/"+e.id+"/"+d.id+"-sunburst.jpg";
    const {error:upErr}=await db.storage.from(bucket).upload(path,result.bytes,
      {contentType:"image/jpeg",upsert:false,cacheControl:"3600"});
    if(upErr)throw Error("Provider rendered an image but private upload failed: "+upErr.message);
    const {data:a,error:assetErr}=await db.from("media_assets").insert({
      entity_id:e.id,kind:"reference",storage_bucket:bucket,storage_path:path,status:"review",
      asset_version:d.design_version,provenance:{source:"openai_image",model:imageModel,
       design_id:d.id,job_id:job.id,review_required:true}
    }).select("id").single();
    if(assetErr)throw Error("Image saved, but database asset registration failed");
    const {error:designErr}=await db.from("character_designs").update({asset_id:a.id,status:"review",
      source:"sunburst",updated_at:new Date().toISOString()}).eq("id",d.id).eq("status","draft");
    if(designErr)throw Error("Image saved, but design status could not be updated");
    const {error:jobErr}=await db.from("production_jobs").update({
      state:"needs_review",result:{media_asset_id:a.id,design_id:d.id,review_required:true},
      usage_tokens:result.usage,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()
    }).eq("id",job.id);
    if(jobErr)throw Error("Image saved, but production job status could not be updated");
    await db.from("workflow_events").insert({event_type:"character_image_generated",job_id:job.id,
      episode_id:job.episode_id,detail:{actor:user.id,entity_id:e.id,design_id:d.id,asset_id:a.id}});
    return reply(req,{job:{id:job.id,state:"needs_review"},asset_id:a.id,design_id:d.id});
   }catch(err){
    const reason=err instanceof Error?err.message:"Unexpected image provider error";
    await db.from("production_jobs").update({state:"failed",error_details:reason.slice(0,300),
       completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",job.id);
    return reply(req,{error:reason},502);
   }
  }
  return reply(req,{error:"Unknown studio action"},400);
 }catch(err){return reply(req,{error:err instanceof Error?err.message:"Character studio internal error"},500)}
});