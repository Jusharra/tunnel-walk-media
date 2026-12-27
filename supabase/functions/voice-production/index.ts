import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const db=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{auth:{persistSession:false,autoRefreshToken:false}});
const key=Deno.env.get("ELEVENLABS_API_KEY")?.trim();
const model="eleven_multilingual_v2";
const bucket="production-private";
const pilot="b9f1e123-31db-443a-a6a7-e8101bd1aae3";
const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Cue={key:string;who:string;text:string;at:number;voice:string;direction:string};
const original:Cue[]=[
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
function headers(req:Request){const o=req.headers.get("origin")??"";const ok=o==="https://tunnelwalkmedia.netlify.app"||/^https:\/\/[a-z0-9-]+--tunnelwalkmedia\.netlify\.app$/.test(o);return {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Origin":ok?o:"https://tunnelwalkmedia.netlify.app","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};}
function send(req:Request,body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:headers(req)})}
async function who(req:Request){const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")??"")?.[1];if(!token)return null;const {data,error}=await db.auth.getUser(token);if(error||!data.user)return null;const {data:member}=await db.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();return member?{id:data.user.id,role:String(member.role)}:null;}
async function screenplay(id:string){if(!uid.test(id))throw Error("Invalid episode");const {data:ep,error}=await db.from("episodes").select("id,content_version,stage,script").eq("id",id).single();if(error||!ep)throw Error("Episode unavailable");if(ep.stage==="published")return ep;if(!["producing","qa"].includes(ep.stage))throw Error("Complete story and production approval, then approve the script in Production Engine.");const {data:sr}=await db.from("script_reviews").select("id").eq("episode_id",id).eq("decision","approved").eq("reviewed_script",ep.script).limit(1);if(!sr?.length)throw Error("Approved locked screenplay required");return ep;}
async function records(id:string){const {data,error}=await db.from("media_assets").select("id,status,storage_path,provenance,asset_version,created_at").eq("episode_id",id).eq("kind","audio").order("created_at",{ascending:false}).limit(1000);if(error)throw Error("Could not load voice library");return (data??[]).filter(x=>x.provenance?.source==="tunnel_voice");}

type Cast={provider:"elevenlabs"|"actor";id:string;name:string};
type Speaker={id:string;name:string;cast:Cast|null};
type Line=Cue&{speaker?:string;cast?:Cast|null};
const voiceId=/^[a-zA-Z0-9_-]{5,120}$/;
const castKey=(id:string)=>"twm_voice_"+id;
const modelUrl="https://api.elevenlabs.io";
function validTake(a:any,cue:Line,version:number){
 const p=a.provenance;
 return a.asset_version===version&&cue.key===p?.cue_key&&
  (!cue.speaker||!!cue.cast&&cue.speaker===p.entity_id&&cue.cast.id===p.voice_id&&p.line===cue.text);
}
const libraryLimit="Shared Voice Library voices need a paid ElevenLabs API plan for new dialogue, even in My Voices. Adding credits alone won’t unlock them.";
async function provider(path:string,body?:unknown,timeout=65000){
 if(!key)throw Error("Add ELEVENLABS_API_KEY to Supabase Edge Function Secrets first.");
 const res=await fetch(modelUrl+path,{method:body?"POST":"GET",headers:{"xi-api-key":key,"Content-Type":"application/json"},
  body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(timeout)});
 if(!res.ok){
  const payload=await res.json().catch(()=>null);
  const detail=payload?.detail??payload?.error;
  // Only expose recognized causes and short provider codes, never raw responses or credentials.
  const code=String(detail?.status||detail?.code||payload?.code||"").toLowerCase();
  const info=(code+" "+String(detail?.message??(typeof detail==="string"?detail:payload?.message??""))).toLowerCase();
  const hint=/free[ _-](tier|plan|account|users?)|subscription_required|paid[ _-]plan|upgrade your|only available.*paid/.test(info)
   ? "ElevenLabs requires a different plan for this request. "+(path.includes("text-to-speech")?libraryLimit:"Check subscription access.")
   :/quota|insufficient.*credit|credit_limit/.test(info)?"Credit limit reached. Check both workspace usage and the website key’s spending limit."
   :/missing_permissions|missing permission|insufficient_permissions/.test(info)?"This key lacks permission for "+(path.includes("text-to-speech")?"Text to Speech.":path.includes("/voices/add/")?"adding voices.":"reading voices.")
   :/invalid_api_key|invalid key|unauthenticated/.test(info)?"The website key was rejected. Check the Supabase secret."
   :/voice_not_found|voice_not_available|voice_not_allowed/.test(info)?"Voice unavailable. Check access in My Voices or choose another voice."
   :/unusual_activity|detected_unusual|suspicious/.test(info)?"ElevenLabs has restricted this request. Check your account notices or contact ElevenLabs support."
   :res.status===402?"ElevenLabs declined this request for billing or plan access. Check the API subscription for the workspace connected to this site."
   :res.status===429?"Too many requests. Wait before trying again.":"Request declined. Check the provider dashboard for details.";
  throw Error("ElevenLabs HTTP "+res.status+(/^[a-z_]{3,55}$/.test(code)?" ("+code+")":"")+". "+hint);
 }
 return res;
}
function view(v:any){
 return {id:v.voice_id,name:String(v.name||"Unnamed voice").slice(0,120),category:v.category,
   preview:typeof v.preview_url==="string"&&v.preview_url.startsWith("https://")?v.preview_url:null};
}
async function casting(ids:string[]){
 if(!ids.length)return [];
 const {data,error}=await db.from("app_settings").select("key,value").in("key",ids.map(castKey));
 if(error)throw Error("Unable to load character voice choices");
 return data??[];
}
async function speakers(ep:string){
 const {data,error}=await db.from("episode_entities").select("world_entities!inner(id,name,kind)").eq("episode_id",ep).eq("world_entities.kind","character");
 if(error)throw Error("Could not read episode cast");
 const people=(data??[]).map((row:any)=>row.world_entities);
 const assignments=await casting(people.map(p=>p.id));
 return people.map(p=>({id:p.id,name:p.name,cast:assignments.find(row=>row.key===castKey(p.id))?.value??null})) as Speaker[];
}
// Studio reads never create production assets or change a character's casting.
const pilotRoles:Record<string,string>={
 "4dacc6fe-13d7-43cc-a2be-219ac41f738f":"Marcus Reed",
 "a38b71a3-83f6-44cc-863e-62f5180e771d":"Coach Della Price"
};
function speakerName(text:string){
 return text.replace(/["“][^"”]+["”]/g,"").replace(/[^a-z0-9]+/gi," ").trim().toLowerCase();
}
function scriptDialogue(script:string,name:string,castNames:string[]){
 const full=speakerName(name);
 const plain=full.replace(/^coach /,"");
 const words=plain.split(" ");
 const aliases=new Set([full,plain]);
 if(words.length>1){
  for(const shortName of [words[0],words[words.length-1]]){
   const matches=castNames.filter(n=>speakerName(n).replace(/^coach /,"").split(" ").includes(shortName));
   if(matches.length===1){
    aliases.add(shortName);
    if(full.startsWith("coach "))aliases.add("coach "+shortName);
   }
  }
 }
 const lines:string[]=[];
 for(const row of script.split(/\r?\n/)){
  const heading=row.trim().replace(/^#{1,6}\s+/,"");
  if(/^(?:\*{1,2})?(?:END_OF_SCRIPT|CONTINUITY(?:\s+FLAGS|\s+NOTES)?\b)/i.test(heading))break;
  const match=/^(?:[-*]\s+)?(?:\*{1,2}|_{1,2})?([^:]+?):\s*(?:\*{1,2}|_{1,2})?\s*(.+)$/.exec(heading);
  if(!match||!aliases.has(speakerName(match[1].replace(/(?:\s*\([^)]*\))+\s*(?:\*{1,2}|_{1,2})?$/,""))))continue;
  const text=match[2].trim().replace(/^\*\*(.+)\*\*$/,"$1")
   .replace(/^(?:\([^)]*\)\s*)+/,"").replace(/^(?:"(.+)"|“(.+?)”)$/,"$1$2").trim();
  if(text&&text.length<=240)lines.push(text);
 }
 return [...new Set(lines)];
}

async function auditionLines(req:Request,episodeId:string,character:{id:string;name:string;universe_id:string}){
 if(!uid.test(episodeId))return send(req,{error:"Choose an episode."},400);
 const {data:episode,error:episodeError}=await db.from("episodes")
  .select("id,stage,content_version,script").eq("id",episodeId).eq("universe_id",character.universe_id)
  .neq("stage","archived").maybeSingle();
 if(episodeError)throw Error("Could not read the episode script.");
 if(!episode)return send(req,{error:"Episode unavailable for this character."},404);
 if(episode.id===pilot){
  return send(req,{source:"approved",lines:original.filter(c=>c.who===pilotRoles[character.id]).map(c=>c.text)});
 }

 let script=String(episode.script??"");
 let approved=episode.stage==="published";
 if(script.trim()&&!approved){
  const {data:review,error}=await db.from("script_reviews").select("id").eq("episode_id",episode.id)
   .eq("decision","approved").eq("reviewed_script",script).limit(1);
  if(error)throw Error("Could not verify the script's review status.");
  approved=!!review?.length;
 }
 if(!approved){
  const {data:draft,error}=await db.from("production_jobs").select("output_text").eq("episode_id",episode.id)
   .eq("job_type","script_draft").eq("run_mode","anthropic_text").eq("state","needs_review")
   .eq("input_version",episode.content_version).eq("result->>quality_status","complete")
   .order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(error)throw Error("Could not read the current script draft.");
  script=String(draft?.output_text||script);
 }
 if(!script.trim())return send(req,{source:null,lines:[]});

 const {data:people,error:peopleError}=await db.from("world_entities").select("name")
  .eq("universe_id",character.universe_id).eq("kind","character");
 if(peopleError)throw Error("Could not match speakers to characters.");
 const lines=scriptDialogue(script,character.name,(people??[]).map(p=>p.name));
 if(!approved)return send(req,{source:"draft",lines});

 const prefix="twm-line:"+episode.id+":"+episode.content_version+":";
 const {data:cues,error:cueError}=await db.from("app_settings").select("value")
  .like("key",prefix+"%").eq("value->>speaker",character.id);
 if(cueError)throw Error("Could not read saved dialogue cues.");
 const cueLines=(cues??[]).map(c=>c.value).sort((a,b)=>a.at-b.at).map(c=>c.text)
  .filter((text):text is string=>typeof text==="string"&&text.length<=240&&script.includes(text));
 return send(req,{source:"approved",lines:[...new Set([...cueLines,...lines])]});
}

function profile(v:any){
 const tags=v.labels??v;
 return {...view(v),owner:v.public_owner_id??null,description:String(v.description??"").slice(0,420),
  tags:[tags.gender,tags.age,tags.accent,tags.descriptive].filter(t=>typeof t==="string").map(t=>t.replaceAll("_"," ")),
  rate:typeof v.rate==="number"?v.rate:null};
}
// My Voices mixes built-ins, owned voices and saved copies of shared voices.
async function communityIds(voices:any[]){
 const ids=voices.filter(v=>v.category!=="premade"&&v.is_owner!==true).map(v=>v.voice_id);
 const community=new Set<string>();
 if(!ids.length)return community;
 const query=new URLSearchParams({voice_type:"community",page_size:"20"});
 for(const id of ids)query.append("voice_ids",id);
 try{
  const page=await (await provider("/v2/voices?"+query,undefined,3500)).json();
  for(const v of page.voices)if(v.category==="professional"&&v.is_owner!==true)community.add(v.voice_id);
 }catch{/* A metadata lookup must never hide My Voices. */}
 return community;
}
async function browse(req:Request,input:any){
 const shared=input.action==="discover";
 const query=new URLSearchParams({page_size:"20"});
 const search=String(input.search??"").trim().slice(0,100);
 if(search)query.set("search",search);
 if(["young","middle_aged","old"].includes(input.age))query.set("age",input.age);
 if(["male","female","neutral"].includes(input.gender))query.set("gender",input.gender);
 if(shared){
  const page=Number(input.next||0);
  if(!Number.isSafeInteger(page)||page<0||page>10000)return send(req,{error:"Invalid page"},400);
  query.set("page",String(page));
  query.set("language","en");
  query.set("sort","trending");
  const data=await (await provider("/v1/shared-voices?"+query)).json();
  return send(req,{voices:data.voices.map((v:any)=>({...profile(v),library:true})),next:data.has_more?String(page+1):null});
 }
 if(input.next)query.set("next_page_token",String(input.next).slice(0,800));
 const data=await (await provider("/v2/voices?"+query)).json();
 const community=await communityIds(data.voices);
 const voices=data.voices.map((v:any)=>({...profile(v),library:v.is_library_voice===true||
   community.has(v.voice_id)||(v.is_owner===false&&v.category==="professional"&&!!v.sharing?.original_voice_id)}));
 return send(req,{voices,next:data.has_more?data.next_page_token:null});
}
async function audition(req:Request,input:any,entity:string,actor:string){
 const text=String(input.text??"").trim();
 const id=String(input.id??"");
 if(!voiceId.test(id)||!text||text.length>240)return send(req,{error:"Choose a voice and enter 1–240 characters."},400);
 // Reserve each distinct read once, even across tabs. Replays use private storage.
 const bytes=new TextEncoder().encode(JSON.stringify([entity,id,text,model]));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const lock="twm-audition:"+digest;
 const path="auditions/"+entity+"/"+digest+".mp3";
 const signed=async(cached:boolean)=>{
  const {data,error}=await db.storage.from(bucket).createSignedUrl(path,1800);
  if(error||!data?.signedUrl)throw Error("Could not open private audio. Refresh to check again.");
  return send(req,{url:data.signedUrl,cached});
 };
 const {data:prior,error}=await db.from("app_settings").select("value").eq("key",lock).maybeSingle();
 if(error)throw Error("Unable to check saved auditions");
 if(prior?.value?.ready)return await signed(true);
 if(prior)return send(req,{error:"This read is pending. Check ElevenLabs history before retrying."},409);
 if(input.action==="replay"){
  // Check only after a cache miss. Restricted speech keys may lack user-read access.
  // This is advisory only. ElevenLabs enforces access on every generation.
  if(input.library===true){
   let tier="";
   try{tier=(await (await provider("/v1/user/subscription",undefined,3500)).json()).tier}
   catch{/* Explicitly warn before confirmation if the key cannot read the plan. */}
   return send(req,{url:null,plan:tier==="free"?"free":tier?"paid":"unknown"});
  }
  return send(req,{url:null});
 }
 if(!key||input.confirm_paid_request!==true)return send(req,{error:"Confirm the credit charge first."},403);
 const audit={actor,entity,id,characters:text.length,started:Date.now()};
 const {error:busy}=await db.from("app_settings").insert({key:lock,value:audit});
 if(busy)return send(req,{error:"This audition is already being processed. Try replaying it shortly."},409);
 let response:Response;
 try{
  response=await provider("/v1/text-to-speech/"+id+"?output_format=mp3_44100_128",{
   model_id:model,text,voice_settings:{stability:0.48,similarity_boost:0.82,use_speaker_boost:true}
  });
 }catch(e){
  if(e instanceof Error&&/^ElevenLabs HTTP 4\d\d/.test(e.message)){
   await db.from("app_settings").delete().eq("key",lock);
   return send(req,{error:e.message},422);
  }
  throw Error("Read interrupted. Check provider history before requesting another take.");
 }
 const audio=new Uint8Array(await response.arrayBuffer());
 if(audio.length<512||audio.length>5000000)throw Error("Unexpected audio length. Check ElevenLabs history.");
 const {error:upload}=await db.storage.from(bucket).upload(path,audio,{contentType:"audio/mpeg",upsert:false});
 if(upload)throw Error("Could not store this read. Check ElevenLabs history.");
 const {error:mark}=await db.from("app_settings").update({value:{...audit,ready:true,label:String(input.label||id).trim().slice(0,120)},updated_at:new Date().toISOString()}).eq("key",lock);
 if(mark)throw Error("Audio saved but registration failed. Do not regenerate.");
 return await signed(false);
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:headers(req)});
 try{
  const user=await who(req);if(!user)return send(req,{error:"Sign in as staff"},403);
  const owner=user.role==="owner",editor=owner||user.role==="editor",producer=editor||user.role==="producer";
  const input=req.method==="POST"?await req.json():{};
  const action=String(input.action??"");
  if(action==="roster"){
   const {data:people,error}=await db.from("world_entities").select("id,name,role,universe_id").eq("kind","character").order("name");
   if(error)throw Error("Unable to load characters");
   const roles=(people??[]).map(p=>({...p,lines:original.filter(c=>c.who===pilotRoles[p.id]).map(c=>c.text)}));
   const {data:episodes,error:episodeError}=await db.from("episodes")
    .select("id,title,universe_id,stage").neq("stage","archived").order("episode_number").limit(100);
   if(episodeError)throw Error("Unable to load audition episodes.");
   return send(req,{people:roles,episodes,can_edit:editor,owner,configured:!!key});
  }
  if(action==="audition_lines"){
   if(!editor)return send(req,{error:"Editor permission required"},403);
   const entity=String(input.entity_id??"");
   if(!uid.test(entity))return send(req,{error:"Select a character"},400);
   const {data:character,error}=await db.from("world_entities").select("id,name,universe_id")
    .eq("id",entity).eq("kind","character").maybeSingle();
   if(error)throw Error("Could not read the character.");
   if(!character)return send(req,{error:"Character not found"},404);
   return await auditionLines(req,String(input.episode_id??""),character);
  }
  if(["history","casting","voices","discover","add_voice","audition","replay","assign"].includes(action)){
   const entity=String(input.entity_id??"");
   if(!uid.test(entity))return send(req,{error:"Select a character"},400);
   const {data:character}=await db.from("world_entities").select("id").eq("id",entity).eq("kind","character").single();
   if(!character)return send(req,{error:"Character not found"},404);
   const saved=(await casting([entity]))[0]?.value??null;
   if(action==="history"){
    if(!owner)return send(req,{error:"Only the owner can replay auditions."},403);
    const {data,error}=await db.from("app_settings").select("key,value").like("key","twm-audition:%")
     .eq("value->>entity",entity).eq("value->>actor",user.id).eq("value->>ready","true")
     .order("updated_at",{ascending:false}).limit(6);
    if(error)throw Error("Could not load saved reads.");
    const reads=await Promise.all((data??[]).map(async row=>{
     const digest=row.key.slice("twm-audition:".length);
     const {id,label,characters,started}=row.value;
     if(!/^[a-f0-9]{64}$/.test(digest)||!voiceId.test(id))return null;
     const link=await db.storage.from(bucket).createSignedUrl("auditions/"+entity+"/"+digest+".mp3",1800);
     if(!link.data?.signedUrl)return null;
     return {id,name:label||id,characters,started,url:link.data.signedUrl};
    }));
    return send(req,{reads:reads.filter(Boolean)});
   }
   if(action==="casting")return send(req,{saved,configured:!!key,can_edit:editor});
   if(!editor)return send(req,{error:"Editor permission required"},403);
   if(action==="voices"||action==="discover")return await browse(req,input);
   if(action==="audition"||action==="replay"){
    if(!owner)return send(req,{error:"Only the owner can audition custom dialogue."},403);
    return await audition(req,input,entity,user.id);
   }
   if(action==="add_voice"){
    if(!owner||input.confirm_add!==true)return send(req,{error:"Owner confirmation required."},403);
    const ownerId=String(input.library_owner??""),id=String(input.id??""),name=String(input.name??"").trim().slice(0,120);
    if(!voiceId.test(ownerId)||!voiceId.test(id)||!name)return send(req,{error:"Select a shared voice."},400);
    try{
     const added=await (await provider("/v1/voices/add/"+ownerId+"/"+id,{new_name:name,bookmarked:true})).json();
     if(!voiceId.test(String(added.voice_id??"")))throw Error("Unexpected voice ID");
     return send(req,{added:added.voice_id});
    }catch{
     return send(req,{error:"Check My Voices first. If missing, add it in ElevenLabs using the voice ID or enable Voices write access on the website key."},422);
    }
   }
   if(input.confirm_rights!==true||input.previous!==(saved?.id??""))return send(req,{error:"Confirm voice rights and refresh the current assignment."},409);
   let cast:Cast;
   if(input.provider==="actor"){
    const name=String(input.name??"").trim().slice(0,100);
    if(!name)return send(req,{error:"Actor name required"},400);
    cast={provider:"actor",name,id:crypto.randomUUID()};
   }else{
    if(typeof input.id!=="string"||!voiceId.test(input.id))return send(req,{error:"Choose a voice"},400);
    const response=await provider("/v1/voices/"+input.id).catch(e=>{
     if(e instanceof Error&&/^ElevenLabs HTTP (401|403|404)/.test(e.message))
      throw Error("This voice is unavailable to the website. Save it to My Voices and select it there, then assign it again.");
     throw e;
    });
    const voice=view(await response.json());
    if(voice.id!==input.id)throw Error("Unable to verify this voice");
    cast={provider:"elevenlabs",id:voice.id,name:voice.name};
   }
   const {error}=await db.from("app_settings").upsert({key:castKey(entity),value:cast,updated_at:new Date().toISOString()});
   if(error)throw Error("Voice assignment failed");
   await db.from("workflow_events").insert({event_type:"character_voice_assigned",detail:{actor:user.id,entity,cast,previous:saved,rights_confirmed:true}});
   return send(req,{saved:cast});
  }
  const id=req.method==="GET"?new URL(req.url).searchParams.get("episode_id")??"":String(input.episode_id??"");
  const ep=await screenplay(id);
  const frozen=ep.stage==="published";
  const cast=await speakers(id);
  const prefix="twm-line:"+id+":"+ep.content_version+":";
  const {data:lines,error:lineErr}=await db.from("app_settings").select("value").like("key",prefix+"%");
  if(lineErr)throw Error("Dialogue unavailable");
  const cues:Line[]=id===pilot?original:(lines??[]).map(({value})=>{
   const speaker=cast.find(s=>s.id===value.speaker);
   return {...value,who:speaker?.name??"Missing speaker",cast:speaker?.cast??null,voice:speaker?.cast?.name??"Choose a voice"};
  }).sort((a,b)=>a.at-b.at);
  const all=await records(id);
  const assets=all.filter(a=>cues.some(c=>validTake(a,c,ep.content_version)));
  if(req.method==="GET"){
   const decorated=await Promise.all(assets.map(async a=>{
    const {data}=await db.storage.from(bucket).createSignedUrl(a.storage_path,600);
    return {id:a.id,status:a.status,cue_key:a.provenance.cue_key,voice:a.provenance.voice,model:a.provenance.model,created_at:a.created_at,asset_version:a.asset_version,signed_url:data?.signedUrl??null};
   }));
   return send(req,{cues,assets:decorated,cast,version:ep.content_version,script:ep.script,frozen,can_generate:!frozen&&owner&&!!key,
    can_approve:!frozen&&editor,can_record:!frozen&&producer,model,disclosure:frozen?"Published dialogue is read-only.":"Only approved takes for the current script and voice assignment enter the mix."});
  }
  if(req.method!=="POST"||!producer||frozen||id===pilot)return send(req,{error:"Read-only voice library"},403);
  if(input.version!==ep.content_version)return send(req,{error:"Script changed. Refresh dialogue."},409);
  if(action==="cue"){
   const text=String(input.text??"").trim(),at=Number(input.at);
   const actor=cast.find(c=>c.id===input.speaker);
   if(!editor||!actor||!text||text.length>450||!String(ep.script).includes(text)||!Number.isFinite(at)||at<0||at>=50)
    return send(req,{error:"Choose a cast member, an exact line of the approved script (max 450 characters) and a time under 50 seconds."},400);
   const existing=cues.find(c=>c.key===input.cue_key);
   if(existing&&(existing.speaker!==actor.id||existing.text!==text))return send(req,{error:"Only the time may change for an existing line."},409);
   const cueKey=existing?.key??crypto.randomUUID();
   if(cues.some(c=>c.at===at&&c.key!==cueKey))return send(req,{error:"Another line starts at that time."},409);
   const {error}=await db.from("app_settings").upsert({key:prefix+cueKey,value:{key:cueKey,speaker:actor.id,text,at},updated_at:new Date().toISOString()});
   if(error)throw Error("Could not save the dialogue timing");
   return send(req,{saved:true});
  }

  if(action==="review"){
   const a=assets.find(a=>a.id===input.asset_id);
   if(!editor||!a||a.status!=="review"||!["approved","rejected"].includes(input.decision))return send(req,{error:"Refresh and select an eligible take"},409);
   const {data:updated,error}=await db.from("media_assets").update({status:input.decision}).eq("id",a.id).eq("status","review").select("id").single();
   if(error||!updated)throw Error("Review failed");
   await db.from("workflow_events").insert({episode_id:id,event_type:"voice_asset_reviewed",detail:{actor:user.id,asset_id:a.id,decision:input.decision,cue_key:a.provenance.cue_key}});
   return send(req,{saved:true});
  }
  const cue=cues.find(c=>c.key===input.cue_key);
  if(!cue?.cast||cue.cast.id!==input.voice_id||!String(ep.script).includes(cue.text))return send(req,{error:"Voice or script changed. Refresh before making a take."},409);
  if(action==="init_recording"||action==="complete_recording"){
   if(cue.cast.provider!=="actor")return send(req,{error:"Assign a recording actor first"},409);
  if(action==="init_recording"){

   const mime=String(input.mime_type??"");
   const size=Number(input.size_bytes);
   if(!cue||!["audio/webm","audio/ogg"].includes(mime)||!Number.isSafeInteger(size)||size<512||size>5000000)
    return send(req,{error:"Supported recordings are WebM/OGG under 5 MB"},400);
   const assetId=crypto.randomUUID();
   const path=id+"/voice/recorded-v"+ep.content_version+"/"+user.id+"/"+cue.cast.id+"/"+cue.key+"/"+assetId+(mime==="audio/ogg"?".ogg":".webm");
   const {data:token,error}=await db.storage.from(bucket).createSignedUploadUrl(path);
   if(error||!token?.token)throw Error("Could not initialize private voice recording");
   return send(req,{upload:{id:assetId,path,token:token.token,mime_type:mime,size_bytes:size}},201);
  }
  if(action==="complete_recording"){
   const path=String(input.path??""),size=Number(input.size_bytes);
   const mimetype=String(input.mime_type??"");
   if(!cue||!["audio/webm","audio/ogg"].includes(mimetype)||!Number.isSafeInteger(size)||size<512||size>5000000)
    return send(req,{error:"Invalid recorded voice metadata"},400);
   const prefix=id+"/voice/recorded-v"+ep.content_version+"/"+user.id+"/"+cue.cast.id+"/"+cue.key+"/";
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
    provenance:{source:"tunnel_voice",method:"browser_microphone",cue_key:cue.key,voice:cue.cast.name,entity_id:cue.speaker,voice_id:cue.cast.id,line:cue.text,script_version:ep.content_version,ai_generated:false,paid_ai:false,created_by:user.id,editorial_review_required:true}})
    .select("id").single();
   if(error||!asset)throw Error("Voice recording could not be registered");
   await db.from("workflow_events").insert({episode_id:id,event_type:"browser_voice_recorded",detail:{actor:user.id,cue_key:cue.key,asset_id:asset.id,paid:false}});
   return send(req,{asset_id:asset.id,status:"review"},201);
  }

  }
  if(action!=="generate"||!owner||input.confirm_paid_request!==true||cue.cast.provider!=="elevenlabs"||!key)
   return send(req,{error:"Owner confirmation and an ElevenLabs voice are required."},403);
  const paid=all.filter(a=>a.provenance?.paid_ai&&a.asset_version===ep.content_version);
  const takes=paid.filter(a=>a.provenance.cue_key===cue.key&&a.provenance.voice_id===cue.cast?.id);
  if(takes.length!==input.attempt||takes.length>=2||paid.length>=18)
   return send(req,{error:"Refresh the library. Limit of two takes per voice per line and 18 per script version."},409);
  const lock="twm-voice-request:"+id+":"+ep.content_version+":"+paid.length;
  const {error:busy}=await db.from("app_settings").insert({key:lock,value:{started:Date.now(),actor:user.id,cue:cue.key}});
  if(busy)return send(req,{error:"Another request is in progress or needs review. Refresh before retrying."},409);
  let received=false;
  try{
   const response=await provider("/v1/text-to-speech/"+cue.cast.id+"?output_format=mp3_44100_128",{
    model_id:model,text:cue.text,voice_settings:{stability:0.48,similarity_boost:0.82,use_speaker_boost:true}
   });
   received=true;
   const audio=new Uint8Array(await response.arrayBuffer());
   if(audio.length<512||audio.length>5000000)throw Error("Unexpected audio length. Check ElevenLabs history before retrying.");
   const path=id+"/voice/episode-v"+ep.content_version+"/"+cue.key+"/"+crypto.randomUUID()+".mp3";
   const {error:upError}=await db.storage.from(bucket).upload(path,audio,{contentType:"audio/mpeg",upsert:false});
   if(upError)throw Error("Generated audio could not be saved. Check ElevenLabs history before retrying.");
   const {data:asset,error}=await db.from("media_assets").insert({episode_id:id,kind:"audio",storage_bucket:bucket,storage_path:path,
    asset_version:ep.content_version,status:"review",provenance:{source:"tunnel_voice",method:"elevenlabs",cue_key:cue.key,
    entity_id:cue.speaker,voice_id:cue.cast.id,voice:cue.cast.name,line:cue.text,model,script_version:ep.content_version,
    ai_generated:true,paid_ai:true,created_by:user.id,editorial_review_required:true}}).select("id").single();
   if(error||!asset)throw Error("Audio saved but registration failed. Do not regenerate.");
   await db.from("workflow_events").insert({episode_id:id,event_type:"voice_ai_generated",detail:{actor:user.id,cue_key:cue.key,asset_id:asset.id,model,paid:true}});
   return send(req,{asset_id:asset.id,status:"review"},201);
  }catch(e){
   if(!received)await db.from("app_settings").delete().eq("key",lock);
   throw e;
  }
 }catch(e){return send(req,{error:e instanceof Error?e.message:"Voice production failed"},500)}
});
