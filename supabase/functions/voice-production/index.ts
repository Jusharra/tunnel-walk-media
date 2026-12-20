import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{auth:{persistSession:false,autoRefreshToken:false}});
const key=Deno.env.get("OPENAI_API_KEY")??"";
const model=Deno.env.get("TUNNEL_WALK_TTS_MODEL")??"gpt-4o-mini-tts";
const bucket="production-private";
const pilot="b9f1e123-31db-443a-a6a7-e8101bd1aae3";
const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Cue={key:string;who:string;text:string;at:number;voice:string;direction:string};
const cues:Cue[]=[
 {key:"marcus_dock",who:"Marcus Reed",text:"Don't sit down. If you sit down, you don't stand back up.",at:5.4,voice:"cedar",direction:"Deep male voice, Black American character, late twenties, quiet and exhausted but determined. Understated grit, emotionally restrained, natural speech."},
 {key:"prospect_one",who:"Prospect 1",text:"Who invited unc?",at:13.6,voice:"echo",direction:"Young cocky male athlete, mocking sideline banter, short and conversational."},
 {key:"prospect_two",who:"Prospect 2",text:"Bro smells like cardboard.",at:16.0,voice:"ash",direction:"Young arrogant male football prospect, amused and taunting, quick delivery."},
 {key:"coach_drill",who:"Coach Della Price",text:"Footwork's heavy, Thirty-Four. Turf doesn't care about your bedtime.",at:21.1,voice:"marin",direction:"Commanding athletic Black woman coach in her forties, incisive, crisp, firm and experienced, controlled intensity. Natural American English."},
 {key:"marcus_reply",who:"Marcus Reed",text:"Won't happen in the box, Coach.",at:25.1,voice:"cedar",direction:"Deep male voice, gasping slightly after a drill, resilient and determined, concise."},
 {key:"marcus_thought",who:"Marcus Reed",text:"Just daylight. Give me one inch.",at:30.1,voice:"cedar",direction:"Male inner monologue, concentrated, breathless and resolute, intimate voiceover."},
 {key:"prospect_sideline",who:"Sideline Prospect",text:"Look at him hit that crease!",at:35.1,voice:"echo",direction:"Excited young male football player shocked at the burst, shouts from sideline."},
 {key:"coach_end",who:"Coach Della Price",text:"Keep Thirty-Four. Cut the rest.",at:41.4,voice:"marin",direction:"Decisive Black woman head coach, clipped and authoritative, quiet confidence."},
 {key:"owner_threat",who:"Owner (radio voice)",text:"Cut him, Della. Or I cut you.",at:45.4,voice:"onyx",direction:"Male owner voice over headset, cold, intimidating, restrained and threatening. Deliberately terse."}
];
function headers(req:Request){const o=req.headers.get("origin")??"";const ok=o==="https://tunnel-walk-media.netlify.app"||/^https:\/\/[a-z0-9-]+--tunnel-walk-media\.netlify\.app$/.test(o);return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Origin":ok?o:"https://tunnel-walk-media.netlify.app","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};}
function send(req:Request,body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:headers(req)})}
async function who(req:Request){const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"")?.[1];if(!token)return null;const {data,error}=await db.auth.getUser(token);if(error||!data.user)return null;const {data:member}=await db.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();return member?{id:data.user.id,role:String(member.role)}:null;}
async function approvedPilot(id:string){if(id!==pilot||!uid.test(id))throw Error("Voice pilot is limited to Episode 1");const {data:ep,error}=await db.from("episodes").select("id,content_version,stage,script").eq("id",id).single();if(error||!ep||!["producing","qa"].includes(ep.stage))throw Error("Episode is not in production");const {data:sr}=await db.from("script_reviews").select("id").eq("episode_id",id).eq("decision","approved").eq("reviewed_script",ep.script).limit(1);if(!sr?.length)throw Error("Approved locked screenplay required");return ep;}
async function records(id:string){const {data,error}=await db.from("media_assets").select("id,status,storage_path,provenance,asset_version,created_at").eq("episode_id",id).eq("kind","audio").order("created_at",{ascending:false}).limit(80);if(error)throw Error("Could not load voice library");return (data??[]).filter(x=>x.provenance?.source==="tunnel_voice");}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:headers(req)});
 try{
  const user=await who(req);if(!user)return send(req,{error:"Authorized admin session required"},403);
  const editor=["owner","editor"].includes(user.role),producer=editor||user.role==="producer";
  const input=req.method==="POST"?await req.json().catch(()=>({})):{} as Record<string,unknown>;
  const id=req.method==="GET"?new URL(req.url).searchParams.get("episode_id")??"":String(input.episode_id??"");
  const ep=await approvedPilot(id);
  if(req.method==="GET"){
   const assets=await records(id);
   const decorated=await Promise.all(assets.map(async a=>{
    const {data}=await db.storage.from(bucket).createSignedUrl(a.storage_path,600);
    return {id:a.id,status:a.status,cue_key:a.provenance?.cue_key,voice:a.provenance?.voice,model:a.provenance?.model,created_at:a.created_at,asset_version:a.asset_version,signed_url:data?.signedUrl??null};
   }));
   return send(req,{cues,assets:decorated,can_generate:producer&&Boolean(key),can_approve:editor,model,disclosure:"AI-generated voices. The legacy Speech API model is scheduled for retirement January 6, 2027; migrate to Realtime voice generation before that date. Every Generate request is separately billable."});
  }
  if(req.method!=="POST")return send(req,{error:"Method not allowed"},405);
  if(!producer)return send(req,{error:"Production role required"},403);
  const action=String(input.action??"");
  if(action==="review"){
   if(!editor)return send(req,{error:"Owner/editor approval required"},403);
   const aid=String(input.asset_id??""),decision=String(input.decision??"");
   if(!uid.test(aid)||!["approved","rejected"].includes(decision))return send(req,{error:"Invalid voice review"},400);
   const {data:asset}=await db.from("media_assets").select("*").eq("id",aid).eq("episode_id",id).eq("kind","audio").single();
   if(!asset||asset.status!=="review"||asset.provenance?.source!=="tunnel_voice"||asset.asset_version!==ep.content_version)return send(req,{error:"Voice asset not eligible for review"},409);
   const {data:updated,error}=await db.from("media_assets").update({status:decision}).eq("id",aid).eq("status","review").select("id").maybeSingle();
   if(error||!updated)throw Error("Review could not be recorded");
   await db.from("workflow_events").insert({episode_id:id,event_type:"voice_asset_reviewed",detail:{actor:user.id,asset_id:aid,decision,cue_key:asset.provenance.cue_key}});
   return send(req,{decision,asset_id:aid});
  }
  if(action==="init_recording"){
   const cue=cues.find(c=>c.key===input.cue_key);
   const mime=String(input.mime_type??"");
   const size=Number(input.size_bytes);
   if(!cue||!["audio/webm","audio/ogg"].includes(mime)||!Number.isSafeInteger(size)||size<512||size>5000000)
    return send(req,{error:"Supported recordings are WebM/OGG under 5 MB"},400);
   const assetId=crypto.randomUUID();
   const path=id+"/voice/recorded-v"+ep.content_version+"/"+user.id+"/"+cue.key+"/"+assetId+(mime==="audio/ogg"?".ogg":".webm");
   const {data:token,error}=await db.storage.from(bucket).createSignedUploadUrl(path);
   if(error||!token?.token)throw Error("Could not initialize private voice recording");
   return send(req,{upload:{id:assetId,path,token:token.token,mime_type:mime,size_bytes:size}},201);
  }
  if(action==="complete_recording"){
   const path=String(input.path??""),size=Number(input.size_bytes),cue=cues.find(c=>c.key===input.cue_key);
   const mimetype=String(input.mime_type??"");
   if(!cue||!["audio/webm","audio/ogg"].includes(mimetype)||!Number.isSafeInteger(size)||size<512||size>5000000)
    return send(req,{error:"Invalid recorded voice metadata"},400);
   const prefix=id+"/voice/recorded-v"+ep.content_version+"/"+user.id+"/"+cue.key+"/";
   if(!path.startsWith(prefix)||!/^[-0-9a-f]+\.(webm|ogg)$/.test(path.slice(prefix.length)))
    return send(req,{error:"Invalid recorded voice upload path"},403);
   if((mimetype==="audio/webm"&&!path.endsWith(".webm"))||(mimetype==="audio/ogg"&&!path.endsWith(".ogg")))
    return send(req,{error:"Voice file extension and type differ"},409);
   const {data:file,error:downloadError}=await db.storage.from(bucket).download(path);
   if(downloadError||!file||file.size!==size)return send(req,{error:"Uploaded voice recording is missing or size differs"},409);
   const signature=new Uint8Array(await file.slice(0,4).arrayBuffer());
   if(mimetype==="audio/webm"&&!(signature[0]===26&&signature[1]===69&&signature[2]===223&&signature[3]===163))
    return send(req,{error:"Invalid WebM recording signature"},409);
   if(mimetype==="audio/ogg"&&String.fromCharCode(...signature)!=="OggS")
    return send(req,{error:"Invalid OGG recording signature"},409);
   const {data:prior}=await db.from("media_assets").select("id").eq("storage_path",path).limit(1);
   if(prior?.length)return send(req,{error:"Recording is already registered"},409);
   const {data:asset,error}=await db.from("media_assets").insert({episode_id:id,kind:"audio",storage_bucket:bucket,storage_path:path,asset_version:ep.content_version,status:"review",
    provenance:{source:"tunnel_voice",method:"browser_microphone",cue_key:cue.key,voice:"owner_recording",script_version:ep.content_version,ai_generated:false,paid_ai:false,created_by:user.id,editorial_review_required:true}})
    .select("id").single();
   if(error||!asset)throw Error("Voice recording could not be registered");
   await db.from("workflow_events").insert({episode_id:id,event_type:"browser_voice_recorded",detail:{actor:user.id,cue_key:cue.key,asset_id:asset.id,paid:false}});
   return send(req,{asset_id:asset.id,status:"review"},201);
  }
  if(action!=="generate")return send(req,{error:"Unknown voice action"},400);
  if(input.confirm_paid_request!==true)return send(req,{error:"Explicit paid generation authorization required"},409);
  if(!key)return send(req,{error:"Voice generation provider is not configured"},409);
  if(!["gpt-4o-mini-tts"].includes(model))return send(req,{error:"Configured speech model not supported by this adapter"},409);
  const cue=cues.find(c=>c.key===input.cue_key);if(!cue)return send(req,{error:"Unknown canonical dialogue cue"},400);
  if(!String(ep.script).includes(cue.text))return send(req,{error:"Dialogue differs from locked screenplay"},409);
  const existing=await records(id);const paid=existing.filter(x=>x.provenance?.paid_ai===true);const thisCue=paid.filter(x=>x.provenance?.cue_key===cue.key);
  if(paid.length>=18||thisCue.length>=2)return send(req,{error:"Voice pilot limit reached; no API request made"},409);
  const response=await fetch("https://api.openai.com/v1/audio/speech",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model,voice:cue.voice,input:cue.text,instructions:cue.direction,response_format:"mp3",speed:1.12}),signal:AbortSignal.timeout(45000)});
  if(!response.ok)return send(req,{error:"Voice provider returned HTTP "+response.status+". No automatic retry."},502);
  const audio=new Uint8Array(await response.arrayBuffer());
  if(audio.length<512||audio.length>4000000)throw Error("Invalid provider audio file");
  const path=id+"/voice/episode-v"+ep.content_version+"/"+cue.key+"/"+crypto.randomUUID()+".mp3";
  const {error:upError}=await db.storage.from(bucket).upload(path,audio,{contentType:"audio/mpeg",upsert:false});
  if(upError)throw Error("Voice generated but storage failed. Do not retry without checking the library.");
  const {data:asset,error}=await db.from("media_assets").insert({episode_id:id,kind:"audio",storage_bucket:bucket,storage_path:path,asset_version:ep.content_version,status:"review",provenance:{source:"tunnel_voice",method:"api_speech",cue_key:cue.key,voice:cue.voice,model,script_version:ep.content_version,ai_generated:true,paid_ai:true,created_by:user.id,editorial_review_required:true}}).select("id").single();
  if(error||!asset)throw Error("Voice created but asset registration failed. Do not retry.");
  await db.from("workflow_events").insert({episode_id:id,event_type:"voice_ai_generated",detail:{actor:user.id,cue_key:cue.key,asset_id:asset.id,model,paid:true}});
  return send(req,{asset_id:asset.id,status:"review"},201);
 }catch(e){return send(req,{error:e instanceof Error?e.message:"Voice production failed"},500)}
});
