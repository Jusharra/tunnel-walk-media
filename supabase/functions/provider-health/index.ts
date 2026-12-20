import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const url = Deno.env.get("SUPABASE_URL") ?? "";
const roleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const openaiKey = Deno.env.get("OPENAI_API_KEY") ?? "";
const anthropicKey=Deno.env.get("ANTHROPIC_API_KEY")??"";
const supabase = createClient(url, roleKey, {auth:{persistSession:false,autoRefreshToken:false}});
const headers=(req:Request)=> {
 const origin = req.headers.get("origin") || "";
 const ok = origin === "https://tunnel-walk-media.netlify.app" || /^https:\/\/[a-z0-9-]+--tunnel-walk-media\.netlify\.app$/.test(origin);
 return {"Content-Type":"application/json","Cache-Control":"no-store",
   "Access-Control-Allow-Origin":ok?origin:"https://tunnel-walk-media.netlify.app",
   "Access-Control-Allow-Headers":"authorization,apikey,x-client-info,content-type",
   "Access-Control-Allow-Methods":"GET,OPTIONS","Vary":"Origin"};
};
function respond(req:Request,data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:headers(req)});}
function configuredModel(name:string){const val=(Deno.env.get(name)||"").trim();return val.length>0?val:null;}
async function authorized(req:Request){
 const token=req.headers.get("authorization")?.replace(/^Bearer\s+/i,"").trim();
 if(!token)return false;
 const {data,error}=await supabase.auth.getUser(token);
 if(error||!data.user)return false;
 const {data:member, error:lookupError}=await supabase.from("admin_members").select("role").eq("user_id",data.user.id).maybeSingle();
 return !lookupError && Boolean(member && ["owner","editor","producer","viewer"].includes(member.role));
}
async function checkModel(name:string,model:string|null){
 if(!model)return {configured:false,available:false,status:"missing_model_id"};
 if(!openaiKey)return {configured:true,available:false,status:"missing_api_key",model};
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),10000);
 try{
  const res=await fetch("https://api.openai.com/v1/models/"+encodeURIComponent(model), {
   headers:{"Authorization":"Bearer "+openaiKey},signal:controller.signal,
  });
  if(res.ok)return {configured:true,available:true,status:"available",model};
  const status=res.status===401?"invalid_credentials":res.status===403?"permission_denied":res.status===404?"not_available_to_project":"provider_http_"+res.status;
  return {configured:true,available:false,status,model};
 }catch{return {configured:true,available:false,status:"provider_unreachable",model};}
 finally{clearTimeout(timeout);}
}

async function checkAnthropic(model:string|null){
 if(!model)return {configured:false,available:false,status:"missing_model_id"};
 if(!anthropicKey)return {configured:true,available:false,status:"missing_api_key",model};
 try{
  const response=await fetch("https://api.anthropic.com/v1/models/"+encodeURIComponent(model),{
   headers:{"x-api-key":anthropicKey,"anthropic-version":"2026-10-21"},
   signal:AbortSignal.timeout(12000)
  });
  if(response.ok){
   let validation:{status:string;input_tokens?:number;detail?:string}={status:"not_run"};
   try{
    const probe=await fetch("https://api.anthropic.com/v1/messages/count_tokens",{
      method:"POST",
      headers:{"x-api-key":anthropicKey,"anthropic-version":"2026-10-21","content-type":"application/json"},
      body:JSON.stringify({model,system:"You are the head scriptwriter at Tunnel Walk Media.",messages:[{role:"user",content:"Draft an original 45-second football episode script."}],output_config:{effort:"low"}}),
      signal:AbortSignal.timeout(12000)
    });
    const body=await probe.json().catch(()=>({})) as Record<string,unknown>;
    if(probe.ok)validation={status:"valid",input_tokens:Number(body.input_tokens??0)};
    else{
      const err=(body.error&&typeof body.error==="object"?body.error:{}) as Record<string,unknown>;
      validation={status:"provider_http_"+probe.status,detail:String(err.message??err.type??"Provider rejected request").replace(/sk-ant-[a-z0-9_-]+/gi,"[redacted]").slice(0,230)};
    }
   }catch{validation={status:"validation_unreachable"};}
   return {configured:true,available:true,status:"available",model,request_validation:validation};
  }
  const status=response.status===401?"invalid_credentials":response.status===403?"permission_denied":
    response.status===404?"model_not_available":response.status===429?"provider_rate_limit":
    "provider_http_"+response.status;
  return {configured:true,available:false,status,model};
 }catch{return {configured:true,available:false,status:"provider_unreachable",model};}
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:headers(req)});
 if(req.method!=="GET")return respond(req,{error:"Method not allowed"},405);
 if(!await authorized(req))return respond(req,{error:"Administrator authentication required"},403);
 const textModel=configuredModel("OPENAI_TEXT_MODEL");
 const imageModel=configuredModel("OPENAI_IMAGE_MODEL");
 const speechModel=configuredModel("OPENAI_SPEECH_MODEL");
 const claudeModel=configuredModel("ANTHROPIC_MODEL");
 const xaiVideoModel=configuredModel("XAI_VIDEO_MODEL");
 const [text,image,anthropic]=await Promise.all([
  checkModel("text",textModel),checkModel("image",imageModel),checkAnthropic(claudeModel),
 ]);
 const {data:settings}=await supabase.from("app_settings").select("value").eq("key","production_engine").maybeSingle();
 const s=(settings?.value||{}) as Record<string,unknown>;
 return respond(req,{
   providers:{text,image,anthropic,video:{configured:Boolean(xaiVideoModel),status:"integration_pending",model:xaiVideoModel},speech:{configured:Boolean(speechModel),status:"speech_adapter_not_validated",model:speechModel}},
   policy:{ai_enabled:s.ai_enabled===true,image_enabled:s.image_enabled===true,
     voice_enabled:s.voice_enabled===true,monthly_estimated_usd:s.monthly_estimated_usd},
   tested_generation:false,
   note:"Checks model visibility and secret configuration only. No generation charges. Video integration is pending.",
 });
});
