export function localVoice(synth,language){
 const voices=synth?.getVoices?.()||[];
 const eligible=voices.filter(v=>v.localService===true&&v.lang.toLowerCase().split(/[-_]/)[0]===language);
 return eligible.find(v=>language==="en"&&/^en[-_]gb$/i.test(v.lang))||eligible.find(v=>v.default)||eligible[0]||null;
}
// Keep the text for one natural utterance with exact offsets back to each
// underlying PDF line or Word paragraph. Never guess a word position in speech.
export function speechChunks(units,page,startRow=0,startOffset=0,max=420){
 const result=[];let text="",marks=[];
 function flush(){if(!text.trim())return;result.push({text,marks});text="";marks=[];}
 for(let i=startRow;i<units.length;i++){
  const u=units[i], raw=u.text;
  let at=i===startRow?Math.min(raw.length,Math.max(0,startOffset)):0;
  while(at<raw.length){
   while(at<raw.length&&/\s/.test(raw[at]))at++;
   if(at>=raw.length)break;
   const available=max-text.length-(text?1:0);
   if(available<55){flush();continue}
   let end=Math.min(raw.length,at+available);
   if(end<raw.length){const last=raw.lastIndexOf(" ",end);if(last>at+Math.min(45,available/2))end=last}
   if(text)text+=" ";
   const part=raw.slice(at,end);
   marks.push({offset:text.length,end:text.length+part.length,rawOffset:at,index:page,row:i,first:u.first??i,last:u.last??i,pos:page+u.y});
   text+=part;at=end;
   if(at<raw.length||(/[.!?؟؛。]$/.test(part.trim())&&text.length>90))flush();
  }
 }
 flush();return result;
}
export function markAt(chunk,index){
 if(!chunk?.marks?.length)return null;
 const hit=[...chunk.marks].reverse().find(m=>m.offset<=index)||chunk.marks[0];
 return {...hit,charOffset:hit.rawOffset+Math.min(Math.max(0,index-hit.offset),hit.end-hit.offset)};
}
export class SpeechReader {
 constructor(callbacks,synth=globalThis.speechSynthesis){
  this.callbacks=callbacks;this.synth=synth;this.generation=0;this.current=null;this.rate=1;
 }
 get active(){return !!this.current}
 stop(message=""){
  this.generation++;const state=this.current;this.current=null;
  try{this.synth?.cancel()}catch{} this.cancelChunk?.();this.cancelChunk=null;
  if(state){state.reader.readingAt(null);this.callbacks.state(null,message)}
 }
 setRate(rate){this.rate=Math.max(.6,Math.min(2,Number(rate)||1))}
 pause(){
  if(!this.current)return;
  if(this.synth.paused){this.synth.resume();this.callbacks.state(this.current,"Reading")}
  else{this.synth.pause();this.callbacks.state(this.current,"Paused")}
 }
 async start(reader,pos,offset=null){
  this.stop();
  const id=++this.generation;
  let voice=localVoice(this.synth,reader.language);
  // Some desktop browsers populate the local voice list asynchronously.
  if(!voice&&this.synth?.addEventListener&&!this.synth.getVoices().length){
   await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);this.synth.removeEventListener("voiceschanged",done);resolve()};this.synth.addEventListener("voiceschanged",done,{once:true});timer=setTimeout(done,1200)});
   if(id!==this.generation||reader.closed)return;
   voice=localVoice(this.synth,reader.language);
  }
  if(!voice){this.callbacks.notice("No offline "+reader.languageName+" voice is installed in this browser. Add a local speech voice in your system settings.",true);return}
  if(this.synth.paused)this.synth.resume();
  const state={reader,voice,pos,offset,id,page:Math.floor(pos),mark:null};this.current=state;
  this.callbacks.state(state,"Preparing text");
  try{
   let skip=true;
   for(let page=state.page;page<reader.book.count&&id===this.generation;page++){
    const {units}=await reader.indexedPage(page);if(id!==this.generation)return;
    if(!units.length){
      // No OCR here: don't silently skip an unreadable page during playback.
      this.stop("Stopped: this page has no readable text.");return;
    }
    let row=0,off=0;
    if(skip){
      if(offset&&Number.isInteger(offset.row)&&offset.index===page){row=Math.min(units.length-1,Math.max(0,offset.row));off=offset.offset||0}
      else{const rel=pos-page;for(let i=0;i<units.length;i++){if(units[i].y<=rel+.008)row=i;else break}}
      skip=false;
    }
    const chunks=speechChunks(units,page,row,off);
    for(const chunk of chunks){
      if(id!==this.generation)return;
      await this.playChunk(state,chunk);
    }
   }
   if(id===this.generation)this.stop("Finished reading");
  }catch(e){if(id===this.generation)this.stop(e?.message||"Reading stopped")}
 }
 async playChunk(state,chunk){
  const {reader,voice,id}=state,synth=this.synth;
  await new Promise((resolve,reject)=>{
    const u=new SpeechSynthesisUtterance(chunk.text);u.voice=voice;u.lang=voice.lang;u.rate=this.rate;
    let ended=false;
    const complete=()=>{if(!ended){ended=true;resolve()}};
    const update=(index,coarse=false)=>{
      if(id!==this.generation)return;
      const mark=markAt(chunk,index);
      if(!mark)return;
      const old=state.mark;state.mark=mark;state.page=mark.index;
      reader.readingAt(coarse?{...mark,last:chunk.marks.at(-1).last,coarse:true}:mark);
      if(!old||old.index!==mark.index||old.row!==mark.row)this.callbacks.position(reader,mark.pos);
      this.callbacks.state(state,coarse?"Reading passage":"Reading");
    };
    u.onstart=()=>update(0,true);
    u.onboundary=e=>{if(Number.isFinite(e.charIndex))update(e.charIndex)};
    u.onend=complete;
    u.onerror=e=>{if(id!==this.generation||["interrupted","canceled"].includes(e.error))complete();else reject(Error("Speech unavailable: "+(e.error||"voice error")))};
    // Store resolution for cancel on engines that do not emit cancel/end.
    this.cancelChunk=complete;
    try{synth.speak(u)}catch(e){reject(e)}
  });
 }
}
