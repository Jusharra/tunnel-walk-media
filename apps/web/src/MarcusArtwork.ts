import * as T from "three";

// These masks are in the approved sheet's 1080 × 720 preview coordinates.
export const marcusSheetAsset = "cd2abc7f-bff1-4306-af86-d1b23ed76c0b";
const portrait = [
 [157,90],[176,73],[201,67],[222,64],[249,69],[275,83],[292,102],[306,124],
 [307,151],[303,174],[309,178],[307,209],[298,230],[292,252],[276,277],
 [254,293],[227,302],[206,299],[181,287],[162,268],[152,239],[142,220],
 [137,193],[140,170],[136,139],[141,117],
];
const jersey = [
 [320,88],[336,77],[362,72],[380,74],[400,91],[418,79],[449,74],[471,86],
 [479,106],[476,130],[468,148],[454,154],[446,181],[449,200],[431,214],
 [365,214],[348,202],[352,180],[346,156],[326,148],[318,125],
];

export function loadMarcusArtwork(url: string): Promise<HTMLImageElement> {
 return new Promise((resolve, reject) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => {
   if (image.naturalWidth === 1536 && image.naturalHeight === 1024) resolve(image);
   else reject(Error("The approved Marcus sheet has an unexpected layout."));
  };
  image.onerror = () => reject(Error("The approved Marcus sheet could not be loaded. Reload the frame to get a fresh private link."));
  image.src = url;
 });
}

function artworkLayer(image: HTMLImageElement, points: number[][], height: number, depth: number) {
 const xs=points.map(([x])=>x), ys=points.map(([,y])=>y);
 const left=Math.min(...xs)-2, top=Math.min(...ys)-2;
 const width=Math.max(...xs)-left+2, cropHeight=Math.max(...ys)-top+2;
 const canvas=document.createElement("canvas");
 canvas.width=width*2;canvas.height=cropHeight*2;
 const ctx=canvas.getContext("2d");
 if(!ctx)throw Error("Artwork textures are unavailable in this browser.");
 ctx.scale(2,2);
 ctx.beginPath();
 points.forEach(([x,y],i)=>i===0?ctx.moveTo(x-left,y-top):ctx.lineTo(x-left,y-top));
 ctx.closePath();
 ctx.clip();
 ctx.drawImage(image,-left,-top,1080,720);
 const map=new T.CanvasTexture(canvas);
 map.colorSpace=T.SRGBColorSpace;
 const size=height*width/cropHeight;
 const geometry=new T.PlaneGeometry(size,height,12,1);
 const vertices=geometry.attributes.position;
 for(let i=0;i<vertices.count;i++){
  const edge=vertices.getX(i)/(size/2);
  vertices.setZ(i,depth*(1-edge*edge));
 }
 geometry.computeVertexNormals();
 return new T.Mesh(geometry,new T.MeshBasicMaterial({map,transparent:true,alphaTest:.08,toneMapped:false}));
}

export function addMarcusArtwork(head:T.Group,chest:T.Group,image:HTMLImageElement) {
 const face=artworkLayer(image,portrait,.43,.031);
 const shirt=artworkLayer(image,jersey,.47,.044);
 head.children.forEach(part=>{part.visible=false});
 chest.children.forEach(part=>{if(part instanceof T.Mesh&&part.position.y>0)part.visible=false});
 face.position.set(0,.072,.091);
 shirt.position.set(0,.318,.137);
 head.add(face);
 chest.add(shirt);
}
