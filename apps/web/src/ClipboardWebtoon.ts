// Camp Cut Day, 0:31–0:42. Coordinates are in the approved 1536×1024 sheet.
export const CLIPBOARD_SHOT = "652a0ab6-2c42-4b96-b428-4e3032cceb45";
export const MARCUS_ART = "cd2abc7f-bff1-4306-af86-d1b23ed76c0b";
export const SECONDS = 11;

export type ClipboardDirection = {beat:"clipboard";camera:"track"|"push"|"hold";turn:number;energy:number};
const WIDTH=540, HEIGHT=960;
const pose={left:1119,top:19,width:224,height:456};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function ease(time:number,start:number,end:number){
 const n=clamp((time-start)/(end-start));
 return n*n*(3-2*n);
}

export function loadApprovedSheet(url:string){
 return new Promise<HTMLImageElement>((resolve,reject)=>{
  const image=new Image();
  image.crossOrigin="anonymous";
  image.onload=()=>{
   if(image.naturalWidth!==1536||image.naturalHeight!==1024)
    reject(Error("This preview requires the verified Marcus model sheet."));
   else resolve(image);
  };
  image.onerror=()=>reject(Error("The approved artwork did not load. Reopen the preview to refresh its private link."));
  image.src=url;
 });
}

function surface(width:number,height:number){
 const canvas=document.createElement("canvas");
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d",{alpha:true});
 if(!ctx)throw Error("Browser canvas is unavailable.");
 return {canvas,ctx};
}

// Remove only sheet paper connected to the crop border. The three-quarter pose is
// one continuous illustration, including the neck, shoulders, jersey and arms.
function isolateMarcus(sheet:HTMLImageElement){
 const {width,height,left,top}=pose;
 const {canvas,ctx}=surface(width,height);
 ctx.drawImage(sheet,left,top,width,height,0,0,width,height);
 const pixels=ctx.getImageData(0,0,width,height);
 const {data}=pixels;
 const queue=new Int32Array(width*height),visited=new Uint8Array(queue.length);
 let head=0,tail=0;
 function add(x:number,y:number){
  if(x<0||x>=width||y<0||y>=height)return;
  const i=y*width+x;
  if(visited[i])return;
  visited[i]=1;
  const k=i*4;
  if(data[k]<149||data[k+1]<144||data[k+2]<135||data[k]-data[k+2]>35)return;
  queue[tail++]=i;
 }
 for(let x=0;x<width;x++)add(x,0);
 for(let y=0;y<height;y++){add(0,y);add(width-1,y)}
 while(head<tail){
  const i=queue[head++],x=i%width,y=Math.floor(i/width);
  data[i*4+3]=0;
  add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
 }
 // The area between his left arm and waist briefly encloses the paper.
 // Seed it only when it is the same neutral paper tone.
 add(17,389);
 while(head<tail){
  const i=queue[head++],x=i%width,y=Math.floor(i/width);
  data[i*4+3]=0;
  add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
 }
 ctx.putImageData(pixels,0,0);
 return canvas;
}

function polygon(ctx:CanvasRenderingContext2D,color:string,points:number[]){
 ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0],points[1]);
 for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
 ctx.closePath();ctx.fill();
}
function line(ctx:CanvasRenderingContext2D,color:string,width:number,points:number[]){
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(points[0],points[1]);
 for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
 ctx.stroke();
}
function glow(ctx:CanvasRenderingContext2D,x:number,y:number,radius:number,color:string){
 const grad=ctx.createRadialGradient(x,y,0,x,y,radius);
 grad.addColorStop(0,color);grad.addColorStop(1,"transparent");
 ctx.fillStyle=grad;ctx.fillRect(0,0,WIDTH,HEIGHT);
}

