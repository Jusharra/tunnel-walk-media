import {workflow} from "./WorkflowClient";
import type {Artifact} from "./WorkflowClient";

export type NumberedScene={id:string;shot_number:number;scene_title:string};
const episodeSeconds=50;
const sceneCount=6;

export function isStandInClip(a:Artifact){
 return a.role==="scene_video"&&a.source==="manual"&&
  [
   "Astra scene direction and local browser rendering. Silent 3D scene based on the approved screenplay.",
   "Marcus Reed’s approved portrait and jersey animated in the 3D scene using saved Astra direction.",
  ].includes(a.license_note);
}

export function approvedSceneClips(scenes:NumberedScene[],artifacts:Artifact[],version:number){
 return scenes.map(scene=>artifacts.find(a=>a.shot_id===scene.id&&a.episode_version===version&&
  a.role==="scene_video"&&a.status==="approved"&&a.asset_id!==null&&!isStandInClip(a))??null);
}

export function sceneTimings(scenes:NumberedScene[]){
 const parts=scenes.map(scene=>{
  const match=/(\d+):([0-5]\d)\s*[-–—]\s*(\d+):([0-5]\d)/.exec(scene.scene_title);
  return match?[Number(match[1])*60+Number(match[2]),Number(match[3])*60+Number(match[4])]:null;
 });
 const valid=parts.length===sceneCount&&parts.every((range,i)=>range&&range[1]>range[0]&&
   range[0]===(i===0?0:parts[i-1]?.[1]))&&parts[sceneCount-1]?.[1]===episodeSeconds;
 return scenes.map((_,i)=>valid?
  {start:parts[i]![0],end:parts[i]![1]}:
  {start:i*episodeSeconds/sceneCount,end:(i+1)*episodeSeconds/sceneCount});
}

async function openClip(video:HTMLVideoElement,url:string,number:number){
 video.crossOrigin="anonymous";video.muted=true;video.playsInline=true;video.preload="auto";
 return new Promise<void>((resolve,reject)=>{
  const timer=window.setTimeout(()=>finish(Error("Scene "+number+" did not load in time.")),16000);
  function finish(error?:Error){
   clearTimeout(timer);video.onloadeddata=null;video.onerror=null;
   if(error)reject(error);else resolve();
  }
  video.onloadeddata=()=>{
   if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth)
    finish(Error("Scene "+number+" needs a video file with a valid duration."));
   else finish();
  };
  video.onerror=()=>finish(Error("Could not play the approved clip for scene "+number+". Check its format in Assets."));
  video.src=url;
 });
}

export async function loadSceneClips(episodeId:string,version:number,scenes:NumberedScene[]){
 const fresh=await workflow("GET",episodeId);
 if(fresh.episode?.version!==version)throw Error("The episode changed. Refresh before assembling.");
 const clips=approvedSceneClips(scenes,fresh.artifacts??[],version);
 if(scenes.length!==sceneCount||scenes.some((scene,i)=>scene.shot_number!==i+1)||clips.some(a=>!a?.signed_url))
  throw Error("Approve one current video clip for each of the six scenes before assembling.");
 const timings=sceneTimings(scenes);
 const videos=clips.map(()=>document.createElement("video"));
 function cleanup(){
  videos.forEach(video=>{video.pause();video.removeAttribute("src");video.load()});
 }
 try{
  await Promise.all(videos.map((video,i)=>openClip(video,clips[i]!.signed_url!,scenes[i].shot_number)));
 }catch(e){cleanup();throw e}
 let active=-1,playError:Error|null=null;
 function draw(canvas:HTMLCanvasElement,seconds:number,dialogue?:string){
  if(playError)throw playError;
  const index=timings.findIndex(t=>seconds<t.end);
  const i=index<0?videos.length-1:index;
  const video=videos[i];
  if(active!==i){
   if(active>=0)videos[active].pause();
   active=i;
   video.playbackRate=video.duration/(timings[i].end-timings[i].start);
   void video.play().catch(()=>{if(active===i)playError=Error("Could not start scene "+(i+1)+". Keep the tab visible and retry.")});
  }
  const ctx=canvas.getContext("2d");
  if(!ctx)throw Error("Canvas unavailable.");
  const {width,height}=canvas;
  const scale=Math.min(width/video.videoWidth,height/video.videoHeight);
  const w=video.videoWidth*scale,h=video.videoHeight*scale;
  ctx.fillStyle="#080e13";ctx.fillRect(0,0,width,height);
  ctx.drawImage(video,(width-w)/2,(height-h)/2,w,h);
  if(dialogue){
   ctx.font="600 "+Math.round(width*.037)+"px system-ui";
   ctx.textAlign="center";ctx.textBaseline="middle";
   const words=dialogue.trim().split(/\s+/),lines:string[]=[];
   let line="";
   for(const word of words){
    const test=line?line+" "+word:word;
    if(line&&ctx.measureText(test).width>width*.88){lines.push(line);line=word}
    else line=test;
   }
   if(line)lines.push(line);
   const lineHeight=width*.047;
   ctx.lineWidth=width*.006;ctx.strokeStyle="#06101a";ctx.fillStyle="#fff";
   lines.forEach((text,j)=>{
    const y=height*.90-(lines.length-1-j)*lineHeight;
    ctx.strokeText(text,width/2,y,width*.9);ctx.fillText(text,width/2,y,width*.9);
   });
  }
 }
 return {draw,cleanup};
}
