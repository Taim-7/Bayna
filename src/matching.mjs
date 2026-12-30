import {normalize} from "./model.mjs";

// Conservative anchors: a typed chapter/verse/hadith reference is useful evidence
// of structure, not proof that the accompanying passages are translations.
const ordinals={"الاول":1,"الثاني":2,"الثالث":3,"الرابع":4,"الخامس":5,"السادس":6,"السابع":7,"الثامن":8,"التاسع":9,"العاشر":10};
export function refsIn(text){
 const clean=normalize(text).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[أإآ]/g,"ا");
 const key=new Set();
 if(clean.length<=140){
  const label=clean.match(/^\s*(chapter|section|verse|ayah|hadith|الفصل|الباب|القسم|الايه|الاية|ايه|اية|الحديث|حديث)\s*(?:(?:no\.?|number|رقم)\s*)?(\d{1,5}|ال\p{L}+)/u);
  if(label){
   const type=/^(chapter|الفصل|الباب)$/.test(label[1])?"chapter":/^(section|القسم)$/.test(label[1])?"section":/^(hadith|الحديث|حديث)$/.test(label[1])?"hadith":"verse";
   const n=Number(label[2])||ordinals[label[2]];
   if(n>0)key.add(type+":"+n);
  }
 }
 for(const m of clean.matchAll(/(?:^|[([{])([1-9][0-9]{0,2})\s*[:：]\s*([1-9][0-9]{0,3})(?=$|[\s)\]},.;،])/g)){
   const chapter=Number(m[1]),verse=Number(m[2]);
   if(chapter<=114&&verse<=286)key.add("ref:"+chapter+":"+verse);
 }
 return [...key];
}
export function addReference(map,key,item){
 if(map.has(key)){map.set(key,null);return}
 map.set(key,item);
}
export function referencePairs(a,b){
 let candidates=[];
 for(const [k,x] of a){
   const y=b.get(k);
   if(x&&y)candidates.push({en:x.pos,ar:y.pos,label:k,source:"reference",enText:x.text,arText:y.text});
 }
 candidates.sort((x,y)=>x.en-y.en||x.ar-y.ar);
 // With conflicting positions we do not choose a plausible-looking arbitrary path.
 return candidates.filter((v,i,list)=>!list.some((w,j)=>j!==i&&((i<j&&(w.en-v.en<.0005||w.ar-v.ar<.0005))||(i>j&&(v.en-w.en<.0005||v.ar-w.ar<.0005)))));
}
const stop=new Set("the a an and of to in is it he she they we i his her was were will would can could do does you on for from at as by that this with be been are not have has but or so these those their them our your".split(" "));
function words(s){return normalize(s).match(/[\p{L}\p{N}]+/gu)?.filter(w=>w.length>2&&!stop.has(w))||[]}
export function similarity(a,b){
 const x=new Set(words(a)),y=new Set(words(b));
 if(x.size<4||y.size<4)return 0;
 const common=[...x].filter(w=>y.has(w)).length;
 // A little extra Arabic/English wording is normal, but only substantial lexical
 // evidence after local translation can form a proposed match.
 return common<4?0:2*common/(x.size+y.size);
}
export function bestMatch(query,candidates){
 const ranked=candidates.map(x=>({...x,score:similarity(query,x.text)})).sort((a,b)=>b.score-a.score);
 const first=ranked[0],second=ranked.find(x=>first&&Math.abs(x.pos-first.pos)>.012);
 if(!first||first.score<.58||(second&&first.score-second.score<.13))return null;
 return first;
}
export function blocks(units,index,max=420){
 const list=[];
 let chunk=[],size=0;
 const flush=()=>{if(!chunk.length)return;const first=chunk[0],last=chunk.at(-1);
   list.push({pos:index+first.y,text:chunk.map(x=>x.text).join(" "),first:first.first??first.row,last:last.last??last.row});chunk=[];size=0;};
 for(const [row,u] of units.entries()){
  const text=u.text.trim();if(!text)continue;
  const item={...u,row};
  if(chunk.length&&(size+text.length>max||u.y-chunk.at(-1).y>.065))flush();
  chunk.push(item);size+=text.length+1;
  if(/[.!?؟。؛]$/.test(text)&&size>=55)flush();
 }
 flush();return list;
}
export const LANGUAGES={en:"English",ar:"Arabic",fr:"French",es:"Spanish",tr:"Turkish",de:"German",it:"Italian",ur:"Urdu",fa:"Persian",ru:"Russian"};
