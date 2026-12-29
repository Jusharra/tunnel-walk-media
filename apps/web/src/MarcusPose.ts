import * as T from "three";

const ART={x:1119,y:19,w:224,h:456};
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

function isolatedPose(sheet:HTMLImageElement){
 const {w,h,x,y}=ART;
 const {canvas,ctx}=canvas2d(w,h);
 ctx.drawImage(sheet,x,y,w,h,0,0,w,h);
 const img=ctx.getImageData(0,0,w,h);
 const pixels=img.data, seen=new Uint8Array(w*h), queue=new Uint32Array(seen.length);
 let start=0,end=0;
 function add(x:number,y:number){
  if(x<0||x>=w||y<0||y>=h)return;
  const i=y*w+x,k=i*4;
  if(seen[i]||pixels[k+1]<134||pixels[k+2]<127||pixels[k]-pixels[k+2]>37)return;
  seen[i]=1;queue[end++]=i;
 }
 for(let x=0;x<w;x++)add(x,0);
 for(let y=0;y<h;y++){add(0,y);add(w-1,y)}
 add(17,389);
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
 const {canvas,ctx}=canvas2d(ART.w,ART.h);
 ctx.drawImage(open,0,0);
 const img=ctx.getImageData(0,0,ART.w,ART.h);
 const {data}=img,source=new Uint8ClampedArray(data);
 const addr=(x:number,y:number)=>(y*ART.w+x)*4;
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
export function makeMarcusPose(sheet:HTMLImageElement){
 const art=isolatedPose(sheet),closed=closedPose(art);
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
   const neck=1-smooth(y,73,123);
   const upper=1-smooth(y,179,371);
   const nearArm=(1-smooth(x,49,88))*smooth(y,112,201)*(1-smooth(y,306,440));
   const dx=x-102,dy=y-108;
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
