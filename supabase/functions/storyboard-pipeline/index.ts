import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const admin=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{
 auth:{persistSession:false,autoRefreshToken:false}});
const OPENAI_KEY=Deno.env.get("OPENAI_API_KEY")??"";
const IMAGE_MODEL=Deno.env.get("OPENAI_IMAGE_MODEL")??"";
const ASTRA_MODEL="gpt-6.3-astra";
const ASTRA_ESTIMATE=0.05;
const GAME_BEATS=["arrival","locker_banter","wrist_tape","front_office","clipboard","cliffhanger"];
const GAME_CAMERAS=["track","push","hold"];
const BUCKET="production-private";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clip=(v:unknown,n:number)=>typeof v==="string"?v.trim().slice(0,n):"";
function cors(req:Request){
 const origin=req.headers.get("origin")??"";
 const allowed=origin==="https://tunnelwalkmedia.netlify.app"||
 /^https:\/\/[a-z0-9-]+--tunnelwalkmedia\.netlify\.app$/.test(origin);
 return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
 "Access-Control-Allow-Origin":allowed?origin:"https://tunnelwalkmedia.netlify.app",
 "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info",
 "Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
}
function send(req:Request,data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:cors(req)});}
async function member(req:Request){
 const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"")?.[1];
 if(!token)return null;
 const {data,error}=await admin.auth.getUser(token);
 if(error||!data.user)return null;
 const {data:m}=await admin.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();
 return m?{id:data.user.id,role:m.role as string}:null;
}
async function settings(){
 const {data,error}=await admin.from("app_settings").select("value").eq("key","production_engine").single();
 if(error||!data?.value)throw Error("Budget configuration unavailable");
 return data.value as Record<string,unknown>;
}
async function getEpisode(id:string){
 if(!uuid.test(id))throw Error("Invalid episode ID");
 const {data,error}=await admin.from("episodes").select("id,title,episode_number,universe_id,stage,content_version,script,logline")
  .eq("id",id).single();
 if(error||!data)throw Error("Episode not found");
 return data;
}
async function requireApprovedScript(ep:Record<string,unknown>){
 const {data,error}=await admin.from("script_reviews")
  .select("reviewed_script,decision,source_version")
  .eq("episode_id",ep.id).eq("decision","approved").order("created_at",{ascending:false}).limit(1);
 if(error||!data?.length||data[0].reviewed_script!==ep.script)
  throw Error("Episode screenplay must be editorially approved before storyboard production");
 if(!["producing","qa"].includes(String(ep.stage)))throw Error("Episode is not in the production stage");
}
function sections(script:string){
 const sceneMatches=[...script.matchAll(/^(HOOK|SCENE\s+\d+)(?:\s*:\s*|\s+)([^\r\n]*)$/gim)];
 const panelMatches=sceneMatches.length?[]:[...script.matchAll(/^(PANEL[ \t]+\d+)(?:[ \t]*:?[ \t]*[^\r\n]*)$/gim)];
 const matches=sceneMatches.length?sceneMatches:panelMatches;
 const seen=new Set<string>(),parts:Array<{key:string,title:string,body:string}>=[];
 for(let i=0;i<matches.length;i++){
  const m=matches[i];const key=m[1].toLowerCase().replace(/\s+/g,"_");
  if(seen.has(key))throw Error("Script contains duplicate scene labels");
  seen.add(key);
  let body=script.slice((m.index??0)+m[0].length,matches[i+1]?.index??script.length)
    .split(/\n\s*CONTINUITY FLAGS\b/i)[0].split(/\n\s*END_OF_SCRIPT\b/i)[0].trim();
  if(body.length>6500)body=body.slice(0,6500);
  if(body.length<25)throw Error("A storyboard scene has insufficient visual direction: "+key);
  parts.push({key,title:m[0].trim().slice(0,190),body});
 }
 if(panelMatches.length){
  if(![6,8].includes(parts.length)||parts.some((part,i)=>part.key!=="panel_"+(i+1)))
   throw Error("The saved screenplay must use six or eight consecutive numbered panels");
  if(parts.length===6)return parts;
  // The eight-panel format uses two adjacent beats each for the locker-room and office scenes.
  return [[0],[1,2],[3,4],[5],[6],[7]].map(group=>{
   const first=parts[group[0]],last=parts[group[group.length-1]];
   return first===last?first:{
    key:first.key+"_"+last.key,title:first.title+" / "+last.title,
    body:group.map(i=>parts[i].title+"\n"+parts[i].body).join("\n\n").slice(0,6500)
   };
  });
 }
 if(!parts.some(p=>p.key==="hook")||parts.length<5||parts.length>12||
    !parts.some(p=>p.key==="scene_4"))
  throw Error("Approved screenplay lacks a complete HOOK and scene structure");
 return parts;
}
function shouldAppear(name:string,scene:string){
 const n=name.toLowerCase().replace(/[^a-z\s]/g," ").split(/\s+/).filter(Boolean);
 let terms=n.filter(w=>w.length>2&&!["coach","big","bird","late","bloom"].includes(w));
 // Canonical entity names are controlled by the studio, not by the prompt.
 if(n.includes("marcus"))terms=["marcus","reed"];
 if(n.includes("della")&&n.includes("price"))terms=["della","price"];
 if(n.includes("nana")&&n.includes("june"))terms=["nana","june"]; // A text message from Grandma is not an on-screen character.
 if(n.includes("tre")&&n.includes("vance"))terms=["tre vance"];
 if(n.includes("lenny"))terms=["lenny","big bird"];
 const normalized=" "+scene.toLowerCase().replace(/[^a-z\s]/g," ").replace(/\s+/g," ")+" ";
 return terms.some(t=>normalized.includes(" "+t+" "));
}
async function linkedCharacters(episodeId:string,scriptSection:string){
 const {data:links,error:linkError}=await admin.from("episode_entities").select("entity_id").eq("episode_id",episodeId);
 if(linkError)throw Error("Could not load episode character associations");
 const ids=(links??[]).map(x=>x.entity_id);
 if(!ids.length)return [];
 const {data,error}=await admin.from("world_entities")
  .select("id,name,kind,look_notes,prompt_snippet,canonical_version,metadata")
  .in("id",ids).eq("kind","character").limit(40);
 if(error)throw Error("Could not load character canon");
 return (data??[]).filter(c=>shouldAppear(c.name,scriptSection));
}
async function dependencyCheck(shot:Record<string,unknown>){
 const chars=await linkedCharacters(String(shot.episode_id),String(shot.script_excerpt));
 const ids=chars.map(c=>String(c.metadata?.approved_character_design_id??"")).filter((id:string)=>uuid.test(id));
 const {data:designs,error}=ids.length?await admin.from("character_designs")
  .select("id,entity_id,status,design_version,source_canon_version,asset_id").in("id",ids)
  :{data:[],error:null};
 if(error)throw Error("Could not read approved character designs");
 const assetsIds=(designs??[]).map(d=>d.asset_id).filter(Boolean);
 const {data:assets,error:assetError}=assetsIds.length?await admin.from("media_assets")
  .select("id,entity_id,kind,status,storage_bucket,storage_path,asset_version").in("id",assetsIds)
  :{data:[],error:null};
 if(assetError)throw Error("Could not resolve approved reference assets");
 const refs:Array<Record<string,unknown>>=[],missing:string[]=[];
 for(const c of chars){
  const id=String(c.metadata?.approved_character_design_id??"");
  const d=(designs??[]).find(a=>a.id===id&&a.entity_id===c.id&&a.status==="approved"&&
    a.source_canon_version+1===c.canonical_version);
  const a=(assets??[]).find(a=>a.id===d?.asset_id&&a.entity_id===c.id&&a.kind==="reference"&&
    a.status==="approved"&&a.storage_bucket===BUCKET&&a.id===c.metadata?.approved_character_asset_id);
  if(!d||!a||c.metadata?.visual_reference_needs_revalidation===true){
    missing.push(c.name);continue;
  }
  refs.push({entity_id:c.id,character_name:c.name,canonical_version:c.canonical_version,
    design_id:d.id,design_version:d.design_version,asset_id:a.id,
    storage_bucket:a.storage_bucket,storage_path:a.storage_path,
    appearance:clip(c.look_notes,900),prompt_anchor:clip(c.prompt_snippet,400)});
 }
 return {refs,missing,character_count:chars.length};
}
function promptFor(ep:Record<string,unknown>,part:{key:string;title:string;body:string}){
 return [
  "TUNNEL WALK MEDIA / STORYBOARD / "+String(ep.title),
  "Approved script content version: "+ep.content_version,
  "Panel: "+part.title,
  "Generate ONE cinematic 9:16 hand-drawn 2D sports-anime/manhwa storyboard illustration from this precise approved script scene. Use original fictional art; never use real athletes, league logos, news or existing intellectual property.",
  "Scene (approved screenplay excerpt):\n"+part.body,
  "Preserve camera composition and narrative action of this scene. If approved character reference images accompany this request, use the supplied images as identity references; preserve skin tone, face proportions, hair, uniform, jersey and distinguishing features across the new scene. Keep the final panel itself cinematic rather than a character sheet.",
  "Avoid watermarks. Avoid accidental text or misleading real sports logos. Keep all unapproved characters out of frame unless the scene is an environment-only shot. Material is an internal draft requiring review."
 ].join("\n\n").slice(0,11000);
}
async function shotById(id:string){
 if(!uuid.test(id))throw Error("Invalid storyboard shot ID");
 const {data,error}=await admin.from("storyboard_shots").select("*").eq("id",id).single();
 if(error||!data)throw Error("Storyboard shot not found");
 return data;
}
async function freshShot(s:Record<string,unknown>){
 const ep=await getEpisode(String(s.episode_id));
 await requireApprovedScript(ep);
 if(ep.content_version!==s.episode_version)throw Error("Storyboard shot is stale: episode script changed");
 const parts=sections(String(ep.script??""));
 const part=parts.find(x=>x.key===s.scene_key&&x.body===s.script_excerpt);
 if(!part)throw Error("Approved screenplay scene has changed");
 return ep;
}
async function verifySnapshot(shot:Record<string,unknown>,recorded:Record<string,unknown>[]){
 const live=await dependencyCheck(shot);
 if(live.missing.length||!live.refs.length)throw Error("Approved visual references missing for: "+(live.missing.join(", ")||"this scene"));
 const current=JSON.stringify(live.refs.map(x=>[x.entity_id,x.canonical_version,x.design_id,x.asset_id]).sort());
 const prior=JSON.stringify(recorded.map(x=>[x.entity_id,x.canonical_version,x.design_id,x.asset_id]).sort());
 if(current!==prior)throw Error("Character visual canon changed; queue a fresh storyboard panel");
 return live;
}
function encode64(bytes:Uint8Array){
 let binary="";for(let i=0;i<bytes.length;i+=16384)
  binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(binary);
}
async function renderWithReferences(prompt:string,refs:Record<string,unknown>[]){
 if(!OPENAI_KEY||!IMAGE_MODEL)throw Error("Sunburst model is not configured");
 if(!refs.length||refs.length>3)throw Error("Requires 1-3 approved character reference images");
 const images:Array<{image_url:string}>=[];
 for(const ref of refs){
  const {data,error}=await admin.storage.from(BUCKET).download(String(ref.storage_path));
  if(error||!data)throw Error("Private approved character reference not accessible");
  if(data.size>5000000)throw Error("Reference image exceeds 5 MB");
  const bytes=new Uint8Array(await data.arrayBuffer());
  if(bytes.length<128)throw Error("Reference image is empty");
  const mime=bytes[0]===255&&bytes[1]===216?"image/jpeg":
    bytes[0]===137&&bytes[1]===80?"image/png":
    String.fromCharCode(...bytes.slice(0,4))==="RIFF"?"image/webp":null;
  if(!mime)throw Error("Approved image has unsupported format");
  images.push({image_url:"data:"+mime+";base64,"+encode64(bytes)});
 }
 const response=await fetch("https://api.openai.com/v1/images/edits",{
  method:"POST",headers:{"Authorization":"Bearer "+OPENAI_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({model:IMAGE_MODEL,prompt,images,n:1,size:"1024x1536",
    quality:"high",output_format:"jpeg",output_compression:88}),
  signal:AbortSignal.timeout(115000)
 });
 const parsed=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw Error("Reference-guided image API request HTTP "+response.status+
   ". No automatic retry; verify the provider model/credits.");
 const items=Array.isArray(parsed.data)?parsed.data as Array<Record<string,unknown>>:[];
 const b64=items[0]?.b64_json;
 if(typeof b64!=="string"||b64.length<100||b64.length>21000000)
  throw Error("Image provider did not return valid image data");
 const binary=atob(b64),out=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)out[i]=binary.charCodeAt(i);
 return {bytes:out,usage:parsed.usage??null};
}
async function planGameScene(scene:string,refs:Record<string,unknown>[]){
 const schema={type:"object",additionalProperties:false,required:["beat","camera","turn","energy"],
  properties:{beat:{type:"string",enum:GAME_BEATS},camera:{type:"string",enum:GAME_CAMERAS},
   turn:{type:"number"},energy:{type:"number"}}};
 const response=await fetch("https://api.openai.com/v1/responses",{
  method:"POST",headers:{"Authorization":"Bearer "+OPENAI_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({model:ASTRA_MODEL,store:false,reasoning:{effort:"low"},max_output_tokens:640,
   instructions:"Direct one silent seven-second stylized 3D sports cutscene in our browser game stage. Pick the beat matching the script, choose track, push or hold, choose when the decisive action happens (turn in seconds, 2 to 5), and acting intensity (energy, 0 to 1). Preserve supplied cast and wardrobe. The engine implements actions for each beat. No narration or code.",
   input:JSON.stringify({scene:clip(scene,1400),cast:refs.slice(0,3).map(x=>[x.character_name,clip(x.appearance,320)])}),
   text:{format:{type:"json_schema",name:"game_scene",strict:true,schema}}}),
  signal:AbortSignal.timeout(50000)
 });
 if(!response.ok)throw Error("Astra returned HTTP "+response.status+". Check model access and billing. No automatic retry.");
 const body=await response.json();
 const output=(Array.isArray(body.output)?body.output:[]).flatMap((item:{content?:unknown[]})=>Array.isArray(item.content)?item.content:[])
  .find((item:{type?:string})=>item.type==="output_text");
 if(body.status!=="completed"||typeof output?.text!=="string")throw Error("Astra did not return a complete scene direction.");
 const plan=JSON.parse(output.text);
 if(!GAME_BEATS.includes(plan?.beat)||!GAME_CAMERAS.includes(plan?.camera)||!Number.isFinite(plan?.turn)||!Number.isFinite(plan?.energy))
  throw Error("Astra returned unsupported scene direction.");
 return {direction:{beat:plan.beat,camera:plan.camera,turn:Math.min(5,Math.max(2,plan.turn)),
  energy:Math.min(1,Math.max(0,plan.energy))},usage:body.usage??null};
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(req)});
 try{
  const user=await member(req);
  if(!user)return send(req,{error:"Authorized workspace session required"},403);
  const canProduce=["owner","editor","producer"].includes(user.role);
  const canApprove=["owner","editor"].includes(user.role);
  const cfg=await settings();
  const imageReady=Boolean(OPENAI_KEY&&IMAGE_MODEL&&cfg.ai_enabled===true&&cfg.image_enabled===true);
  if(req.method==="GET"){
   const episodeId=new URL(req.url).searchParams.get("episode_id");
   let query=admin.from("storyboard_shots").select("*")
    .order("episode_version",{ascending:false}).order("shot_number",{ascending:true}).limit(80);
   if(episodeId){if(!uuid.test(episodeId))return send(req,{error:"Invalid episode ID"},400);
    query=query.eq("episode_id",episodeId);}
   const {data,error}=await query;
   if(error)throw Error("Could not list storyboard shots");
   const shots=await Promise.all((data??[]).map(async s=>{
    try{
     const deps=await dependencyCheck(s);
     const {data:preview}=s.asset_id?await admin.from("media_assets")
      .select("storage_bucket,storage_path,status").eq("id",s.asset_id).single():{data:null};
     const signed=preview?await admin.storage.from(preview.storage_bucket)
      .createSignedUrl(preview.storage_path,600):{data:null};
     return {...s,missing_references:deps.missing,required_character_count:deps.character_count,
      approved_reference_count:deps.refs.length,signed_url:signed.data?.signedUrl??null,
      reference_characters:deps.refs.map(x=>x.character_name)};
    }catch{return {...s,dependency_error:"Could not resolve character references",signed_url:null};}
   }));
   return send(req,{shots,production:{image_ready:imageReady,model:IMAGE_MODEL||null,
     astra_ready:!!OPENAI_KEY&&cfg.ai_enabled===true,astra_owner:user.role==="owner",astra_estimate_usd:ASTRA_ESTIMATE,
     can_produce:canProduce,can_approve:canApprove,
     pilot_image_jobs:cfg.pilot_max_image_jobs,estimate_usd:cfg.image_estimate_usd,
     monthly_estimated_usd:cfg.monthly_estimated_usd}});
  }
  if(req.method!=="POST")return send(req,{error:"Method not allowed"},405);
  if(!canProduce)return send(req,{error:"Production role required"},403);
  let input:Record<string,unknown>;
  try{input=await req.json()}catch{return send(req,{error:"Invalid request JSON"},400)}
  const action=String(input.action??"");
  if(action==="game_scene"||action==="direct_game_scene"){
   const sh=await shotById(String(input.shot_id??""));
   const ep=await freshShot(sh);
   if(sh.status==="stale")return send(req,{error:"Choose a current storyboard scene."},409);
   const deps=await dependencyCheck(sh);
   if(deps.missing.length)return send(req,{error:"Approve artwork for "+deps.missing.join(", ")+" before directing this scene."},409);
   const anchor=["astra-game-v1",sh.id,...deps.refs.map(ref=>String(ref.asset_id)).sort()].join(":");
   const {data:prior,error:priorError}=await admin.from("production_jobs").select("id,state,result")
    .eq("job_type","video_prompt").eq("episode_id",ep.id).eq("input_version",ep.content_version)
    .eq("input_snapshot->>anchor",anchor).order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(priorError)throw Error("Could not load saved scene direction.");
   async function gameResponse(direction:unknown){
    const reference_images=await Promise.all(deps.refs.map(async ref=>{
     const {data}=await admin.storage.from(BUCKET).createSignedUrl(String(ref.storage_path),600);
     return {name:String(ref.character_name),url:data?.signedUrl??null,appearance:String(ref.appearance??"")};
    }));
    return send(req,{game_scene:{direction,reference_images,title:sh.scene_title}});
   }
   if(prior?.state==="completed"&&prior.result?.direction)return await gameResponse(prior.result.direction);
   if(action==="game_scene")return await gameResponse(null);
   if(user.role!=="owner"||input.confirm!==true)return send(req,{error:"Owner confirmation is required for Astra direction."},403);
   if(!OPENAI_KEY||cfg.ai_enabled!==true)return send(req,{error:"Astra API access is unavailable in this workspace."},409);
   if(prior?.state==="running"||prior?.state==="queued")return send(req,{error:"Astra is already directing this frame. Reopen it to check the result."},409);
   const {data:job,error:jobError}=await admin.from("production_jobs").insert({
    episode_id:ep.id,job_type:"video_prompt",run_mode:"openai_media",state:"queued",provider:"openai",model_id:ASTRA_MODEL,
    input_version:ep.content_version,requested_by:user.id,estimated_cost_usd:ASTRA_ESTIMATE,budget_usd:ASTRA_ESTIMATE,
    idempotency_key:anchor+":"+(prior?.id??"first"),max_attempts:1,
    input_snapshot:{source:"astra_game_scene",shot_id:sh.id,anchor}
   }).select("id").single();
   if(jobError||!job)return send(req,{error:"Another direction request already owns this frame. Reopen the scene to check its status."},409);
   const {data:claimed,error:claimError}=await admin.rpc("claim_ai_production_job",{p_job_id:job.id});
   if(claimError||!claimed){
    await admin.from("production_jobs").update({state:"canceled",error_details:claimError?.message??"Budget reservation unavailable."})
     .eq("id",job.id).eq("state","queued");
    return send(req,{error:claimError?.message??"Could not reserve the scene budget."},409);
   }
   try{
    const result=await planGameScene(String(sh.script_excerpt),deps.refs);
    const {error}=await admin.from("production_jobs").update({state:"completed",result:{direction:result.direction},
     usage_tokens:result.usage,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",job.id);
    if(error)throw Error("Could not save Astra direction. Check usage before retrying.");
    return await gameResponse(result.direction);
   }catch(e){
    const message=e instanceof Error?e.message:"Astra direction failed.";
    await admin.from("production_jobs").update({state:"failed",error_details:message.slice(0,300),
     completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",job.id).eq("state","running");
    return send(req,{error:message},502);
   }
  }
  if(action==="prepare"){
   const ep=await getEpisode(String(input.episode_id??""));
   await requireApprovedScript(ep);
   const {count,error:countError}=await admin.from("storyboard_shots")
    .select("id",{count:"exact",head:true}).eq("episode_id",ep.id).eq("episode_version",ep.content_version);
   if(countError)throw Error("Could not verify existing storyboard plan");
   if((count??0)>0)return send(req,{prepared:false,existing:true,count});
   const parts=sections(String(ep.script??""));
   const rows=parts.map((part,i)=>({
    episode_id:ep.id,episode_version:ep.content_version,shot_number:i+1,
    scene_key:part.key,scene_title:part.title,script_excerpt:part.body,
    prompt_text:promptFor(ep,part),created_by:user.id
   }));
   const {data,error}=await admin.from("storyboard_shots").insert(rows)
    .select("id,shot_number,scene_key");
   if(error)return send(req,{error:"Storyboard version already prepared or unable to save: "+error.message},409);
   await admin.from("workflow_events").insert({episode_id:ep.id,event_type:"storyboard_prepared",
    detail:{actor:user.id,episode_version:ep.content_version,shots:rows.length,paid:false}});
   return send(req,{prepared:true,count:data?.length??0},201);
  }
  if(action==="init_manual_panel"){
   const sh=await shotById(String(input.shot_id??""));
   await freshShot(sh);
   if(sh.status!=="draft"||sh.job_id||sh.asset_id)return send(req,{error:"Storyboard shot already has a panel"},409);
   const mime=String(input.mime_type??""),size=Number(input.size_bytes);
   if(!["image/png","image/jpeg","image/webp"].includes(mime)||!Number.isSafeInteger(size)||size<512||size>5000000)
    return send(req,{error:"Use a PNG, JPEG or WebP image of 5 MB or less"},400);
   const dep=await dependencyCheck(sh);
   if(dep.missing.length)return send(req,{error:"Approve character designs before adding this storyboard frame: "+dep.missing.join(", ")},409);
   const {data:existing}=await admin.from("storyboard_manual_uploads").select("id,status,mime_type,size_bytes,storage_path,requested_by,expires_at")
    .eq("shot_id",sh.id).maybeSingle();
   if(existing){
    if(existing.status==="pending"&&existing.mime_type===mime&&Number(existing.size_bytes)===size&&
       existing.requested_by===user.id&&new Date(existing.expires_at).getTime()>Date.now()){
     const {data:uploaded}=await admin.storage.from(BUCKET).download(existing.storage_path);
     if(uploaded&&uploaded.size===size)
      return send(req,{upload:{id:existing.id,path:existing.storage_path,token:""},resume_pending:true});
    }
    return send(req,{error:"This scene has an existing upload that cannot be resumed. Refresh the pipeline and contact support if necessary."},409);
   }
   const id=crypto.randomUUID();
   const path=sh.episode_id+"/storyboard/manual/"+sh.id+"/"+id+"."+(mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg");
   const {data:sign,error:signError}=await admin.storage.from(BUCKET).createSignedUploadUrl(path);
   if(signError||!sign?.token)throw Error("Unable to initialize a private image upload");
   const {error:ins}=await admin.from("storyboard_manual_uploads").insert({
    id,shot_id:sh.id,episode_id:sh.episode_id,mime_type:mime,size_bytes:size,
    storage_path:path,requested_by:user.id,
    expires_at:new Date(Date.now()+2*60*60*1000).toISOString()
   });
   if(ins)throw Error("Could not save manual upload request");
   return send(req,{upload:{id,path,token:sign.token}},201);
  }
  if(action==="complete_manual_panel"){
   const id=String(input.upload_id??"");
   if(!uuid.test(id))return send(req,{error:"Invalid manual upload ID"},400);
   const {data:up,error:upError}=await admin.from("storyboard_manual_uploads").select("*")
    .eq("id",id).single();
   if(upError||!up||up.status!=="pending")return send(req,{error:"Manual upload not pending"},409);
   if(up.requested_by!==user.id&&!canApprove)return send(req,{error:"Cannot finalize another producer's upload"},403);
   if(new Date(up.expires_at).getTime()<Date.now())return send(req,{error:"Manual image upload has expired"},409);
   const sh=await shotById(up.shot_id);const ep=await freshShot(sh);
   if(sh.status!=="draft"||sh.asset_id||sh.job_id)return send(req,{error:"Scene was already populated"},409);
   const dep=await dependencyCheck(sh);
   if(dep.missing.length)return send(req,{error:"Character references missing: "+dep.missing.join(", ")},409);
   // Storage .info() does not consistently expose the byte length under metadata.size.
   // Read the private object itself instead; the upload is limited to 5 MB.
   const {data:uploaded,error:downloadError}=await admin.storage.from(BUCKET).download(up.storage_path);
   if(downloadError||!uploaded)return send(req,{error:"Storyboard image was not found in private storage"},409);
   const actual=uploaded.size;
   if(actual!==Number(up.size_bytes))return send(req,{error:"Image byte count mismatch: expected "+up.size_bytes+", received "+actual},409);
   const signature=new Uint8Array(await uploaded.slice(0,12).arrayBuffer());
   const png=signature[0]===137&&signature[1]===80&&signature[2]===78&&signature[3]===71;
   const jpg=signature[0]===255&&signature[1]===216&&signature[2]===255;
   const webp=String.fromCharCode(...signature.slice(0,4))==="RIFF"&&String.fromCharCode(...signature.slice(8,12))==="WEBP";
   if(!((up.mime_type==="image/png"&&png)||(up.mime_type==="image/jpeg"&&jpg)||(up.mime_type==="image/webp"&&webp)))
    return send(req,{error:"Uploaded storyboard file does not match the selected image type"},409);
   const {data:asset,error:assetError}=await admin.from("media_assets").insert({
    episode_id:ep.id,kind:"panel",storage_bucket:BUCKET,storage_path:up.storage_path,
    asset_version:ep.content_version,status:"review",
    provenance:{source:"manual_or_local",paid_ai:false,storyboard_shot_id:sh.id,
     reference_guided:false,approved_character_references:dep.refs.map(x=>({
      entity_id:x.entity_id,design_id:x.design_id,asset_id:x.asset_id,
      canonical_version:x.canonical_version})),review_required:true}
   }).select("id").single();
   if(assetError)throw Error("Image stored, but media asset registration failed");
   const {data:updated,error:shotError}=await admin.from("storyboard_shots").update({
    status:"needs_review",asset_id:asset.id,
    reference_manifest:dep.refs,missing_references:[],
    environment_only:dep.character_count===0,updated_at:new Date().toISOString()
   }).eq("id",sh.id).eq("status","draft").is("asset_id",null).select("id").maybeSingle();
   if(shotError||!updated)throw Error("Image saved but storyboard linkage failed; contact support with "+id);
   await admin.from("storyboard_manual_uploads").update({status:"completed",asset_id:asset.id}).eq("id",id);
   await admin.from("workflow_events").insert({episode_id:ep.id,event_type:"storyboard_local_panel_uploaded",
    detail:{actor:user.id,shot_id:sh.id,asset_id:asset.id,paid:false}});
   return send(req,{asset_id:asset.id,shot_id:sh.id,status:"needs_review"});
  }
  if(action==="queue_panel"){
   if(!imageReady)return send(req,{error:"Image API is not configured or enabled"},409);
   const sh=await shotById(String(input.shot_id??""));
   const ep=await freshShot(sh);
   if(cfg.pilot_mode===true && ep.id!==cfg.pilot_episode_id)
     return send(req,{error:"Paid storyboard pilot restricted to The Tryout"},409);
   if(sh.status!=="draft"||sh.job_id)return send(req,{error:"Storyboard panel already queued or reviewed"},409);
   const deps=await dependencyCheck(sh);
   if(deps.missing.length||!deps.refs.length)
     return send(req,{error:"Approved character visual references required before rendering: "+(deps.missing.join(", ")||"no visible character with an approved reference")},409);
   if(deps.refs.length>3)return send(req,{error:"This scene exceeds the maximum of three reference identities"},409);
   const {count}=await admin.from("production_jobs").select("id",{head:true,count:"exact"})
     .eq("job_type","image_panel").eq("run_mode","openai_media").neq("state","canceled");
   if(cfg.pilot_mode===true&&(count??0)>=Number(cfg.pilot_max_image_jobs??0))
     return send(req,{error:"The image panel pilot quota is already reserved or used"},409);
   const estimate=Number(cfg.image_estimate_usd??0.4);
   const {data:job,error:jobError}=await admin.from("production_jobs").insert({
    episode_id:ep.id,job_type:"image_panel",state:"queued",run_mode:"openai_media",
    provider:"openai",model_id:IMAGE_MODEL,input_version:ep.content_version,
    input_snapshot:{storyboard_shot_id:sh.id,scene_key:sh.scene_key,reference_manifest:deps.refs,
      reference_guided:true},prompt_text:sh.prompt_text,requested_by:user.id,
    idempotency_key:crypto.randomUUID(),max_attempts:1,
    estimated_cost_usd:estimate,budget_usd:estimate
   }).select("id,state,job_type").single();
   if(jobError)throw Error("Could not queue visual-reference storyboard job");
   const {data:updated,error:linkError}=await admin.from("storyboard_shots").update({
    status:"queued",job_id:job.id,reference_manifest:deps.refs,
    missing_references:[],updated_at:new Date().toISOString()
   }).eq("id",sh.id).eq("status","draft").is("job_id",null).select("id").maybeSingle();
   if(linkError||!updated)throw Error("Job exists but could not bind storyboard shot; do not retry. Job: "+job.id);
   await admin.from("workflow_events").insert({episode_id:ep.id,job_id:job.id,
    event_type:"storyboard_queued",detail:{actor:user.id,shot_id:sh.id,
      reference_asset_ids:deps.refs.map(x=>x.asset_id),estimated_cost_usd:estimate}});
   return send(req,{job},201);
  }
  if(action==="run_panel"){
   if(!imageReady)return send(req,{error:"Image generation disabled"},409);
   const sh=await shotById(String(input.shot_id??""));
   const ep=await freshShot(sh);
   if(sh.status!=="queued"||!sh.job_id)return send(req,{error:"Shot has no queued image job"},409);
   const {data:job}=await admin.from("production_jobs").select("*").eq("id",sh.job_id).single();
   if(!job||job.state!=="queued"||job.job_type!=="image_panel"||job.run_mode!=="openai_media"||
      job.episode_id!==ep.id||job.input_version!==ep.content_version||
      job.input_snapshot?.storyboard_shot_id!==sh.id||
      job.prompt_text!==sh.prompt_text||job.model_id!==IMAGE_MODEL)
    return send(req,{error:"Storyboard job is stale or does not match the approved scene"},409);
   const refs=Array.isArray(sh.reference_manifest)?sh.reference_manifest as Record<string,unknown>[]:[];
   await verifySnapshot(sh,refs);
   const {data:claimed,error:claimError}=await admin.rpc("claim_ai_production_job",{p_job_id:job.id});
   if(claimError)return send(req,{error:claimError.message},409);
   if(claimed!==true)return send(req,{error:"Image job was already claimed"},409);
   try{
    const output=await renderWithReferences(sh.prompt_text,refs);
    const path=ep.id+"/storyboard/"+sh.id+"/"+job.id+".jpg";
    const {error:uploadError}=await admin.storage.from(BUCKET).upload(path,output.bytes,
      {contentType:"image/jpeg",upsert:false,cacheControl:"3600"});
    if(uploadError)throw Error("Image generated but private storage upload failed: "+uploadError.message);
    const {data:asset,error:assetError}=await admin.from("media_assets").insert({
      episode_id:ep.id,kind:"panel",storage_bucket:BUCKET,storage_path:path,status:"review",
      asset_version:ep.content_version,
      provenance:{job_id:job.id,storyboard_shot_id:sh.id,scene_key:sh.scene_key,
        reference_guided:true,approved_character_references:refs.map(x=>({
         entity_id:x.entity_id,canonical_version:x.canonical_version,
         design_id:x.design_id,asset_id:x.asset_id})),model:IMAGE_MODEL,review_required:true}
    }).select("id").single();
    if(assetError)throw Error("Image stored but asset metadata insertion failed");
    const {error:shotError}=await admin.from("storyboard_shots").update({
      status:"needs_review",asset_id:asset.id,updated_at:new Date().toISOString()
    }).eq("id",sh.id).eq("status","queued");
    if(shotError)throw Error("Asset stored but shot state could not be updated");
    const {error:jobError}=await admin.from("production_jobs").update({
      state:"needs_review",result:{storyboard_shot_id:sh.id,media_asset_id:asset.id,
        reference_guided:true},usage_tokens:output.usage,completed_at:new Date().toISOString(),
      updated_at:new Date().toISOString()
    }).eq("id",job.id);
    if(jobError)throw Error("Asset stored but production job completion update failed");
    await admin.from("workflow_events").insert({episode_id:ep.id,job_id:job.id,
      event_type:"storyboard_panel_generated",detail:{actor:user.id,
        storyboard_shot_id:sh.id,asset_id:asset.id,
        reference_design_ids:refs.map(x=>x.design_id)}});
    return send(req,{job:{id:job.id,state:"needs_review"},asset_id:asset.id,shot_id:sh.id});
   }catch(e){
    const reason=e instanceof Error?e.message:"Image render failed";
    await admin.from("production_jobs").update({state:"failed",error_details:reason.slice(0,300),
      completed_at:new Date().toISOString(),updated_at:new Date().toISOString()})
      .eq("id",job.id);
    return send(req,{error:reason},502);
   }
  }
  if(action==="review_panel"){
   if(!canApprove)return send(req,{error:"Owner/editor role required"},403);
   const sh=await shotById(String(input.shot_id??""));
   await freshShot(sh);
   const decision=String(input.decision??""),note=clip(input.note,2000);
   if(!["approved","rejected"].includes(decision))
    return send(req,{error:"Invalid review decision"},400);
   const refs=Array.isArray(sh.reference_manifest)?sh.reference_manifest as Record<string,unknown>[]:[];
   if(!sh.environment_only)await verifySnapshot(sh,refs);
   else if((await dependencyCheck(sh)).character_count!==0) return send(req,{error:"Environment-only shot now has visible character dependencies"},409);
   const {data,error}=await admin.rpc("review_storyboard_shot",{
    p_shot_id:sh.id,p_actor:user.id,p_decision:decision,p_note:note||null
   });
   if(error)return send(req,{error:error.message},409);
   return send(req,{review:data});
  }
  return send(req,{error:"Unknown storyboard action"},400);
 }catch(e){return send(req,{error:e instanceof Error?e.message:"Storyboard internal error"},500);}
});