function paintLockerRoom(ctx:CanvasRenderingContext2D,focus:number,travel:number){
 const vanX=344+focus*116,vanY=378-focus*77;
 const ink="#0b131c", trim="#51717e";
 const projection=(x:number,y:number,depth:number)=>[vanX+(x-vanX)*depth,vanY+(y-vanY)*depth];
 const quad=(color:string,x1:number,y1:number,x2:number,y2:number,far:number,near:number)=>polygon(ctx,color,[
  ...projection(x1,y1,near),...projection(x1,y1,far),...projection(x2,y2,far),...projection(x2,y2,near)
 ]);
 ctx.fillStyle="#182936";ctx.fillRect(0,0,WIDTH,HEIGHT);
 quad("#21313b",-190,12,-190,802,0,1.5);
 quad("#222c33",860,12,860,802,0,1.5);
 quad("#39434b",-190,806,860,806,0,1.5);
 quad("#101923",-190,12,860,12,0,1.5);
 for(let i=10;i>=0;i--){
  const near=(1.31-Math.pow(i/12,.66)*1.34)+travel*.21;
  const far=near-.077;
  if(far<.035)continue;
  for(const side of [-1,1]){
   const x=side<0?-107:684;
   const c=i%2===0?"#223843":"#28434c";
   quad(ink,x,72,x,759,far-.006,near+.006);
   quad(c,x,78,x,750,far,near);
   quad("#354f56",x,80,x,218,far,near);
   quad(trim,x,231,x,235,far+.008,near-.005);
   quad("#141f27",x,623,x,639,far+.008,near-.005);
   for(let vent=0;vent<4;vent++)quad(ink,x,645+vent*12,x,650+vent*12,far+.012,near-.01);
   quad("#a49c78",x,301,x,313,near-.025,near-.014);
   quad("#111c26",x,407,x,462,near-.022,near-.012);
  }
  quad("#8798a0",30,70,586,70,near-.006,near);
  quad("#6f573e",50,771,54,771,far,near);
  quad("#635341",590,773,595,773,far,near);
 }
 glow(ctx,vanX,vanY,410,"#a6bba844");
 glow(ctx,WIDTH*.24,HEIGHT*.40,390,"#d89a5418");
}

function paintClipboard(ctx:CanvasRenderingContext2D,t:number,focus:number,energy:number){
 const walk=ease(t,-.35,SECONDS*.72);
 const x=-38+walk*772,y=408+Math.sin(t*7.1)*8*(1+energy*.3);
 ctx.save();
 ctx.translate(x,y);ctx.rotate(-.15+Math.sin(t*3.55)*.038);
 ctx.scale(1.26-focus*.37,1.26-focus*.37);
 // The personnel director is framed as a sleeve and hand so the clipboard leads the shot.
 polygon(ctx,"#101820",[-279,485,-212,248,-113,92,-74,83,-32,144,-88,293,-101,485]);
 polygon(ctx,"#455159",[-234,459,-190,242,-103,106,-78,104,-67,131,-132,218,-159,355,-170,464]);
 polygon(ctx,"#201c1b",[-103,119,-65,79,-33,61,-8,67,5,89,-21,128,-58,162,-85,158]);
 polygon(ctx,"#77533e",[-89,113,-62,87,-29,72,-10,75,-8,87,-32,111,-61,141,-78,141]);
 polygon(ctx,"#101318",[-48,-75,182,-58,160,227,-73,209]);
 polygon(ctx,"#30373a",[-39,-70,174,-55,151,213,-66,198]);
 polygon(ctx,"#151a1f",[-29,-61,163,-48,144,201,-56,187]);
 line(ctx,"#7f8a83",2,[-42,-71,173,-55,151,212]);
 polygon(ctx,"#c2b7a0",[15,-55,108,-48,110,-24,12,-30]);
 polygon(ctx,"#5e6665",[30,-64,96,-58,99,-37,26,-43]);
 polygon(ctx,"#d2cbb1",[-20,-24,146,-12,132,178,-38,163]);
 for(let i=0;i<6;i++)line(ctx,"#818478",2,[-6-i*1.9,12+i*22,118-i*1.9,22+i*22]);
 ctx.restore();
}

