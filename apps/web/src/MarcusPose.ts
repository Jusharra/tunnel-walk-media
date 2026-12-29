import * as T from "three";

const layouts={
 marcus:{x:1119,y:19,w:224,h:456},
 tre:{x:14,y:8,w:263,h:480},
 della:{x:596,y:42,w:161,h:180},
 dellaPhone:{x:762,y:225,w:157,h:184},
};
export type CharacterPose=keyof typeof layouts;
const margin=42;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
export function smooth(t:number,start:number,end:number){
 const n=clamp((t-start)/(end-start));
 return n*n*(3-2*n);
}

function canvas2d(width:number,height:number){
 const canvas=document.createElement("canvas");
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d");
 if(!ctx)throw Error("Browser canvas is unavailable.");
 return {canvas,ctx};
}

function isolatedPose(sheet:HTMLImageElement,kind:CharacterPose){
 const {w,h,x,y}=layouts[kind];
 const {canvas,ctx}=canvas2d(w,h);
 ctx.drawImage(sheet,x,y,w,h,0,0,w,h);
 const img=ctx.getImageData(0,0,w,h);
 const pixels=img.data, seen=new Uint8Array(w*h), queue=new Uint32Array(seen.length);
 let start=0,end=0;
 function add(x:number,y:number){
  if(x<0||x>=w||y<0||y>=h)return;
  const i=y*w+x,k=i*4;
  const [r,g,b]=[pixels[k],pixels[k+1],pixels[k+2]];
  const paper=kind==="tre"?g>110&&r<200&&Math.max(r,g,b)-Math.min(r,g,b)<30:
   g>=134&&b>=127&&r-b<=37;
  if(seen[i]||!paper)return;
  seen[i]=1;queue[end++]=i;
 }
 for(let x=0;x<w;x++)add(x,0);
 for(let y=0;y<h;y++){add(0,y);add(w-1,y)}
 if(kind==="marcus")add(17,389);
 while(start<end){
  const i=queue[start++],x=i%w,y=Math.floor(i/w);
  pixels[i*4+3]=0;
  add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
 }
 // Desaturate paper spill against the closest opaque ink pixel. The jersey
 // highlights inside the outline retain their original color and alpha.
 const original=new Uint8ClampedArray(pixels);
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=(y*w+x)*4;
  if(original[i+3]===0||original[i+1]<97||original[i]-original[i+2]>49)continue;
  const neighbors=[i-4,i+4,i-4*w,i+4*w];
  if(!neighbors.some(n=>original[n+3]===0))continue;
  const ink=neighbors.filter(n=>original[n+3]===255).sort((a,b)=>original[a+1]-original[b+1])[0];
  if(ink===undefined){pixels[i+3]=0;continue}
  const alpha=clamp((208-original[i+1])/126);
  pixels[i]=original[ink];pixels[i+1]=original[ink+1];pixels[i+2]=original[ink+2];
  pixels[i+3]=Math.round(alpha*255);
 }
 ctx.putImageData(img,0,0);
 return canvas;
}

type Lid={x:number;y:number;width:number;height:number;baseY:number;endY:number};
const lids:Lid[]=[
 {x:111,y:28,width:20,height:9,baseY:34,endY:31},
 {x:136,y:29,width:12,height:8,baseY:34,endY:31},
];

function closedPose(open:HTMLCanvasElement){
 const {width:w,height:h}=open;
 const {canvas,ctx}=canvas2d(w,h);
 ctx.drawImage(open,0,0);
 const img=ctx.getImageData(0,0,w,h);
 const {data}=img,source=new Uint8ClampedArray(data);
 const addr=(x:number,y:number)=>(y*w+x)*4;
 for(const lid of lids){
  for(let row=0;row<lid.height;row++)for(let col=0;col<lid.width;col++){
   const u=col/(lid.width-1),v=row/(lid.height-1);
   const oval=(u-.5)**2/.265+(v-.5)**2/.29;
   const weight=clamp((1-oval)*3.8);
   const x=lid.x+col,y=lid.y+row;
   const from=addr(x,y);
   if(source[from+3]<200)continue;
   // Pull the eyelid color from Marcus's own cheek directly below the eye.
   const cheek=addr(x,lid.y+lid.height+2);
   const lashY=lid.baseY+(lid.endY-lid.baseY)*u+Math.sin(u*Math.PI)*1.3;
   const lash=clamp(1-Math.abs(y-lashY)/1.05)*Math.sin(u*Math.PI);
   for(let ch=0;ch<3;ch++){
    const replacement=source[cheek+ch]*(.94-lash*.55);
    data[from+ch]=source[from+ch]*(1-weight)+replacement*weight;
   }
  }
 }
 ctx.putImageData(img,0,0);
 return canvas;
}

