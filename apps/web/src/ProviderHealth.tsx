import {useState} from "react";
import {supabase} from "./lib/supabase";
type ModelResult={configured:boolean;available?:boolean;model?:string|null;status:string;request_validation?:{status:string;detail?:string;input_tokens?:number}};
type Diagnostic={providers:{text:ModelResult;image:ModelResult;anthropic:ModelResult;video?:ModelResult;speech:ModelResult};policy:{ai_enabled:boolean;image_enabled:boolean;voice_enabled:boolean;monthly_estimated_usd:number};tested_generation:boolean;note:string;error?:string};
export default function ProviderHealth(){
 const [result,setResult]=useState<Diagnostic|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 async function verify(){
   if(!supabase)return;
   setBusy(true);setError("");
   try{
     const {data,error}=await supabase.functions.invoke("provider-health",{method:"GET"});
     if(error)throw Error(error.message);
     if(data?.error)throw Error(data.error);
     setResult(data as Diagnostic);
   }catch(e){setError(e instanceof Error?e.message:"Provider check failed");}
   finally{setBusy(false);}
 }
 const rows=result?[
   ["Story writing — Claude Opus",result.providers.anthropic],
   ["Website engineering — OpenAI",result.providers.text],
   ["Visual generation",result.providers.image],
   ["Speech (not activated)",result.providers.speech],
   ["Video (integration pending)",result.providers.video??{configured:false,status:"integration_pending"}]
 ] as const:[];
 return <section className="production-panel provider-health">
   <div className="provider-health-top"><div><p className="eyebrow">MODEL PROVIDERS / CREDENTIAL HEALTH</p><h2>Provider configuration</h2>
     <p className="muted">Check your Supabase secrets, model visibility, and Claude request syntax without a billable generation call.</p>
   </div><button className="secondary" onClick={()=>void verify()} disabled={busy}>{busy?"Checking…":"Verify provider access"}</button></div>
   {error&&<div role="alert" className="error-box">{error}</div>}
   {result&&<><div className="provider-health-rows">{rows.map(([name,value])=><div key={name}><span>{name}</span><strong>{value.model??"Not set"}</strong><small className={value.available?"model-ok":"model-not-ready"}>{value.status.replaceAll("_"," ")}</small></div>)}</div>
    {result.providers.anthropic.request_validation&&<div className="production-message" role="status">
     <strong>Claude request preflight:</strong> {result.providers.anthropic.request_validation.status==="valid"
       ?"Accepted by the free token-counting API — "+result.providers.anthropic.request_validation.input_tokens+" input tokens. This does not guarantee a generation call."
       :result.providers.anthropic.request_validation.detail
         ?result.providers.anthropic.request_validation.status+": "+result.providers.anthropic.request_validation.detail
         :result.providers.anthropic.request_validation.status}
    </div>}
    <p className="muted">Paid generation: <strong>{result.policy.ai_enabled?"enabled":"disabled"}</strong>. Image generation: <strong>{result.policy.image_enabled?"enabled":"disabled"}</strong>. A successful model check does not confirm that a generation request will succeed.</p>
    <p className="muted">No billable text, image or audio generation is triggered by this check.</p></>}
 </section>;
}
