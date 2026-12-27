import { createClient } from "npm:@supabase/supabase-js@2.89.0";

const API_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";
const OPENAI_TEXT_MODEL = Deno.env.get("OPENAI_TEXT_MODEL") ?? "";
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const ANTHROPIC_MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "";
const admin = createClient(API_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const kinds = ["script_draft", "storyboard_draft", "video_prompt", "continuity_review"] as const;
type Kind = typeof kinds[number];
const origins = Deno.env.get("SITE_ORIGIN")?.split(",").map(x => x.trim()) ?? [];
const cors = (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const allowed = origins.includes(origin) || /^https:\/\/(?:[a-z0-9-]+--)?tunnelwalkmedia\.netlify\.app$/.test(origin);
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": allowed ? origin : "https://tunnelwalkmedia.netlify.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
};
const reply = (req: Request, data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: cors(req) });

function clip(value: unknown, max = 6000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function member(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const jwt = auth.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return null;
  const { data: membership, error: memberError } = await admin.from("admin_members")
    .select("role").eq("user_id", data.user.id).maybeSingle();
  if (memberError || !membership) return null;
  return { id: data.user.id, role: membership.role as string };
}

async function settings() {
  const { data, error } = await admin.from("app_settings").select("value")
    .eq("key", "production_engine").single();
  if (error || !data?.value) throw Error("Production settings unavailable");
  return data.value as Record<string, unknown>;
}

async function buildPrompt(episodeId: string, type: Kind) {
  const { data: ep, error } = await admin.from("episodes")
    .select("id,title,episode_number,stage,content_version,logline,beats,script,video_prompt,panel_prompts,continuity_notes,arc_id,universe_id")
    .eq("id", episodeId).single();
  if (error || !ep) throw Error("Episode not found");
  const {data:series}=await admin.from("universes").select("title,synopsis,sports(name)").eq("id",ep.universe_id).single();
  const { data: links } = await admin.from("episode_entities").select("entity_id").eq("episode_id",episodeId);
  const ids = (links??[]).map(x => x.entity_id);
  const { data: entities } = ids.length
    ? await admin.from("world_entities").select("name,kind,role,look_notes,personality_voice,on_field,off_field,prompt_snippet")
        .in("id",ids).limit(30)
    : { data: [] };
  const arc = ep.arc_id
    ? await admin.from("story_arcs").select("title,summary,direction,season").eq("id",ep.arc_id).maybeSingle()
    : { data: null };
  const instructions: Record<Kind,string> = {
    script_draft: "Produce a COMPLETE 45-55 second original vertical 9:16 episode script. Start IMMEDIATELY with HOOK (0:00-0:04), then SCENE 1 through SCENE 5 (or SCENE 4 if needed), with nonoverlapping timestamps ending at 0:50 approximately. Each scene must include one concise visual/camera action, optional SFX, and no more than two short dialogue lines. Scenes must show off-field stakes, a setback appropriate to this episode, a sport-specific payoff, and a final unresolved cliffhanger. Place continuity flags AFTER the whole script, at most 3 brief points. DO NOT include long preambles or continuity audits before the scenes. End with the exact separate line END_OF_SCRIPT. Prioritize a full beginning-to-end story over commentary. All dialogue fictional.",
    storyboard_draft: "Produce a shot-by-shot webtoon storyboard: six vertical 9:16 panels. For each panel include framing, recurring-character look, action, lighting, caption/dialogue, and a continuity checklist. This is text direction, not generated images.",
    video_prompt: "Write a production-ready original 15-20 second vertical 9:16 animated-video shot list with timestamped cuts, precise camera moves, lighting, character/jersey continuity, ambient audio, and negative constraints. Do not claim video was rendered.",
    continuity_review: "Audit this episode against the provided world bible and story arc. Identify character, jersey, timeline, locations, plot repetition, and visual continuity risks. Return findings with severity and recommended corrections; never fabricate a passing score.",
  };
  const canonical = (entities??[]).map((x:Record<string,unknown>) =>
    "- "+clip(x.name,120)+" ("+clip(x.kind,40)+") "+
    [x.role,x.look_notes,x.personality_voice,x.on_field,x.off_field,x.prompt_snippet]
      .map(y=>clip(y,800)).filter(Boolean).join(" | ")
  ).join("\n");
  const input = [
    "TUNNEL WALK MEDIA — FICTIONAL ORIGINAL SPORTS STORYTELLING",
    "Task: "+type,
    instructions[type],
    "Rules: never reproduce league footage, real likenesses, copyrighted logos or news copy. All characters and organizations are fictional; use original assets. No publication without explicit release approval.",
    "Original fictional series: "+JSON.stringify(series??{})+"",
    "Episode: "+clip(ep.title,180)+" #"+ep.episode_number+" | draft v"+ep.content_version,
    "Logline: "+clip(ep.logline,3000),
    "Story beats: "+clip(ep.beats,5000),
    "Existing script context: "+clip(ep.script,9000),
    "Existing visual notes: "+clip(type==="storyboard_draft"?ep.panel_prompts:ep.video_prompt,4000),
    "Known continuity notes: "+clip(ep.continuity_notes,1800),
    "Story arc: "+clip(arc.data?.title,180)+" / "+clip(arc.data?.summary,2000)+" / "+clip(arc.data?.direction,1500),
    "World bible reference (canonical; flag contradictions instead of silently reconciling):",
    canonical || "No linked world bible entries. Flag as missing data.",
    "Output plain text with clear section headings. Do not mutate canonical records.",
  ].join("\n\n").slice(0,28000);
  return { prompt:input, snapshot: {
    episode_id:ep.id,episode_version:ep.content_version,title:ep.title,
    source_entity_count:ids.length,kind:type,generated_at:new Date().toISOString(),
  }};
}

async function invokeOpenAI(prompt:string, maxTokens:number) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method:"POST",
    headers:{"Authorization":"Bearer "+OPENAI_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({
      model:OPENAI_TEXT_MODEL,
      instructions:"You are a rigorous fiction production assistant. Follow the provided task and continuity canon. Respond only with the requested creative work.",
      input:prompt,
      max_output_tokens:maxTokens,
      reasoning:{effort:"low"},
      store:false,
    }),
    signal:AbortSignal.timeout(25000),
  });
  const body = await response.json().catch(()=>({})) as Record<string,unknown>;
  if(!response.ok) {
    const failure = body.error && typeof body.error==="object"
      ? body.error as Record<string,unknown> : {};
    const code = String(failure.code ?? failure.type ?? "unclassified").slice(0,80);
    const category = response.status===429
      ? (/quota|credit|balance|spend|billing|limit_exceeded/i.test(code)
          ? "OpenAI account billing, credit or spend limit"
          : "OpenAI request/token limit or quota")
      : "OpenAI provider request";
    const message = category+" (HTTP "+response.status+", code: "+code+"). "+
      (response.status===429
        ? "Check API billing, prepaid balance and model/project rate limits. Do not repeatedly retry."
        : "Check model access and provider request settings.");
    throw Error(message);
  }
  const entries=Array.isArray(body.output)?body.output as Array<Record<string,unknown>>:[];
  const output=entries.flatMap(e=>Array.isArray(e.content)?e.content as Array<Record<string,unknown>>:[])
    .filter(e=>e.type==="output_text"&&typeof e.text==="string").map(e=>e.text as string).join("\n");
  if(!output) throw Error("AI provider returned no text output");
  return { text:output, usage:body.usage??null, model:body.model??OPENAI_TEXT_MODEL };
}