type Gesture={gather:number;look:number;release:number;blink:number};
export function makeMarcusPose(sheet:HTMLImageElement,kind:CharacterPose="marcus"){
 const ART=layouts[kind];
 const art=isolatedPose(sheet,kind),closed=kind==="marcus"?closedPose(art):art;
 const {canvas:atlas,ctx}=canvas2d(ART.w,ART.h);
 ctx.drawImage(art,0,0);
 const texture=new T.CanvasTexture(atlas);
 texture.colorSpace=T.SRGBColorSpace;
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,premultipliedAlpha:true});
 renderer.setPixelRatio(1);
 renderer.setSize((ART.w+2*margin)*2,(ART.h+2*margin)*2,false);
 const camera=new T.OrthographicCamera(-margin,ART.w+margin,margin,-ART.h-margin,.01,10);
 camera.position.z=2;
 const stage=new T.Scene();
 const geometry=new T.PlaneGeometry(ART.w,ART.h,36,72);
 geometry.translate(ART.w/2,-ART.h/2,0);
 const coords=geometry.getAttribute("position");
 const rest=Float32Array.from(coords.array);
 const material=new T.MeshBasicMaterial({map:texture,transparent:true,toneMapped:false});
 const figure=new T.Mesh(geometry,material);
 figure.frustumCulled=false;
 stage.add(figure);
 let blink=-1;
 function draw({gather,look,release,blink:nextBlink}:Gesture){
  if(nextBlink!==blink){
   blink=nextBlink;
   ctx.clearRect(0,0,ART.w,ART.h);
   ctx.drawImage(art,0,0);
   if(blink>0){
    ctx.globalAlpha=blink;ctx.drawImage(closed,0,0);ctx.globalAlpha=1;
   }
   texture.needsUpdate=true;
  }
  // Rotate the head around the base of the neck. Upper torso lean fades
  // toward the hips, and the near arm reacts from its own shoulder.
  const angle=.11*look-.18*release;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  for(let i=0;i<coords.count;i++){
   const x=rest[i*3],y=-rest[i*3+1];
   const short=kind==="della"||kind==="dellaPhone";
   const nx=x*(224/ART.w),ny=short?y*(184/ART.h):y*(456/ART.h);
   const neck=short?1-smooth(ny,104,146):1-smooth(ny,73,123);
   const upper=short?1-smooth(ny,119,180):1-smooth(ny,179,371);
   const nearArm=short?0:(1-smooth(nx,49,88))*smooth(ny,112,201)*(1-smooth(ny,306,440));
   const dx=x-(short?ART.w*.58:ART.w*.455),dy=y-(short?ART.h*.75:ART.h*.237);
   const rotateX=(dx*cos-dy*sin-dx)*neck;
   const rotateY=(dx*sin+dy*cos-dy)*neck;
   const shift=(5*look-12*release)*upper;
   const shoulder=(-7*gather+10*release)*upper;
   const arm=nearArm*(7*gather-14*release);
   coords.setXYZ(i,x+rotateX+shift+arm,-(y+rotateY+shoulder+arm*.38),0);
  }
  coords.needsUpdate=true;
  renderer.render(stage,camera);
  return renderer.domElement;
 }
 return {draw,margin,width:ART.w+2*margin,height:ART.h+2*margin,dispose(){
  geometry.dispose();material.dispose();texture.dispose();renderer.dispose();renderer.forceContextLoss();
 }};
}
