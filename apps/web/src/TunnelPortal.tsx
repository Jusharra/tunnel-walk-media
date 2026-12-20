import {useEffect,useRef,useState} from "react";

/** Original interactive, perspective-projected tunnel environment.
 * No external 3D assets, paid APIs, or gameplay tracking. */
export default function TunnelPortal(){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const sectionRef=useRef<HTMLDivElement>(null);
 const [enabled,setEnabled]=useState(true);
 useEffect(()=>{
  const canvas=canvasRef.current,section=sectionRef.current;
  if(!canvas||!section||!enabled)return;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)return;
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pointer={x:0,y:0},camera={x:0,y:0};
  let active=true,frame=0,last=0,w=0,h=0,dpr=1,scrolled=0;
  const resize=()=>{const rect=canvas.getBoundingClientRect();w=rect.width;h=rect.height;
   dpr=Math.min(window.devicePixelRatio||1,1.65);canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(h*dpr);
   ctx.setTransform(dpr,0,0,dpr,0,0)};
  const onPointer=(ev:PointerEvent)=>{const rect=section.getBoundingClientRect();
   pointer.x=((ev.clientX-rect.left)/rect.width-.5)*2;
   pointer.y=((ev.clientY-rect.top)/rect.height-.5)*2};
  const onScroll=()=>{const rect=section.getBoundingClientRect();scrolled=Math.max(0,Math.min(1,-rect.top/Math.max(1,rect.height)))};
  const intersection=new IntersectionObserver(entries=>{active=entries[0]?.isIntersecting??true},{threshold:0});
  intersection.observe(section);
  const ro=new ResizeObserver(resize);ro.observe(canvas);
  section.addEventListener("pointermove",onPointer);window.addEventListener("scroll",onScroll,{passive:true});
  resize();onScroll();
  const project=(x:number,y:number,z:number,depth:number)=>{
   const scale=1/(z+1.75);
   const focal=Math.min(w*1.3,h*1.5);
   return {x:w*.58+(x-camera.x*.29)*focal*scale,y:h*.54+(y-camera.y*.18)*focal*scale,scale:scale*focal};
  };
  const path=(points:Array<{x:number;y:number}>,color:string,width:number)=>{
   ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
   for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  };
  const render=(time:number)=>{
   frame=requestAnimationFrame(render);
   if(!active||w<1||h<1||(!reduced&&time-last<30))return;last=time;
   camera.x+=(pointer.x-camera.x)*.055;camera.y+=(pointer.y-camera.y)*.055;
   const motion=reduced?0:time*.00014+scrolled*.9;
   const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,"#05090c");bg.addColorStop(.56,"#122022");bg.addColorStop(1,"#040709");
   ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
   // A distant stadium, framed by the tunnel exit.
   const vp=project(0,-.08,9,0),halo=ctx.createRadialGradient(vp.x,vp.y,0,vp.x,vp.y,Math.min(w,h)*.74);
   halo.addColorStop(0,"rgba(255,154,89,.47)");halo.addColorStop(.25,"rgba(232,139,62,.15)");halo.addColorStop(1,"rgba(3,8,10,0)");
   ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
   const pitch=project(0,1.4,9,0);
   ctx.fillStyle="#142b23";ctx.beginPath();ctx.ellipse(pitch.x,pitch.y,Math.max(85,w*.32),Math.max(15,h*.11),0,0,Math.PI*2);ctx.fill();
   for(let x=-4;x<=4;x+=.6){const p=project(x,-1,9,0);ctx.fillStyle="rgba(255,227,176,.8)";ctx.fillRect(p.x,p.y,2,2)}
   // Lines approach the camera through 3D tunnel segments; closer arches are larger.
   for(let i=20;i>=0;i--){
    const z=1.25+i*.51-((motion*2.2)%0.51);
    const near=Math.max(.35,z),left=project(-2.65,1.9,near,0),right=project(2.65,1.9,near,0);
    const lt=project(-2.65,-2,near,0),rt=project(2.65,-2,near,0);
    const ceiling=project(0,-2.5,near,0);
    const alpha=Math.max(.055,Math.min(.79,.85-i*.033));
    ctx.save();ctx.shadowColor="#ff7a3d";ctx.shadowBlur=i<6?13:3;
    path([left,lt,ceiling,rt,right],`rgba(255,135,71,${alpha*.63})`,Math.max(1,4-i*.13));
    ctx.restore();
    const floorL=project(-2.65,1.9,z+.38,0),floorR=project(2.65,1.9,z+.38,0);
    path([floorL,floorR],`rgba(245,205,155,${alpha*.13})`,1);
    if(i%2===0){const s=project(-2.44,-1.05,near,0),e=project(-2.44,-1.50,near,0);
     path([s,e],`rgba(255,191,118,${alpha})`,Math.max(2,6-i*.23));
     const s2=project(2.44,-1.05,near,0),e2=project(2.44,-1.50,near,0);
     path([s2,e2],`rgba(255,191,118,${alpha})`,Math.max(2,6-i*.23))}
   }
   const van=project(0,0,9,0);
   // Original football-player silhouette outside the tunnel.
   const px=van.x,py=van.y+Math.max(5,h*.018),unit=Math.min(w,h)*.014;
   ctx.fillStyle="#050708";ctx.beginPath();ctx.ellipse(px,py-unit*4.3,unit*1.2,unit*1.4,0,0,Math.PI*2);ctx.fill();
   ctx.beginPath();ctx.moveTo(px-unit*1.7,py-unit*2.8);ctx.lineTo(px+unit*1.7,py-unit*2.8);
   ctx.lineTo(px+unit*.95,py+unit*.2);ctx.lineTo(px-unit*.95,py+unit*.2);ctx.fill();
   path([{x:px-unit*.75,y:py},{x:px-unit*1.25,y:py+unit*3.3}],"#050708",unit*.95);
   path([{x:px+unit*.75,y:py},{x:px+unit*1.35,y:py+unit*3.3}],"#050708",unit*.95);
   const vign=ctx.createRadialGradient(w*.53,h*.5,h*.05,w*.53,h*.5,Math.max(w,h)*.84);
   vign.addColorStop(0,"rgba(0,0,0,0)");vign.addColorStop(1,"rgba(0,0,0,.86)");
   ctx.fillStyle=vign;ctx.fillRect(0,0,w,h);
   // Cinematic film grain is deterministic, subtle and free.
   if(!reduced)for(let i=0;i<14;i++){const x=(i*197.7+time*.019)%w,y=(i*131.3+time*.013)%h;
    ctx.fillStyle="rgba(246,217,164,.10)";ctx.fillRect(x,y,1.5,1.5)}
  };
  frame=requestAnimationFrame(render);
  return()=>{cancelAnimationFrame(frame);ro.disconnect();intersection.disconnect();
   section.removeEventListener("pointermove",onPointer);window.removeEventListener("scroll",onScroll)};
 },[enabled]);
 return <div className="tw-tunnel-stage" ref={sectionRef} aria-label="Interactive perspective tunnel leading to a fictional football stadium">
  {enabled&&<canvas ref={canvasRef} className="tw-tunnel-canvas" aria-hidden="true"/>}
  <div className="tw-tunnel-overlay" aria-hidden="true"/>
  <button className="tw-motion-toggle" type="button" onClick={()=>setEnabled(v=>!v)} aria-pressed={enabled}>
   {enabled?"PAUSE 3D":"ENABLE 3D"}
  </button>
 </div>;
}
