import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const origin="https://tunnel-walk-media.netlify.app";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Cache-Control":"no-store"};
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const providers=[
 {id:"youtube",auth:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",scope:"https://www.googleapis.com/auth/youtube.upload"},
 {id:"instagram",auth:"https://www.instagram.com/oauth/authorize",token:"https://api.instagram.com/oauth/access_token",scope:"instagram_business_basic,instagram_business_content_publish"},
 {id:"threads",auth:"https://threads.com/oauth/authorize",token:"https://graph.threads.net/oauth/access_token",scope:"threads_basic,threads_content_publish"}
].map(p=>({...p,key:Deno.env.get(p.id.toUpperCase()+"_CLIENT_ID"),secret:Deno.env.get(p.id.toUpperCase()+"_CLIENT_SECRET"),redirect:origin+"/admin/connect/"+p.id}));
Deno.serve(async req=>{
 const reply=(value:unknown,status=200)=>Response.json(value,{headers,status});
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 try{
  const {data:{user}}=await db.auth.getUser((req.headers.get("authorization")||"").replace(/^Bearer /i,""));
  if(!user)return reply({error:"Authentication required"},401);
  const {data:member}=await db.from("admin_members").select("role").eq("user_id",user.id).single();
  if(member?.role!=="owner")return reply({error:"Owner only"},403);
  const input=await req.json();
  if(input.action==="status"){
   const accounts=await Promise.all(providers.map(async p=>{
    const {data,error}=await db.rpc("channel_authorization",{channel:p.id});
    if(error)throw Error();
    return {id:p.id,ready:!!(p.key&&p.secret),saved:data,scope:p.scope};
   }));
   return reply({accounts});
  }
  const p=providers.find(p=>p.id===input.id);
  if(!p?.key||!p.secret)return reply({error:"Developer app credentials required"},409);
  const params=new URLSearchParams({client_id:p.key,redirect_uri:p.redirect});
  if(input.action==="start"&&/^[a-f0-9-]{36}$/.test(input.state)){
   params.set("scope",p.scope);params.set("response_type","code");params.set("state",input.state);
   if(p.id==="youtube"){params.set("access_type","offline");params.set("prompt","consent")}
   return reply({url:p.auth+"?"+params});
  }
  if(input.action!=="exchange"||typeof input.code!=="string"||!input.code)return reply({error:"Missing code"},400);
  params.set("code",input.code);params.set("client_secret",p.secret);params.set("grant_type","authorization_code");
  const body=p.id==="instagram"?new FormData():params;
  if(body instanceof FormData)params.forEach((v,k)=>body.append(k,v));
  const response=await fetch(p.token,{method:"POST",body,redirect:"error"});
  const tokens=await response.json();
  if(!response.ok||!tokens.access_token)return reply({error:"Provider rejected authorization"},409);
  const {error}=await db.rpc("channel_authorization",{channel:p.id,credentials:{...tokens,received_at:new Date().toISOString(),owner:user.id}});
  if(error)throw Error();
  return reply({saved:true});
 }catch{return reply({error:"Connection unavailable. Check the developer app and retry."},502)}
});