async function invokeClaude(prompt:string, maxTokens:number) {
 const ac = new AbortController();
 const timeout=setTimeout(()=>ac.abort(),105000);
 let response:Response;
 try {
  response=await fetch("https://api.anthropic.com/v1/messages",{
   method:"POST",
   headers:{"x-api-key":ANTHROPIC_API_KEY,"anthropic-version":"2026-10-21","content-type":"application/json"},
   body:JSON.stringify({
    model:ANTHROPIC_MODEL,
    max_tokens:maxTokens,
    output_config:{effort:"low"},
    system:"You are the head scriptwriter at Tunnel Walk Media. Respect established fictional character canon, maintain visual continuity, and produce concise cinematic scripts with scene direction. Never modify canonical records or imply approval.",
    messages:[{role:"user",content:prompt}]
   }),
   signal:ac.signal,
  });
 }catch(e){
  if(ac.signal.aborted)throw Error("Claude generation timed out. The provider may have processed the request: inspect its usage before retrying.");
  throw Error("Claude API connection failed: "+(e instanceof Error?e.name:"network_error"));
 }finally{clearTimeout(timeout);}
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok){
   const err=(body.error&&typeof body.error==="object"?body.error:{}) as Record<string,unknown>;
   const code=String(err.type??"unknown").slice(0,75);
   const msg=response.status===429?"Rate limit / quota reached; check Anthropic console.":
     response.status===402?"Anthropic billing or prepaid credits required.":
     response.status===401?"Anthropic credential rejected.":
     response.status===404?"Configured Claude model unavailable to this workspace.":
     response.status===400?"Provider rejected parameters or prompt; check model configuration.":
     "Claude request failed; inspect provider diagnostics.";
   const safeDetail=String(err.message??"").replace(/sk-ant-[a-z0-9_-]+/gi,"[redacted]").slice(0,260);
   throw Error("Anthropic HTTP "+response.status+" ("+code+"). "+(safeDetail||msg));
 }
 const blocks=Array.isArray(body.content)?body.content as Array<Record<string,unknown>>:[];
 const output=blocks.filter(b=>b.type==="text"&&typeof b.text==="string").map(b=>b.text as string).join("\n");
 if(!output)throw Error("Claude response contained no usable script text; check provider usage before retrying.");
 return {text:output,usage:body.usage??null,model:body.model??ANTHROPIC_MODEL,stop_reason:String(body.stop_reason??"unknown")};
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors(req)});
  try {
    const who=await member(req);
    if(!who) return reply(req,{error:"Not authenticated or not an administrator"},403);
    const cfg=await settings();
    const ready=Boolean(ANTHROPIC_API_KEY&&ANTHROPIC_MODEL&&cfg.text_provider==="anthropic");
    if(req.method==="GET"){
      const url=new URL(req.url);
      const episodeId=url.searchParams.get("episode_id");
      let query=admin.from("production_jobs")
        .select("id,episode_id,job_type,run_mode,state,provider,model_id,attempts,cost_usd,estimated_cost_usd,input_version,prompt_text,output_text,error_details,input_snapshot,usage_tokens,result,created_at,completed_at")
        .order("created_at",{ascending:false}).limit(60);
      if(episodeId) query=query.eq("episode_id",episodeId);
      const {data,error}=await query;
      if(error)throw Error("Unable to list production jobs");
      const {data:reviews, error:reviewsError}=await admin.from("script_reviews")
        .select("id,job_id,episode_id,decision,review_note,source_version,created_at")
        .order("created_at",{ascending:false}).limit(60);
      if(reviewsError)throw Error("Unable to load script review history");
      return reply(req,{jobs:data,reviews:reviews??[],production:{ai_enabled:cfg.ai_enabled===true,provider_ready:ready,text_provider:"anthropic",text_model:ANTHROPIC_MODEL||null,worker_enabled:cfg.worker_enabled===true, max_job_estimated_usd:cfg.max_job_estimated_usd, daily_estimated_usd:cfg.daily_estimated_usd,monthly_estimated_usd:cfg.monthly_estimated_usd,pilot_max_text_jobs:cfg.pilot_max_text_jobs,can_authorize_script_retry:who.role==="owner",can_review_scripts:["owner","editor"].includes(who.role)}});
    }
    if(req.method!=="POST") return reply(req,{error:"Method not allowed"},405);
    if(!["owner","editor","producer"].includes(who.role)) return reply(req,{error:"Production role required"},403);
    let input:Record<string,unknown>;
    try{input=await req.json();}catch{return reply(req,{error:"Invalid JSON"},400);}
    if(input.action==="saved_screenplay"||input.action==="approve_saved_screenplay"){
      if(!["owner","editor"].includes(who.role))
        return reply(req,{error:"Owner or editor role required for script editorial approval"},403);
      const id=String(input.episode_id??"");
      if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
        return reply(req,{error:"Choose an episode."},400);
      if(input.action==="saved_screenplay"){
        const {data:episode,error}=await admin.from("episodes")
          .select("id,title,stage,content_version,script").eq("id",id).maybeSingle();
        if(error)return reply(req,{error:"Unable to load the saved screenplay."},500);
        if(!episode)return reply(req,{error:"Episode unavailable."},404);
        if(episode.stage!=="producing")return reply(req,{error:"Authorize production in Episode Studio before approving a screenplay."},409);
        if(!episode.script?.trim())return reply(req,{error:"This episode has no saved screenplay to review."},409);
        const {data:reviews,error:reviewError}=await admin.from("script_reviews").select("id")
          .eq("episode_id",id).eq("decision","approved").eq("reviewed_script",episode.script).limit(1);
        if(reviewError)return reply(req,{error:"Unable to read screenplay approval status."},500);
        return reply(req,{screenplay:{id,title:episode.title,version:episode.content_version,script:episode.script,approved:!!reviews?.length}});
      }
      const version=Number(input.episode_version);
      if(!Number.isSafeInteger(version)||version<1||typeof input.script!=="string"||!input.script.trim())
        return reply(req,{error:"Open and review the saved screenplay first."},400);
      const {data,error}=await admin.rpc("approve_saved_screenplay",{
        p_episode_id:id,p_version:version,p_script:input.script,p_actor:who.id
      });
      if(error)return reply(req,{error:error.message},409);
      return reply(req,{review:data});
    }
    if(input.action==="review_script"){
      if(!["owner","editor"].includes(who.role))
        return reply(req,{error:"Owner or editor role required for script editorial approval"},403);
      const jobId=String(input.job_id??"");
      const version=Number(input.episode_version);
      const decision=String(input.decision??"");
      const note=typeof input.note==="string"?input.note.trim():"";
      if(!/^[a-f0-9-]{36}$/i.test(jobId)||!Number.isSafeInteger(version)||
        !["approved","revision_requested","rejected"].includes(decision)||note.length>2000)
        return reply(req,{error:"Invalid editorial review payload"},400);
      if(decision!=="approved"&&note.length<10)
        return reply(req,{error:"Please provide at least ten characters explaining the requested changes"},400);
      // All state changes and the original-script snapshot are committed atomically.
      // The DB enforces completeness, version locking, and one decision per generated job.
      const {data,error}=await admin.rpc("review_generated_script",{
        p_job_id:jobId,p_version:version,p_decision:decision,p_actor:who.id,p_note:note||null
      });
      if(error)return reply(req,{error:error.message},409);
      return reply(req,{review:data});
    }
    if(input.action==="authorize_script_retry"){
      if(who.role!=="owner")return reply(req,{error:"Owner role required to authorize additional estimated spending"},403);
      if(input.confirm_extra_estimated_usd!==0.5) return reply(req,{error:"Explicit $0.50 estimated spending authorization required"},400);
      if(!ready||cfg.ai_enabled!==true||cfg.pilot_mode!==true) return reply(req,{error:"Claude pilot is not active"},409);
      const episodeId=String(cfg.pilot_episode_id??"");
      const {data:ep}=await admin.from("episodes").select("id,stage").eq("id",episodeId).single();
      if(ep?.stage!=="producing")return reply(req,{error:"The Tryout production approval required"},409);
      const {data:history,error:hErr}=await admin.from("production_jobs")
        .select("id,state,result,provider,estimated_cost_usd").eq("episode_id",episodeId)
        .eq("job_type","script_draft").eq("run_mode","anthropic_text");
      if(hErr)throw Error("Cannot check previous attempts");
      const prior=history??[];
      const incomplete=prior.some(j=>j.state==="needs_review"&&j.result?.quality_status==="incomplete");
      const count=prior.filter(j=>["running","waiting_external","completed","needs_review","failed"].includes(j.state)).length;
      if(!incomplete||count!==2||Number(cfg.pilot_max_text_jobs)!==2||Number(cfg.daily_estimated_usd)!==1)
        return reply(req,{error:"Pilot status has changed; reload before authorization. No limit changed."},409);
      const {data:updated,error:uErr}=await admin.from("app_settings").update({
        value:{...cfg,pilot_max_text_jobs:3,daily_estimated_usd:1.5,max_output_tokens:3600}
      }).eq("key","production_engine").select("value").single();
      if(uErr||!updated)throw Error("Could not save authorization");
      await admin.from("workflow_events").insert({
        episode_id:episodeId,event_type:"script_retry_authorized",
        detail:{actor:who.id,estimated_extra_usd:0.5,pilot_max_text_jobs:3,
          daily_estimated_usd:1.5,monthly_estimated_usd:cfg.monthly_estimated_usd,
          source:"explicit_owner_button_click"}
      });
      return reply(req,{authorized:true,estimated_extra_usd:0.5,pilot_max_text_jobs:3,daily_estimated_usd:1.5});
    }
    if(input.action==="queue"){
      const episodeId=String(input.episode_id??"");
      const kind=input.kind as Kind;
      const mode=input.mode==="anthropic_text"?"anthropic_text":"prompt_preview";
      if(!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(episodeId)||!kinds.includes(kind)) return reply(req,{error:"Invalid episode or job type"},400);
      if(mode==="anthropic_text"&&(!ready||cfg.ai_enabled!==true)) return reply(req,{error:"Paid AI is disabled or provider credentials/model are missing"},409);
      if(mode==="anthropic_text"&&kind!=="script_draft")return reply(req,{error:"Paid mode is for scripts only"},409);
      const {data:episode,error:epError}=await admin.from("episodes")
        .select("id,content_version,stage").eq("id",episodeId).single();
      if(epError||!episode)return reply(req,{error:"Episode not found"},404);
      if(mode==="anthropic_text"&& episode.stage!=="producing")
        return reply(req,{error:"Approve story and production before paid generation"},409);
      const {count}=await admin.from("production_jobs").select("id",{head:true,count:"exact"})
        .eq("requested_by",who.id).gte("created_at",new Date(Date.now()-86400000).toISOString());
      if((count??0)>=25) return reply(req,{error:"Daily request count limit reached"},429);
      const packageData=await buildPrompt(episodeId,kind);
      const idempotency=crypto.randomUUID();
      const {data,error}=await admin.from("production_jobs")
        .insert({
          episode_id:episodeId,job_type:kind,run_mode:mode,state:"queued",
          requested_by:who.id,provider:mode==="anthropic_text"?"anthropic":null,
          model_id:mode==="anthropic_text"?ANTHROPIC_MODEL:null,
          input_version:episode.content_version,input_snapshot:packageData.snapshot,
          prompt_text:packageData.prompt,idempotency_key:idempotency,
          max_attempts:1,estimated_cost_usd:mode==="anthropic_text"?Number(cfg.max_job_estimated_usd??0.1):0,
          budget_usd:mode==="anthropic_text"?Number(cfg.max_job_estimated_usd??0.1):0
        }).select("id,state,run_mode,job_type").single();
      if(error)throw Error("Unable to queue job");
      await admin.from("workflow_events").insert({episode_id:episodeId,job_id:data.id,
        event_type:"production_queued",detail:{mode,kind,actor:who.id,episode_version:episode.content_version}});
      return reply(req,{job:data},201);
    }
    if(input.action==="execute"){
      const id=String(input.job_id??"");
      if(!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(id))return reply(req,{error:"Invalid job id"},400);
      const {data:job,error:jobError}=await admin.from("production_jobs").select("*").eq("id",id).single();
      if(jobError||!job)return reply(req,{error:"Job not found"},404);
      if(job.state!=="queued")return reply(req,{error:"Job is not queued"},409);
      if(job.run_mode==="anthropic_text"&&job.job_type!=="script_draft")return reply(req,{error:"Paid mode is for scripts only"},409);
      const {data:episode}=await admin.from("episodes").select("content_version").eq("id",job.episode_id).single();
      if(!episode||episode.content_version!==job.input_version)
        return reply(req,{error:"The episode has changed; create a fresh job"},409);
      let claimed=false;
      if(job.run_mode==="anthropic_text"){
        if(!ready||cfg.ai_enabled!==true)return reply(req,{error:"Paid AI disabled or unconfigured"},409);
        const {data,error}=await admin.rpc("claim_ai_production_job",{p_job_id:id});
        if(error)return reply(req,{error:error.message},409);
        claimed=data===true;
      }else{
        const {data,error}=await admin.from("production_jobs").update({
          state:"running",started_at:new Date().toISOString(),attempts:job.attempts+1,
          updated_at:new Date().toISOString(),
        }).eq("id",id).eq("state","queued").select("id").maybeSingle();
        if(error)throw Error("Job claim failed");
        claimed=Boolean(data);
      }
      if(!claimed)return reply(req,{error:"Job already claimed"},409);
      try{
        const refreshed=await buildPrompt(job.episode_id,job.job_type as Kind);
        // For preview: output is a ready-to-use creative brief, not AI-generated material.
        const generated=job.run_mode==="anthropic_text"
          ? await invokeClaude(refreshed.prompt,Math.min(3600,Math.max(400,Number(cfg.max_output_tokens??3200))))
          : {text:refreshed.prompt,usage:null,model:null,stop_reason:"preview"};
        const isPaid=job.run_mode==="anthropic_text";
        const finished=isPaid && job.job_type==="script_draft"
          ? generated.stop_reason==="end_turn" && /\bEND_OF_SCRIPT\b\s*$/m.test(generated.text.trim())
            && /\bHOOK\b/i.test(generated.text) && /\bSCENE\s*4\b/i.test(generated.text)
            && /cliffhanger|final|end beat/i.test(generated.text)
          : !isPaid || generated.stop_reason==="end_turn";
        const qaStatus=isPaid?(finished?"complete":"incomplete"):"preview";
        const qaReason=!finished
          ? generated.stop_reason==="max_tokens"?"Anthropic stopped at the output token limit."
            : "The complete-script marker, ending scenes, or natural completion signal is missing."
          : null;
        const {data,error}=await admin.from("production_jobs").update({
          state:isPaid?"needs_review":"completed",
          result:{quality_status:qaStatus,quality_reason:qaReason,stop_reason:generated.stop_reason,needs_editorial_review:true},
          prompt_text:refreshed.prompt,output_text:generated.text,usage_tokens:generated.usage,
          model_id:generated.model,completed_at:new Date().toISOString(),
          updated_at:new Date().toISOString(),
        }).eq("id",id).select("id,state,run_mode,output_text,usage_tokens").single();
        if(error)throw Error("Could not persist job output");
        await admin.from("workflow_events").insert({episode_id:job.episode_id,job_id:id,event_type:"production_completed",
          detail:{actor:who.id,mode:job.run_mode,review_required:isPaid,quality_status:qaStatus}});
        return reply(req,{job:{...data,result:{quality_status:qaStatus,quality_reason:qaReason,stop_reason:generated.stop_reason}}});
      }catch(error){
        const message=error instanceof Error?error.message:"Unknown provider failure";
        await admin.from("production_jobs").update({state:"failed",error_details:message.slice(0,300),
          completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id);
        return reply(req,{error:message},502);
      }
    }
    return reply(req,{error:"Unknown action"},400);
  }catch(error){
    return reply(req,{error:error instanceof Error?error.message:"Internal production error"},500);
  }
});
