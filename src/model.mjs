// Physical coordinates are zero-based page number + natural vertical fraction.
// No screen pixels or extracted text offsets are saved in review files.
export const clip=(x,min,max)=>Math.max(min,Math.min(max,x));
export const across=side=>side==="en"?"ar":"en";
export const sides=["en","ar"];
export const LIMITS={pdf:256*1024**2,docx:64*1024**2,xml:24*1024**2,pages:5000,project:8*1024**2,marks:2000};
export function normalize(s){
  return s.normalize("NFKD").replace(/[\p{M}\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu,"")
    .toLowerCase().replace(/ى/g,"ي").replace(/\s+/g," ").trim();
}
export function ordered(points){
  const sorted=points.slice().sort((a,b)=>a.en-b.en);
  for(let i=1;i<sorted.length;i++){
    for(const k of sides) if(sorted[i][k]-sorted[i-1][k]<.0005)
      throw Error("These positions cross an existing match. Pick positions in the same order in both books, or update the older match in Alignment.");
  }
  return sorted;
}
export function mapPosition(x,from,points){
  if(!points.length)return x;
  const to=across(from);
  let high=points.findIndex(p=>p[from]>=x);
  if(high>=0&&points[high][from]===x)return points[high][to];
  if(high<1){
    const p=high<0?points.at(-1):points[0];
    return p[to]+(x-p[from]);
  }
  const p=points[high-1],q=points[high];
  return p[to]+(q[to]-p[to])*(x-p[from])/(q[from]-p[from]);
}
export function metrics(ratios,width,gap=18){
  const starts=[],heights=[];
  let y=0;
  for(const ratio of ratios){starts.push(y);const h=Math.max(1,Math.round(width*ratio)); heights.push(h); y+=h+gap}
  return {starts,heights,total:y-gap,width};
}
export function pageAt(y,{starts}){
  let lo=0, hi=starts.length;
  while(hi-lo>1){const i=(lo+hi)>>1;if(starts[i]<=y) lo=i;else hi=i}
  return lo;
}
export function toPosition(y,layout){
  const i=pageAt(y,layout);
  return i+clip((y-layout.starts[i])/layout.heights[i],0,.999999);
}
export function toY(pos,{starts,heights}){
  const p=clip(pos,0,starts.length-.000001);
  const i=Math.floor(p);
  return starts[i]+(p-i)*heights[i];
}
export function address(pos,doc){
  return (doc.kind==="pdf"?"p. ":"part ")+(Math.floor(pos)+1)+" · "+Math.round((pos%1)*100)+"%";
}
export function validProject(obj){
  const fail=()=>{throw Error("That file isn’t a supported Bayna session.")};
  const str=(v,n)=>{if(typeof v!=="string"||v.length>n)fail();return v};
  const number=(v,min,max)=>{if(!Number.isFinite(v)||v<min||v>max)fail();return v};
  const bool=v=>{if(typeof v!=="boolean")fail();return v};
  if(!obj||obj.format!=="bayna-review"||![1,2].includes(obj.version)||!obj.files||!Array.isArray(obj.pins)||obj.pins.length>LIMITS.marks)fail();
  let files={},zoom={},pan={};
  for(const k of sides){
    const d=obj.files[k];
    if(!d||!["pdf","docx"].includes(d.kind)||!/^[0-9a-f]{64}$/.test(str(d.hash,64))||!Number.isInteger(d.count))fail();
    files[k]={name:str(d.name,512),kind:d.kind,count:number(d.count,1,LIMITS.pages),hash:d.hash};
    zoom[k]=number(obj.zoom?.[k],40,300);pan[k]=number(obj.pan?.[k],0,1);
  }
  const coords=p=>{
    if(!p)fail();
    return {en:number(p.en,0,files.en.count-.0000001),ar:number(p.ar,0,files.ar.count-.0000001)};
  };
  const pins=ordered(obj.pins.map(p=>({...coords(p),label:str(p.label,120)})));
  if(obj.linked&&!pins.length)fail();
  return {format:"bayna-review",version:2,files,pins,position:coords(obj.position),zoom,pan,
          linked:bool(obj.linked),reverse:bool(obj.reverse),guide:number(obj.guide,0,.75),line:bool(obj.line),
          split:obj.version===1 ? .5 : number(obj.split,.28,.72),legacy:obj.version===1,
          ...(obj.version===2&&obj.languages?{languages:Object.fromEntries(sides.map(k=>[k,["en","ar","fr","es","tr","de","it","ur","fa","ru"].includes(obj.languages?.[k])?obj.languages[k]:k]))}:{})};
}
export function sameFiles(saved,docs){
  return sides.every(k=>saved.files[k].hash===docs[k].hash&&saved.files[k].kind===docs[k].kind&&saved.files[k].count===docs[k].count);
}
export function assertSize(file,kind){
  const max=LIMITS[kind];
  if(!file.size||file.size>max)
    throw Error("Choose a non-empty "+kind.toUpperCase()+" file up to "+max/1024**2+" MB.");
}

export function numericEntry(s){
  const digits=s.trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-1776).replace(/[,%٬٪\s]/g,"");
  return /^\d{1,5}$/.test(digits)?Number(digits):null;
}