function paintMarcus(ctx:CanvasRenderingContext2D,art:HTMLCanvasElement,t:number,focus:number,turn:number,energy:number){
 const relax=ease(t,turn+.45,turn+1.77);
 const attention=ease(t,turn-1.3,turn-.24);
 const breath=Math.sin(t*1.8)*1.35;
 const scale=1.77+1.21*focus;
 const x=182-focus*212,y=371-focus*134+relax*13;
 ctx.save();
 ctx.translate(x,y);ctx.scale(scale,scale);
 ctx.shadowColor="#080e14bd";ctx.shadowBlur=14;ctx.shadowOffsetX=-9;ctx.shadowOffsetY=2;
 // Row displacement rolls the shoulders and nods the head while preserving outlines
 // across the collar. There are no separate face, jersey, or limb layers.
 for(let row=0;row<pose.height;row+=2){
  const head=1-ease(row,47,112),chest=ease(row,100,181)*(1-ease(row,193,400));
  const shift=head*(3.8*attention-2.3*relax)+chest*(breath-relax*1.9);
  const stretch=1+chest*(.009*relax+.008*Math.sin(t*2.4));
  const nod=ease(row,0,53)*(1-ease(row,68,136))*(relax*3.5-head*attention*2)*(1+energy*.21);
  ctx.drawImage(art,0,row,pose.width,2,shift-(stretch-1)*pose.width/2,row+nod,pose.width*stretch,2.75);
  if(row===0)ctx.shadowColor="transparent";
 }
 const shut=ease(t,turn-.07,turn+.15)*(1-ease(t,turn+.66,turn+.89));
 if(shut>.16){
  // In this pose the far eye is almost in profile. Ink both lids into the existing face.
  const shift=3.8*attention-2.3*relax;
  ctx.translate(shift,relax*2.2);
  ctx.globalAlpha=shut;
  polygon(ctx,"#9f5d36",[108,35,112,32,122,31,129,35,126,39,116,40,110,38]);
  line(ctx,"#3b271e",1.65,[108,36,114,38,121,37,129,34]);
  polygon(ctx,"#96502d",[136,31,144,28,149,30,146,34,139,35]);
  line(ctx,"#3b271e",1.25,[136,33,142,34,149,30]);
 }
 ctx.restore();
}

export function createClipboardScene(canvas:HTMLCanvasElement,sheet:HTMLImageElement,direction:ClipboardDirection){
 const art=isolateMarcus(sheet);
 canvas.width=WIDTH;canvas.height=HEIGHT;
 const ctx=canvas.getContext("2d",{alpha:false});
 if(!ctx)throw Error("Browser canvas is unavailable.");
 const turn=direction.turn*SECONDS/7;
 const travel=direction.camera==="hold"?.12:direction.camera==="push"?.65:1;
 function draw(time:number){
  const t=Math.max(0,Math.min(SECONDS,time));
  const focus=ease(t,turn-1.9,turn+.28),passing=ease(t,0,turn+.65);
  paintLockerRoom(ctx!,focus,travel*passing);
  paintMarcus(ctx!,art,t,focus,turn,direction.energy);
  paintClipboard(ctx!,t,focus,direction.energy);
  const vignette=ctx!.createRadialGradient(270,430,226,280,520,605);
  vignette.addColorStop(0,"transparent");vignette.addColorStop(1,"#060a11c7");
  ctx!.fillStyle=vignette;ctx!.fillRect(0,0,WIDTH,HEIGHT);
  const shade=ctx!.createLinearGradient(0,720,0,960);
  shade.addColorStop(0,"transparent");shade.addColorStop(1,"#08101cb0");
  ctx!.fillStyle=shade;ctx!.fillRect(0,720,WIDTH,240);
  const safe=ease(t,9.36,9.78);
  if(safe>0){
   ctx!.save();ctx!.globalAlpha=safe;
   ctx!.font="italic 900 53px Arial, sans-serif";ctx!.textAlign="left";
   ctx!.strokeStyle="#111820";ctx!.lineWidth=8;ctx!.lineJoin="round";
   ctx!.strokeText("SAFE.",32,890);ctx!.fillStyle="#f9e4b8";ctx!.fillText("SAFE.",32,890);
   ctx!.restore();
  }
 }
 draw(0);
 return {draw};
}
