import {useState,useEffect,useRef} from "react";
import {supabase} from "./lib/supabase";
const origin="https://tunnel-walk-media.netlify.app";
const providers=[
 {id:"youtube",name:"YouTube",link:"https://console.cloud.google.com/apis/credentials",notes:"Enable YouTube Data API v3. Configure consent and create a Web application OAuth client.",scope:"https://www.googleapis.com/auth/youtube.upload"},
 {id:"instagram",name:"Instagram",link:"https://developers.facebook.com/apps/",notes:"Use Instagram Login with a professional Instagram account. Register this redirect under Instagram business login.",scope:"instagram_business_basic, instagram_business_content_publish"},
 {id:"threads",name:"Threads",link:"https://developers.facebook.com/apps/",notes:"Set up the Threads API use case. Use the Threads app ID and secret for this connection.",scope:"threads_basic, threads_content_publish"}
];
async function call(body:object){
 if(!supabase)throw Error("Sign in to set up channels.");
 const {data,error}=await supabase.functions.invoke("social-connect",{body});
 if(error||data?.error)throw Error("Could not verify access. Check the developer app, permissions and owner sign-in.");
 return data;
}
type Status={id:string;ready:boolean;saved:boolean};
export default function Channels(){
 const [status,setStatus]=useState<Status[]>([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const init=useRef(false);
 async function refresh(){
  try{setStatus((await call({action:"status"})).accounts)}catch(e){setMessage(String(e))}
 }
 useEffect(()=>{
  if(init.current)return;init.current=true;
  async function load(){
   if(location.pathname.startsWith("/admin/connect/")){
    const id=location.pathname.split("/").pop(),q=new URLSearchParams(location.search);
    history.replaceState({},"","/admin");
    try{
     const key="twm-oauth-"+id,pending=JSON.parse(sessionStorage.getItem(key)||"null");
     sessionStorage.removeItem(key);
     if(!pending||pending.state!==q.get("state")||Date.now()-pending.time>600000||!q.get("code")||pending.owner!==(await supabase?.auth.getUser())?.data.user?.id)throw Error("Authorization canceled or expired. Start again.");
     await call({action:"exchange",id,code:q.get("code")});setMessage("Authorization saved. No content was posted.");
    }catch(e){setMessage(String(e))}
   }
   await refresh();
  }
  void load();
 },[]);
 async function connect(id:string){
  setBusy(true);
  try{
   const state=crypto.randomUUID(),owner=(await supabase?.auth.getUser())?.data.user?.id;
   if(!owner)throw Error("Sign in again.");
   const {url}=await call({action:"start",id,state});
   sessionStorage.setItem("twm-oauth-"+id,JSON.stringify({state,time:Date.now(),owner}));
   location.assign(url);
  }catch(e){setMessage(String(e));setBusy(false)}
 }
 return <div className="content-container pipeline-workspace">
  <div className="page-top"><div><p className="eyebrow">DISTRIBUTION / OWNER</p><h1>Channel connections</h1>
  <p className="subtitle">Website first. Set up optional accounts here. Publishing Center still uses manual social posts.</p></div>
  <button className="secondary" onClick={()=>void refresh()}>Check setup</button></div>
  <div className="production-panel"><h2>Before you connect</h2>
   <p>Register each callback exactly as shown. Add the two named values in <a href="https://supabase.com/dashboard/project/nqvjfxsfijvrnjoqjawn/functions/secrets" target="_blank" rel="noreferrer">Supabase Edge Function Secrets</a>, then check setup. Never paste secrets into a caption or public profile.</p>
   <p role="status">{message}</p></div>
  {providers.map(p=>{
   const s=status.find(x=>x.id===p.id),redirect=origin+"/admin/connect/"+p.id;
   return <section className="production-panel" style={{marginTop:16,overflowWrap:"anywhere"}} key={p.id}>
    <p className="eyebrow">{!s?"Checking setup":s.saved?"Authorization saved · check expiry with provider":s.ready?"Ready to authorize":"Developer app required"}</p>
    <h2>{p.name}</h2><p>{p.notes}</p>
    <p className="field-label">REDIRECT URI</p><code>{redirect}</code>
    <p className="field-label">SECRET NAMES</p><code>{p.id.toUpperCase()}_CLIENT_ID · {p.id.toUpperCase()}_CLIENT_SECRET</code>
    <p className="field-label">PERMISSIONS</p><code>{p.scope}</code>
    <div className="pipeline-buttons"><a className="secondary pipeline-link" href={p.link} target="_blank" rel="noreferrer">Developer console</a>
    <button className="secondary" onClick={()=>navigator.clipboard.writeText(redirect).then(()=>setMessage("Callback copied."),()=>setMessage("Select the callback above to copy."))}>Copy callback</button>
    <button className="primary" disabled={!s?.ready||busy||location.origin!==origin} onClick={()=>void connect(p.id)}>{s?.saved?"Reconnect":"Connect"} {p.name}</button></div>
   </section>
  })}
 </div>
}
