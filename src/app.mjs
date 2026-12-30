import {clip,across,sides,normalize,LIMITS,assertSize,ordered,address,mapPosition,validProject,sameFiles} from "./model.mjs";
import {Reader,demoFile,openBook,notices,contentsOf,contentsPosition} from "./reader.mjs";
import {refsIn,addReference,referencePairs,blocks,bestMatch,LANGUAGES} from "./matching.mjs";
import {SpeechReader} from "./speech.mjs";
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const paths={
  books:"M4 3h6v18H4zM10 3h5v18h-5M15 4l5-1 3 17-5 1zM4 8h11",
  search:"M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  pin:"M9 3h6l-1 4 4 5v2H6v-2l4-5zM12 14v7",
  subjects:"M4 4h16v16H4zM8 8h8M8 12h8M8 16h5",top:"M4 5h16M12 19V8M8 12l4-4 4 4",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  save:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  more:"M5 12h.02M12 12h.02M19 12h.02",
  help:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.01",
  folder:"M3 7V5h6l2 2h9v3H6L3 20V7M3 20h16l3-10h-2",
  open:"M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5",
  link:"M10 13a4.5 4.5 0 0 0 6.5.5l4-4a4.6 4.6 0 0 0-6.5-6.5l-2.5 2.5M14 11a4.5 4.5 0 0 0-6.5-.5l-4 4A4.6 4.6 0 0 0 10 21l2.5-2.5",
  unlink:"M18 12l2-2a4.5 4.5 0 0 0-6-6l-2 2M6 12l-2 2a4.5 4.5 0 0 0 6 6l2-2M3 3l18 18",
  play:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 8l6 4-6 4z",
  plus:"M12 5v14M5 12h14",minus:"M5 12h14",up:"M5 15l7-7 7 7",down:"M5 9l7 7 7-7",
  left:"M15 5l-7 7 7 7",right:"M9 5l7 7-7 7",x:"M5 5l14 14M5 19 19 5",
  fit:"M3 4v16M21 4v16M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
  swap:"M3 7h17l-4-4M21 17H4l4 4",line:"M3 12h18M3 9v6M21 9v6",
  full:"M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6"
};
function fillIcons(root){
  for(const i of $$("i[data-icon]",root)){
    i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(i.dataset.icon==="more"?4:1.85)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i.dataset.icon]+'"/></svg>';
  }
}
fillIcons(document);fillIcons($("#pane").content);
function elem(tag,txt,css=""){
  const el=document.createElement(tag);el.className=css;if(txt!==undefined)el.textContent=txt;return el;
}
function btn(label,fn,css=""){const el=elem("button",label,css);el.onclick=fn;return el}
function row(...items){const el=elem("div",undefined,"row");el.append(...items);return el}
function para(t,cls=""){return elem("p",t,cls)}
function drawButton(id,icon,text){
  const n=$(id);const i=elem("i");i.dataset.icon=icon;n.replaceChildren(i,document.createTextNode(text));fillIcons(n);
}
let toastId;
const bd={started:0,stopped:0,complete:0,errors:0,openErrors:0,blank:0,pagesScanned:0,lastMs:0,from:0,uiErrors:0,readStarts:0,matchAttempts:0,matchSuggestions:0};
window.addEventListener("error",()=>bd.uiErrors=Math.min(999999,bd.uiErrors+1));
window.addEventListener("unhandledrejection",()=>bd.uiErrors=Math.min(999999,bd.uiErrors+1));
function say(message,error=false){
  const t=$("#toast");clearTimeout(toastId);t.hidden=false;t.classList.toggle("error",error);t.textContent=message;
  toastId=setTimeout(()=>{t.hidden=true},error?6500:3500);
}
function status(message="",error=false){
  const el=$("#load-status");el.classList.toggle("error",error);el.textContent=message;
}
const modal=$("#modal"),body=$("#modal-body"),panel=$("#panel");
function show(title,wide=false){
  $("#modal-title").textContent=title;body.replaceChildren();modal.classList.toggle("wide",wide);
  if(!modal.open)modal.showModal();
}
function close(){modal.close()}
$("#close-modal").onclick=close;
function confirmAction(title,text,action,fn,danger=false){
  show(title);
  body.append(para(text),row(btn("Cancel",close),btn(action,()=>{close();fn()},danger?"danger":"primary")));
  $("button",body).focus();
}
function download(name,mime,data){
  const url=URL.createObjectURL(new Blob([data],{type:mime}));
  const link=elem("a");link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

const names={en:"English",ar:"Arabic"};
const desk=$("#desk"),pair=$("#pair"),splitter=$("#splitter");
const initialFind=()=>({queries:{en:"",ar:""},last:{en:"",ar:""},hits:{en:[],ar:[]},picked:{en:null,ar:null},summary:"",running:false});
let books={},readers={},pending=null,loading=false,active=false,focused="en",drawer="",pins=[],linked=false,reverse=false,
  guide=.11,line=true,split=.5,draft=null,dirty=false,atSavedPosition=false,remember=false,recentTimer,
  browserBaseline=null, browserPending=false, searchSeq=0,finder=initialFind(),contentsSide="en",contentsEpoch=0,alignmentError="";
const positions=()=>({en:readers.en.pos,ar:readers.ar.pos});
const coords=p=>names.en+" "+address(p.en,books.en)+"  ·  "+names.ar+" "+address(p.ar,books.ar);
const compactCoords=p=>names.en+" "+address(p.en,books.en)+"  ·  "+names.ar+" "+address(p.ar,books.ar);
function snapshot(){
  let files={},zoom={},pan={};
  for(const k of sides){
    const {hash,name,kind,count}=books[k];files[k]={hash,name,kind,count};
    zoom[k]=readers[k].zoom;pan[k]=readers[k].pan;
  }
  return {format:"bayna-review",version:2,files,pins,position:draft?.before||positions(),zoom,pan,
          linked:draft?draft.linked:linked,reverse,guide,line,split,languages:{en:readers.en.language,ar:readers.ar.language}};
}
function sessionName(){
  return books.en.name.replace(/\.[^.]+$/,"").slice(0,65).replace(/[<>:"/\\|?*]/g,"_")+" - Bayna.bayna.json";
}
function save(){
  if(draft){say("Link these lines or cancel the alignment, then save the session.");return}
  download(sessionName(),"application/json",JSON.stringify(snapshot()));
  dirty=false;atSavedPosition=true;updateSaved("Session downloaded");
  say("Session downloaded. Reopen it with the same two books.");
}
function localKey(version=2){return "bayna:v"+version+":"+books.en.hash+":"+books.ar.hash}
function ignoreV1(){return localKey()+":ignore-v1"}
function storageConflict(){
  remember=false;browserPending=false;atSavedPosition=false;dirty=true;
  if(drawer==="session")renderSession();
  updateSaved("Download your session to keep these changes");
  say("Another tab changed the saved copy. Your work is still open. Download this session to keep it.",true);
}
function lockedPair(key,action){
  if(!navigator.locks)return Promise.reject(Error("Browser storage unavailable"));
  return navigator.locks.request(key,action);
}
function writeHere(){
  clearTimeout(recentTimer);
  if(!remember||!active||!browserPending)return Promise.resolve();
  const key=localKey(), before=browserBaseline;
  return lockedPair(key,()=>{
    if(!active||!remember||!browserPending||localKey()!==key)return;
    if(localStorage.getItem(key)!==browserBaseline){storageConflict();return}
    const raw=JSON.stringify(snapshot());
    localStorage.setItem(key,raw);
    browserBaseline=raw;browserPending=false;
    dirty=false;atSavedPosition=true;
    updateSaved("Position saved");
  }).catch(()=>{
    if(!active||localKey()!==key||browserBaseline!==before)return;
    remember=false;browserPending=false;atSavedPosition=false;dirty=true;
    if(drawer==="session")renderSession();
    updateSaved();say("Couldn’t save your place. Download the session to keep it.",true);
  });
}
async function clearBrowserCopy(force){
  const key=localKey(), legacy=localKey(1), ignored=ignoreV1();
  clearTimeout(recentTimer);
  remember=false;browserPending=false;dirty=true;atSavedPosition=false;updateSaved();
  try{
    await lockedPair(key,()=>{
      if(!force&&localStorage.getItem(key)!==browserBaseline){storageConflict();return}
      if(localStorage.getItem(legacy))localStorage.setItem(ignored,"1");
      localStorage.removeItem(key);browserBaseline=null;
      say("Saved copy removed.");
    });
  }catch{say("Couldn’t remove the saved copy. Try Forget browser copy again.",true)}
  if(active&&localKey()===key&&drawer==="session")renderSession();
}
function updateSaved(message){
  $("#saved").textContent=message||(remember?"Saving in this browser…":dirty?"Unsaved alignment":atSavedPosition?"Session saved":"Save session to keep your place");
}
function changed(important=false){
  if(!active)return;
  atSavedPosition=false;
  if(important===true)dirty=true;
  if(remember){browserPending=true;clearTimeout(recentTimer);recentTimer=setTimeout(writeHere,420)}
  updateSaved();
}
window.addEventListener("pagehide",writeHere);
window.addEventListener("beforeunload",e=>{
  if(!active)return;
  writeHere();
  if(dirty||browserPending){e.preventDefault();e.returnValue=true}
});
function restore(state){
  if(!sameFiles(state,books))throw Error("The two books do not match this session. Open the original files.");
  speech.stop();draft=null;alignmentError="";
  ({pins,linked,reverse,guide,line,split}=state);
  reorder();$("#guide").value=guide*100;
  for(const k of sides){
    const r=readers[k];Object.assign(r,{guide,show:line,zoom:state.zoom[k],pan:state.pan[k],pos:state.position[k]});r.setLanguage(state.languages?.[k]||k);names[k]=r.languageName;r.layout();
  }
  dirty=false;atSavedPosition=true;
  refresh();closeDrawer();
  if(state.legacy){
    updateSaved("Older session: positions and matches restored");
    say("Only positions, matching points and view settings were carried forward. Your original session file is unchanged.");
  }else{updateSaved("Session restored");say("Restored both positions and their alignment.")}
  if(remember){browserPending=true;clearTimeout(recentTimer);recentTimer=setTimeout(writeHere,420)}
}
function resetPick(k){
  const a=$("#pick-"+k);a.classList.remove("ready");
  $(".filename",a).textContent=pending?pending.files[k].name:"Choose a book or drop it here";
  $(".choose span",a).textContent="Open "+names[k];
}
function showPending(){
  const a=$("#pending");a.hidden=!pending;
  if(pending)a.replaceChildren(document.createTextNode("To restore this session, open the two original files named below."),btn("Cancel",()=>{pending=null;showPending();status()}));
  for(const k of sides)if(!books[k])resetPick(k);
}
function refreshLoad(){
  $("#sample").disabled=loading;$("#open-review").disabled=loading;
  for(const k of sides)$("#pick-"+k).disabled=loading;
}
async function pick(k,file){
  if(!file||loading||active)return;
  loading=true;refreshLoad();status("Opening "+names[k].toLowerCase()+" book…");
  try{
    const book=await openBook(file);
    if(pending&&(pending.files[k].hash!==book.hash||pending.files[k].kind!==book.kind||pending.files[k].count!==book.count)){
      book.destroy();throw Error("This is not the saved "+names[k].toLowerCase()+" book. Choose the exact original or start a new session.");
    }
    books[k]?.destroy();books[k]=book;
    const a=$("#pick-"+k);a.classList.add("ready");$(".filename",a).textContent=file.name;$(".choose span",a).textContent="Change book";
    status("Now open the "+names[across(k)].toLowerCase()+" book.");
    if(books.en&&books.ar)start();
  }catch(e){bd.openErrors++;status(e.message||"Could not open this book.",true)}
  finally{loading=false;refreshLoad()}
}
for(const k of sides){
  const drop=$("#pick-"+k),input=$("#book-"+k);
  input.onchange=()=>{pick(k,input.files[0]);input.value=""};
  drop.onclick=()=>input.click();
  drop.ondragover=e=>{e.preventDefault();drop.classList.add("drag")};
  drop.ondragleave=()=>drop.classList.remove("drag");
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove("drag");pick(k,e.dataTransfer.files[0])};
}
for(const name of ["drop","dragover"])window.addEventListener(name,e=>e.preventDefault());
$("#sample").onclick=async()=>{
  for(const k of sides){books[k]?.destroy();delete books[k];resetPick(k)}
  await pick("en",demoFile("en"));if(books.en)await pick("ar",demoFile("ar"));
};
$("#open-review").onclick=()=>$("#review-file").click();
$("#review-file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file||loading)return;
  loading=true;refreshLoad();
  try{
    if(!file.size||file.size>LIMITS.project)throw Error("Choose a Bayna session file up to 8 MB.");
    const state=validProject(JSON.parse(await file.text()));
    if(active){
      if(!sameFiles(state,books))throw Error("This session belongs to other books. Select New pair, then open it there.");
      if(dirty&&!remember)confirmAction("Open this session?","The current matching points will be replaced. Download this session first if you want to keep it.","Open session",()=>restore(state));
      else restore(state);
    }else{
      pending=state;
      for(const k of sides)if(books[k]&&books[k].hash!==pending.files[k].hash){books[k].destroy();delete books[k]}
      showPending();status();
      if(books.en&&books.ar)start();
    }
  }catch(e){
    const reason=e instanceof SyntaxError?"Choose a valid .bayna.json session file.":e.message;
    if(active)say(reason,true);else status(reason,true);
  }finally{loading=false;refreshLoad()}
};
function start(){
  names.en="English";names.ar="Arabic";document.body.classList.add("reading");
  active=true;focused="en";pins=[];guide=.11;line=true;split=.5;draft=null;alignmentError="";
  linked=reverse=remember=dirty=atSavedPosition=browserPending=false;
  try{browserBaseline=localStorage.getItem(localKey())}catch{browserBaseline=null}
  finder=initialFind();
  $("#guide").value=11;
  const hooks={
    focus:k=>{focused=k},pause:k=>pause(k),aligning:()=>!!draft,moved:sync,changed:()=>changed(),
    language:k=>{speech.stop();names[k]=readers[k].languageName;changed(true);if(drawer==="find")openDrawer("find");else if(drawer==="pins")renderPins();else if(drawer==="contents")renderContents()},
    read:(k,pos)=>startReading(k,pos),pickReading:k=>readingPick===k,pickMode:k=>togglePick(k),
    context:(k,pos,point,x,y)=>readMenu(k,pos,point,x,y),
    contents:k=>{if(drawer==="contents"&&contentsSide===k)closeDrawer(true);else{contentsSide=k;openDrawer("contents")}}
  };
  for(const k of sides)readers[k]=new Reader(k,books[k],hooks);
  reorder();
  document.title="Bayna · Reading";
  refresh();updateSaved();
  if(pending){const state=pending;pending=null;restore(state)}
  else{
    let saved;
    for(const v of [2,1]){
      try{
        if(v===1&&localStorage.getItem(ignoreV1()))continue;
        const raw=localStorage.getItem(localKey(v));
        if(raw){
          const session=validProject(JSON.parse(raw));
          if(sameFiles(session,books)){saved=session;break}
        }
      }catch{}
    }
    if(saved&&sameFiles(saved,books))confirmAction("Resume reading?", "This browser saved your place and "+saved.pins.length+" matching point"+(saved.pins.length===1?"":"s")+" for these exact books.","Resume",()=>{remember=true;restore(saved)});
    else if(sides.some(k=>books[k].kind==="docx"))say("Word files are shown as numbered text parts. Open a PDF if you need the original page layout.");
  }
  if(!modal.open)readers.en.scroll.focus({preventScroll:true});
}
function home(){
  speech.stop();readingPick=null;closeReadMenu();document.body.classList.remove("reading-max");$("#reading-view").setAttribute("aria-pressed","false");$("#reading-view span").textContent="Reading view";names.en="English";names.ar="Arabic";active=false;clearTimeout(recentTimer);closeDrawer();
  for(const k of sides)readers[k].destroy();
  books={};readers={};pending=null;pins=[];draft=null;dirty=false;linked=false;remember=false;
  document.title="Bayna • Translation review";document.body.classList.remove("reading");
  status();showPending();$("#toast").hidden=true;$("#pick-en").focus();
}
$("#new").onclick=async()=>{await writeHere();if(dirty&&!remember)confirmAction("Leave this pair?","Download a session first to keep your place and matches.","Leave without saving",home,true);else home()};
$("#save").onclick=save;

function modeTip(message){
  $("#tip").textContent=message||(draft?"Click the matching line in each book, or scroll it to the guide."
      :linked?"Scroll either book. Align passages to change the match."
      :"Match the current page tops or choose which lines to link.");
}
function refresh(){
  desk.classList.toggle("aligning",!!draft);desk.classList.toggle("linked",linked);
  $("#scroll-actions").hidden=!!draft;$("#align-actions").hidden=!draft;
  $("#mode").textContent=draft?"Choose matching lines":linked?"Linked scrolling":"Separate scrolling";
  const icon=$(".status i");icon.dataset.icon=draft?"line":linked?"link":"unlink";fillIcons($(".status"));
  modeTip(alignmentError);$("#tip").title=alignmentError;
  drawButton("#link",linked?"unlink":"link",linked?"Scroll separately":"Scroll together");
  const starts=books.en.kind===books.ar.kind&&books.en.kind==="pdf"?"Match page tops":"Match starts";
  drawButton("#starts","top",starts);drawButton("#align-starts","top",starts);
  $("#pin-count").textContent=pins.length;$("#pin-count").hidden=!pins.length;
  $("#show-line").setAttribute("aria-pressed",line||!!draft);$("#show-line").disabled=!!draft;
}
function sync(side,pos,fromSpeech=false){
  if(!active)return;
  if(!fromSpeech&&speech.active)speech.stop();
  focused=side;
  if(draft&&alignmentError){alignmentError="";modeTip()}
  if(linked){
    const other=across(side),mapped=mapPosition(pos,side,pins);
    readers[other].move(mapped,false);
    modeTip(mapped<-.001?names[other]+" is at the start.":mapped>=books[other].count?names[other]+" is at the end.":"");
  }
  changed();
}
function pause(side){
  if(!linked)return;
  linked=false;refresh();changed();
  if(side)modeTip("Moved "+names[side]+" only. Scroll together when the lines match.");
}
function go(p){
  speech.stop();draft=null;
  for(const k of sides)readers[k].move(p[k],false);
  linked=true;alignmentError="";refresh();applyGuide(false);changed();
  if(innerWidth<=1080)closeDrawer(true);
}
function relayoutGuides(){
  for(const k of sides){
    const r=readers[k];r.guide=document.body.classList.contains("reading-max")?Math.min(guide,.035):guide;r.show=line||!!draft;r.layout();
  }
  $("#show-line").setAttribute("aria-pressed",line||!!draft);
}
function applyGuide(mark=true){
  relayoutGuides();
  if(mark)changed();
}
function beginAlign(focusReader=true){
  if(draft)return;
  speech.stop();clearPick();
  draft={before:positions(),linked};
  linked=false;alignmentError="";refresh();applyGuide(false);
  if(focusReader)readers[focused].scroll.focus({preventScroll:true});
}
function finishAlign(point,notify=true){
  draft=null;linked=true;alignmentError="";
  refresh();applyGuide(false);
  if(notify)say("Linked at "+compactCoords(point));
}
function cancelAlign(){
  if(!draft)return;
  const {before,linked:wasLinked}=draft;
  draft=null;linked=wasLinked;alignmentError="";
  for(const k of sides)readers[k].move(before[k],false);
  refresh();applyGuide(false);$("#align").focus();
}
function addMatch(p,replace=null,label=null,after=null){
  try{
    if(!replace&&pins.length>=LIMITS.marks)throw Error("This session already has 2,000 matching points. Remove an unused one in Alignment.");
    const item={...p,label:label?.trim()||replace?.label||""};
    pins=ordered([...pins.filter(a=>a!==replace),item]);
    finishAlign(item);changed(true);if(drawer==="pins")renderPins();
    if(after)after();else readers[focused].scroll.focus({preventScroll:true});
    return true;
  }catch(e){
    alignmentError=e.message;
    if(modal.open){
      let err=$(".error",body);
      if(!err){err=para("","error");body.append(err)}
      err.textContent=e.message;
    }else{
      modeTip(e.message);$("#tip").title=e.message;say(e.message,true);
    }
    return false;
  }
}
function linkHere(explicit=false){
  const here=positions(),closeEnough=(x,y)=>Math.abs(x-y)<.0015;
  const pair=pins.find(p=>closeEnough(p.en,here.en)&&closeEnough(p.ar,here.ar));
  if(pair){
    for(const k of sides)readers[k].move(pair[k],false);
    finishAlign(pair,false);changed();return;
  }
  if(!explicit&&pins.length&&closeEnough(mapPosition(here.en,"en",pins),here.ar)){
    finishAlign(here,false);changed();return;
  }
  const repeated=pins.find(p=>sides.some(k=>closeEnough(p[k],here[k])));
  if(repeated){
    confirmAction("Update this match?","One book is still at an existing matching point. Replace "+coords(repeated)+" with "+coords(here)+"?","Update match",()=>addMatch(here,repeated));
    return;
  }
  addMatch(here);
}
function pageStarts(){
  if(!draft)beginAlign(false);
  for(const k of sides)readers[k].move(Math.floor(readers[k].pos),false);
  linkHere(true);
}
$("#starts").onclick=$("#align-starts").onclick=pageStarts;
$("#align").onclick=()=>beginAlign();
$("#cancel-align").onclick=cancelAlign;
$("#apply").onclick=()=>linkHere(true);
function toggle(){if(linked)pause();else linkHere(!!draft)}
$("#link").onclick=toggle;
function editPin(p){
  show("Edit matching point");
  const field=elem("input");field.maxLength=120;field.placeholder="E.g. Chapter 3";field.dir="auto";field.value=p.label||"";
  const label=elem("label","Name (optional)");label.append(field);
  const commit=()=>{p.label=field.value.trim();changed(true);renderPins();close()};
  body.append(para(coords(p)),label,para("Current positions: "+coords(positions())),
    btn("Use current positions",()=>addMatch(positions(),p,field.value,close)),
    row(btn("Cancel",close),btn("Save name",commit,"primary")));
  field.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();commit()}};field.focus();
}
$("#guide").oninput=e=>{guide=Number(e.target.value)/100;line=true;applyGuide()};
$("#show-line").onclick=()=>{if(!draft){line=!line;applyGuide()}};
function setSplit(value){
  split=clip(Math.round(value*1000)/1000,.28,.72);
  pair.style.setProperty("--first",split+"fr");pair.style.setProperty("--second",(1-split)+"fr");
  splitter.setAttribute("aria-valuenow",Math.round(split*100));
  const primary=names[reverse?"ar":"en"];
  splitter.setAttribute("aria-valuetext",primary+" "+Math.round(split*100)+" percent");
}
const stacked=matchMedia("(max-width:620px)");
function setOrientation(){splitter.setAttribute("aria-orientation",stacked.matches?"horizontal":"vertical")}
stacked.addEventListener("change",setOrientation);setOrientation();
function reorder(){
  const first=reverse?"ar":"en", second=across(first);
  pair.replaceChildren(readers[first].node,splitter,readers[second].node);
  splitter.setAttribute("aria-controls","reader-"+first);setSplit(split);
}
$("#swap").onclick=()=>{reverse=!reverse;reorder();changed()};
let mouse=null,dragFrame=0,dragRatio=.5;
function moveDivider(e){
  const box=pair.getBoundingClientRect();
  return stacked.matches?(e.clientY-box.top)/box.height:(e.clientX-box.left)/box.width;
}
splitter.onpointerdown=e=>{
  if(e.button!==0)return;
  mouse=e.pointerId;dragRatio=split;
  splitter.setPointerCapture(mouse);splitter.classList.add("drag");$("#workspace").classList.add("resizing");
  splitter.focus({preventScroll:true});e.preventDefault();
};
splitter.onpointermove=e=>{
  if(e.pointerId!==mouse)return;
  dragRatio=moveDivider(e);
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;setSplit(dragRatio)});
};
function stopDrag(e){
  if(e.pointerId!==mouse)return;
  if(e.type==="pointerup")dragRatio=moveDivider(e);
  mouse=null;cancelAnimationFrame(dragFrame);dragFrame=0;setSplit(dragRatio);
  splitter.classList.remove("drag");$("#workspace").classList.remove("resizing");changed();
}
splitter.onpointerup=splitter.onpointercancel=splitter.onlostpointercapture=stopDrag;
splitter.ondblclick=()=>{setSplit(.5);changed()};
splitter.onkeydown=e=>{
  const dir=stacked.matches?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"];
  const map={[dir[0]]:split-(e.shiftKey ? .1 : .025),[dir[1]]:split+(e.shiftKey?.1:.025),Home:.28,End:.72,Enter:.5};
  if(Object.hasOwn(map,e.key)){e.preventDefault();setSplit(map[e.key]);changed()}
};
$("#focus").onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{say("Use F11 for full screen in this browser.")}
};
function closeDrawer(refocus=false){
  searchSeq++;contentsEpoch++;
  const closed=drawer;
  if(finder.running){bd.stopped++;finder.running=false;finder.summary="Stopped. Matches found so far are still shown."}
  drawer="";$("#drawer").hidden=true;panel.replaceChildren();
  for(const id of ["find","pins","session"])$("#"+id).setAttribute("aria-pressed","false");
  if(active)for(const k of sides)readers[k].$('[data-do="contents"]').setAttribute("aria-pressed","false");
  if(refocus&&active&&closed)readers[focused].scroll.focus({preventScroll:true});
}
$("#close-drawer").onclick=()=>closeDrawer(true);
function openDrawer(name){
  closeDrawer();$("#drawer").hidden=false;drawer=name;
  if(name==="contents")readers[contentsSide].$('[data-do="contents"]').setAttribute("aria-pressed","true");
  else $("#"+name).setAttribute("aria-pressed","true");
  $("#drawer-title").textContent=({pins:"Alignment",find:"Find passages",contents:"Contents",session:"Session options"})[name];
  ({pins:renderPins,find:renderSearch,contents:renderContents,session:renderSession})[name]();
  if(!["find","contents"].includes(name))$("#close-drawer").focus();
}
for(const id of ["find","pins","session"])$("#"+id).onclick=()=>drawer===id?closeDrawer(true):openDrawer(id);
function renderPins(){
  panel.replaceChildren();
  panel.append(para("A matching point connects the two positions at the guides. Add another when the books drift apart. Between them, Bayna follows their relative progress."),
    row(btn("Align passages",()=>{if(innerWidth<=1080)closeDrawer();beginAlign()},"primary"),
        btn("Match starts",pageStarts)));
  if(!pins.length){panel.append(para("No matching points yet. Try lining up the first sentence of a chapter."));return}
  const list=elem("div");
  for(const [i,p] of pins.entries()){
    const block=elem("div",undefined,"record");
    const jump=btn("",()=>go(p));
    const title=elem("span",p.label||"Match "+(i+1));title.dir="auto";
    jump.append(title,elem("span",coords(p),"fine"));
    block.append(jump,row(btn("Edit",()=>editPin(p)),btn("Remove",()=>{
      pins=pins.filter(x=>x!==p);linked=false;alignmentError="";changed(true);refresh();renderPins();
    },"danger")));list.append(block);
  }
  panel.append(list,btn("Clear alignment",()=>confirmAction("Clear alignment?","The saved matching points will be removed. Both books stay where they are.","Clear matches",()=>{
    pins=[];linked=false;alignmentError="";refresh();renderPins();changed(true);
  },true),"danger"));
}

function jumpOne(k,pos){
  speech.stop();pause(k);readers[k].move(pos);
  if(innerWidth<=1080)closeDrawer(true);
}
function renderContents(){
  const chosen=contentsSide,book=books[chosen],epoch=++contentsEpoch;
  panel.replaceChildren();
  const sidesRow=row(...sides.map(k=>{
    const b=btn(names[k],()=>{
      if(k===contentsSide)return;
      readers[contentsSide].$('[data-do="contents"]').setAttribute("aria-pressed","false");
      contentsSide=k;readers[k].$('[data-do="contents"]').setAttribute("aria-pressed","true");renderContents();
    });
    b.setAttribute("aria-pressed",String(chosen===k));return b;
  }));
  sidesRow.classList.add("contents-filters");sidesRow.setAttribute("aria-label","Choose a book");
  const heading=para(book.pdf?"Embedded PDF bookmarks.":"Headings in the Word text view.");
  const field=elem("input");field.type="search";field.placeholder="Filter titles";field.dir="auto";field.setAttribute("aria-label","Filter contents");
  const counter=para("Reading contents…");counter.setAttribute("role","status");
  const list=elem("div",undefined,"contents-list");field.disabled=true;
  panel.append(sidesRow,heading,field,counter,list);$(".contents-filters button[aria-pressed=true]",panel).focus();
  contentsOf(book).then(entries=>{
    if(epoch!==contentsEpoch||drawer!=="contents")return;
    if(!entries.length){
      counter.textContent=book.pdf?"This file has no internal PDF bookmarks. Use the page box or Find to jump.":"No Word heading styles were found. Use the part box or Find to jump.";
      field.hidden=true;return;
    }
    field.disabled=false;
    const showMatches=()=>{
      const q=normalize(field.value);
      list.replaceChildren();
      const found=q?entries.filter(o=>normalize(o.title).includes(q)):entries;
      counter.textContent=found.length===0?"No matching titles.":found.length>200?"Showing 200 of "+found.length+" titles. Narrow with Filter titles.":found.length+" "+(found.length===1?"title":"titles")+".";
      for(const e of found.slice(0,200)){
        const record=elem("div",undefined,"record contents-row");
        if(/^[^\p{L}]*\p{Script=Arabic}/u.test(e.title))record.lang="ar";
        const jump=btn("",async()=>{
          const ticket=++outlineJump;
          try{
            const pos=await contentsPosition(book,e);
            if(epoch!==contentsEpoch||outlineJump!==ticket)return;
            for(const el of $$('.record[aria-current="true"]',list))el.removeAttribute("aria-current");
            record.setAttribute("aria-current","true");
            jumpOne(chosen,pos);
          }catch(e){if(epoch===contentsEpoch&&outlineJump===ticket)say(e.message,true)}
        });
        const name=elem("bdi",e.title);name.dir="auto";
        jump.style.paddingInlineStart=Math.min(5,e.depth)*9+6+"px";jump.append(name);
        if(e.pos!==undefined)jump.append(elem("span",address(e.pos,book),"fine"));
        record.append(jump);list.append(record);
      }
    };
    field.oninput=showMatches;showMatches();
  }).catch(()=>{if(epoch===contentsEpoch){counter.textContent="The contents of this file could not be read.";field.hidden=true}});
}
let outlineJump=0;
function renderSearch(){
  const fields={};
  for(const k of sides){
    const field=elem("input");field.type="search";field.dir="auto";field.lang=readers[k].language;field.dataset.side=k;
    field.placeholder=readers[k].language==="ar"?"كلمة أو عبارة":"Word or phrase";
    field.maxLength=180;field.spellcheck=false;field.autocomplete="off";field.value=finder.queries[k];
    const label=elem("label","Find in "+names[k],"field-label");label.append(field);panel.append(label);
    field.oninput=()=>{finder.queries[k]=field.value};
    field.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();runSearch()}};
    fields[k]=field;
  }
  const message=para(finder.summary,"search-status");message.setAttribute("role","status");message.hidden=!finder.summary;
  const sections={},headings={},groups={};
  const run=btn("Search",runSearch,"primary");
  const stop=btn("Stop",()=>{
    searchSeq++;bd.stopped++;finder.running=false;stop.hidden=true;
    finder.summary="Stopped. Matches found so far are still shown.";statusHere();
  });
  stop.hidden=true;
  panel.append(row(run,stop),para("Use a different phrase for each book, or leave one blank. Opening a match moves only that book."),message);
  for(const k of sides){
    const group=elem("div",undefined,"result-group");const heading=elem("h3",names[k],"result-label");
    const section=elem("div");group.append(heading,section);
    sections[k]=section;headings[k]=heading;groups[k]=group;panel.append(group);
  }
  function appendHit(hit){
    const k=hit.side,section=sections[k];
    const record=elem("div",undefined,"record");
    if(finder.picked[k]===hit)record.setAttribute("aria-current","true");
    const jump=btn("",()=>{
      readers[k].hitAt(hit);
      finder.picked[k]=hit;
      for(const other of $$('.record[aria-current="true"]',section))other.removeAttribute("aria-current");
      record.setAttribute("aria-current","true");
      jumpOne(k,hit.pos);
    });
    const excerpt=elem("span",hit.excerpt,"desc");excerpt.dir=/^[^\p{L}]*\p{Script=Arabic}/u.test(hit.excerpt)?"rtl":"auto";
    jump.append(elem("span",address(hit.pos,books[k])),excerpt);record.append(jump);section.append(record);
  }
  function statusHere(){
    message.textContent=finder.summary;message.hidden=!finder.summary;
    for(const k of sides){
      const q=finder.last[k];
      headings[k].textContent=names[k]+(q?" · "+finder.hits[k].length:"");
      headings[k].title=q;groups[k].hidden=!q;
    }
  }
  for(const k of sides)for(const hit of finder.hits[k])appendHit(hit);
  statusHere();fields[focused].focus();
  async function runSearch(){
    const query={};for(const k of sides)query[k]=normalize(fields[k].value);
    const chosen=sides.filter(k=>query[k]);
    const seq=++searchSeq;
    finder.summary="";finder.hits={en:[],ar:[]};finder.picked={en:null,ar:null};finder.last=query;
    for(const k of sides){sections[k].replaceChildren();readers[k].hitAt(null)}
    if(!chosen.length){finder.summary="Enter a word or phrase in either book.";statusHere();stop.hidden=true;finder.running=false;return}
    const size=chosen.reduce((sum,k)=>sum+books[k].count,0),meta={};
    for(const k of chosen)meta[k]={scanned:0,blank:0,failed:0};
    const maxPage=Math.max(...chosen.map(k=>books[k].count)), maxHits=200;
    let scanned=0;
    bd.started++;bd.from=performance.now();finder.running=true;finder.summary="Searching…";stop.hidden=false;statusHere();
    for(let i=0;i<maxPage;i++){
      if(seq!==searchSeq||!active)return;
      if(chosen.every(k=>i>=books[k].count||finder.hits[k].length>=maxHits))break;
      for(const k of chosen){
        if(seq!==searchSeq||!active)return;
        if(i>=books[k].count||finder.hits[k].length>=maxHits)continue;
        try{
          const result=await readers[k].find(i,query[k],maxHits-finder.hits[k].length);
          if(seq!==searchSeq||!active)return;
          meta[k].blank+=result.blank;bd.blank+=result.blank;
          for(const hit of result.hits){finder.hits[k].push(hit);appendHit(hit)}
        }catch{if(seq!==searchSeq||!active)return;meta[k].failed++;bd.errors++}
        meta[k].scanned++;scanned++;bd.pagesScanned++;
        if(scanned%8===0){
          finder.summary="Searching "+scanned+" of "+size+" pages or parts…";statusHere();
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
    }
    if(seq!==searchSeq)return;
    finder.running=false;bd.complete++;bd.lastMs=Math.round(performance.now()-bd.from);stop.hidden=true;
    finder.summary=chosen.map(k=>{
      const count=finder.hits[k].length,m=meta[k];
      return names[k]+": "+(count>=maxHits?"first "+count:count)+" "+(count===1?"match":"matches")+(m.blank?" · "+m.blank+" page"+(m.blank===1?"":"s")+" without text":"")+(m.failed?" · "+m.failed+" unreadable":"")+".";
    }).join(" ");statusHere();
  }
}
function renderSession(){
  panel.replaceChildren();
  panel.append(btn("Download session",save,"primary"),btn("Open saved session",()=>$("#review-file").click()),
    para("A session file holds matching points, positions and view settings. It contains no book text. Reopen it with the same two originals."));
  const rememberControl=elem("input");rememberControl.type="checkbox";rememberControl.checked=remember;
  const label=elem("label");label.append(rememberControl,document.createTextNode(" Remember this pair on this device"));
  rememberControl.onchange=()=>{
    remember=rememberControl.checked;
    if(remember){browserPending=true;writeHere()}
    else clearBrowserCopy(false)
  };
  panel.append(label,para("Turn off Remember to remove this saved copy. Download a session to move it to another browser."),
    btn("Forget browser copy",()=>confirmAction("Forget this browser copy?","Download a session first if you want to keep your place and matches.","Forget",()=>clearBrowserCopy(true),true),"danger"));
}
function help(){
  show("Using Bayna",true);
  body.append(para("Choose a language in either book. Read here starts at the guide; choose a line or right-click text to start elsewhere. Only local system voices are used. Highlighting follows the extracted line or paragraph when speech progress is reported."),para("Find match looks for matching numbered references, or compares a nearby passage using Chrome’s on-device translation when supported. You review each suggestion before linking. Manual alignment remains available."));
  body.append(para("Open an Arabic original and its English translation. PDF shows the real pages; DOCX shows reflowed text in numbered parts."),
    para("Choose Align passages. Click a line in each book to bring it to the guide, or scroll until the lines meet it. Link these lines to move both books together, or Match page tops to link the starts of the current pages."),
    para("Choose Scroll separately, nudge one book or Alt-scroll whenever the passages drift. Add another matching point farther on. Alignment lets you return to, rename or replace a match. Confirmed pins support scrolling between them; positions between pins are approximate."),
    para("Find lets you search different words in each language. Opening a search result or an item in Contents moves that book only, so it won’t undo the placement of the other passage."),
    para("Drag the centre divider to give one side more space. Double-click it to centre. Download a session to keep your place and matching points. Next time, open the session and choose the same two books."),
    elem("h3","Keyboard and mouse"));
  const dl=elem("dl");
  for(const [key,val] of [
    ["A / L","Align passages / switch how books scroll"],["Shift + click","Bring the selected line to the guide"],
    ["Alt + wheel or arrows","Move only the focused book, with the pointer over it for wheel"],
    ["Ctrl + wheel","Zoom the book under the pointer"],["Ctrl + F / Ctrl + S","Find passages / download the session"],
    ["Divider + arrow keys","Resize the panes; Enter to centre"],["Esc / ?","Close side panel or cancel aligning / help"]
  ])dl.append(elem("dt",key),elem("dd",val));
  body.append(dl,elem("h3","File support"),
    para("PDF: up to 256 MB and 5,000 pages. The page box uses physical pages. Search needs an embedded text layer, and Arabic words may be stored out of order. Scans are viewable without OCR. Password protection and interactive PDF actions are not supported."),
    para("DOCX: up to 64 MB and 24 MB of text XML. The app reads text, headings and available footnotes and endnotes; original page breaks, images, and other formatting may differ. Open PDFs to compare the printed layout."),
    para("Bayna does not assess translation quality or modify the books; a suggested match is not proof of a correct translation. Open only trusted documents."),
    para("Bayna 1.2.0"));
  body.append(btn("Copy diagnostics",copyDiagnostics));
  const disclosure=elem("details");disclosure.append(elem("summary","Open-source notices"),elem("pre",notices()));body.append(disclosure);
}
$("#help").onclick=help;
window.addEventListener("keydown",e=>{
  if(modal.open||e.defaultPrevented||e.isComposing)return;
  const input=e.target.matches("input,textarea,select,[contenteditable]");
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
  if(active&&mod&&key==="s"){e.preventDefault();save();return}
  if(active&&mod&&key==="f"){e.preventDefault();if(drawer==="find")$("input[data-side="+focused+"]",panel).select();else openDrawer("find");return}
  if(active&&key==="escape"){
    if(!$("#read-menu").hidden){closeReadMenu();e.preventDefault();return}
    if(readingPick){clearPick();e.preventDefault();return}
    if(speech.active){speech.stop();e.preventDefault();return}
    if(drawer){e.preventDefault();closeDrawer(true);return}
    if(draft){e.preventDefault();cancelAlign();return}
  }
  if(input||mod||e.altKey||e.repeat)return;
  if(key==="?"){e.preventDefault();help();return}
  if(!active)return;
  if(draft&&key==="enter"&&e.target.matches(".scroller")){e.preventDefault();linkHere(true);return}
  const cmd={a:()=>beginAlign(),l:toggle}[key];if(cmd){e.preventDefault();cmd()}
});


// One local read-out at a time, whichever book the user chooses.
let readingPick=null,menuPoint=null,lastSpeechLabel="",matchEpoch=0;
const speech=new SpeechReader({
 notice:say,
 position:(r,pos)=>{if(!active)return;r.move(pos,false);sync(r.side,pos,true)},
 state:(state,message)=>{
  const bar=$("#speechbar");
  bar.hidden=!state;
  if(!state){lastSpeechLabel="";if(message)say(message);return}
  const text=state.reader.languageName+" · "+address(state.mark?.pos??state.pos,state.reader.book)+" · "+message;
  if(lastSpeechLabel!==text){$("#speech-status").textContent=text;lastSpeechLabel=text}
  $("#speech-pause").textContent=message==="Paused"?"Resume":"Pause";
 }
});
$("#speech-stop").onclick=()=>speech.stop();
$("#speech-pause").onclick=()=>speech.pause();
$("#speech-rate").onchange=e=>{
 const old=speech.current;speech.setRate(e.target.value);
 if(old?.mark)speech.start(old.reader,old.mark.pos,{index:old.mark.index,row:old.mark.row,offset:old.mark.charOffset});
};
function clearPick(){
 readingPick=null;
 if(active)for(const k of sides){readers[k].node.classList.remove("pick-reading");readers[k].$('[data-do="read-pick"]').setAttribute("aria-pressed","false")}
}
function togglePick(k){
 const old=readingPick;clearPick();if(old===k)return;
 if(draft)cancelAlign();speech.stop();readingPick=k;readers[k].node.classList.add("pick-reading");
 readers[k].$('[data-do="read-pick"]').setAttribute("aria-pressed","true");
 say("Click a line in this book to start reading.");
}
function startReading(k,pos,offset=null){
 if(!active)return;
 if(draft)cancelAlign();
 clearPick();closeReadMenu();focused=k;
 bd.readStarts++;speech.start(readers[k],pos,offset);
}
function closeReadMenu(){$("#read-menu").hidden=true;menuPoint=null}
function readMenu(k,pos,offset,x,y){
 const m=$("#read-menu");menuPoint={k,pos,offset};m.hidden=false;
 m.style.left=Math.max(3,Math.min(x,innerWidth-m.offsetWidth-6))+"px";
 m.style.top=Math.max(3,Math.min(y,innerHeight-m.offsetHeight-6))+"px";
}
$("#read-from").onclick=()=>{const p=menuPoint;if(p)startReading(p.k,p.pos,p.offset)};
$("#match-from").onclick=()=>{const p=menuPoint;closeReadMenu();if(p)openMatching(p.k,p.pos)};
document.addEventListener("pointerdown",e=>{if(!e.target.closest("#read-menu")&&!$("#read-menu").hidden)closeReadMenu()});
addEventListener("pagehide",()=>{speech.stop();matchEpoch++});
$("#reading-view").onclick=async()=>{
 const on=document.body.classList.toggle("reading-max");closeDrawer();relayoutGuides();
 $("#reading-view").setAttribute("aria-pressed",String(on));
 $("#reading-view span").textContent=on?"Exit reading view":"Reading view";
 $("#reading-view").setAttribute("aria-label",on?"Exit reading view":"Maximise both books");
 try{if(on&&!document.fullscreenElement)await document.documentElement.requestFullscreen();else if(!on&&document.fullscreenElement)await document.exitFullscreen()}catch{}
};
document.addEventListener("fullscreenchange",()=>{
 if(!document.fullscreenElement&&document.body.classList.contains("reading-max")){
   document.body.classList.remove("reading-max");if(active)relayoutGuides();$("#reading-view").setAttribute("aria-pressed","false");$("#reading-view span").textContent="Reading view";$("#reading-view").setAttribute("aria-label","Maximise both books");
 }
});
$("#match").onclick=()=>openMatching(focused,readers[focused].pos);
modal.addEventListener("close",()=>matchEpoch++);
function openMatching(k,pos){
 if(!active)return;clearPick();speech.stop();if(draft)cancelAlign();
 show("Find matching passage",true);
 const other=across(k),start=readers[k],target=readers[other];
 const msg=para("Choose what to compare. Suggestions leave your existing matches unchanged.");
 msg.setAttribute("role","status");
 if(start.language!==target.language)msg.textContent="Meaning search uses a browser model on your device; the first use may require a language pack. Suggestions need review."
 const results=elem("div",undefined,"match-results");
 let running=false,abort=null;
 const nearby=btn("Find nearby by meaning",()=>findNearby(),"primary");
 const references=btn("Find numbered references",()=>findRefs());
 nearby.title="Uses only local translation. On the first use, Chrome may need to download a language pack.";
 const stop=btn("Stop",()=>{matchEpoch++;abort?.abort();running=false;msg.textContent="Stopped. No matches changed.";setBusy(false)});
 stop.hidden=true;
 body.append(para(start.languageName+" → "+target.languageName+" · "+address(pos,start.book)),row(nearby,references,stop),msg,results);
 function setBusy(on){running=on;nearby.disabled=references.disabled=on;stop.hidden=!on}
 function pretty(label){const parts=label.split(":");return parts[0]==="ref"?"Reference "+parts.slice(1).join(":"):(parts[0][0].toUpperCase()+parts[0].slice(1)+" "+parts[1])}
 function pairLine(item,selected=null){
  const p={en:item.en,ar:item.ar,label:item.label?pretty(item.label):""};
  const card=elem("div",undefined,"record");bd.matchSuggestions++;
  card.append(para(item.source==="reference"?"Same numbered reference: "+p.label:"Nearby passage suggestion", "pill"));
  if(selected){const box=elem("input");box.type="checkbox";box.className="reference-select";box.setAttribute("aria-label","Select "+p.label);
    const label=elem("label");label.append(box,document.createTextNode(" Include this match"));card.append(label);
    selected.push({point:p,box});
  }
  const cols=elem("div",undefined,"match-columns");
  for(const key of sides){
   const q=elem("p",item[key+"Text"]||"", "match-preview");q.dir="auto";q.lang=readers[key].language;
   const cell=elem("div");cell.append(elem("strong",names[key]+" · "+address(p[key],books[key])),q);cols.append(cell);
  }
  card.append(cols);
  card.append(btn("Link these passages",()=>{
    close();speech.stop();
    const before=positions();for(const key of sides)readers[key].move(p[key],false);
    if(!addMatch({en:p.en,ar:p.ar},null,p.label)){
      for(const key of sides)readers[key].move(before[key],false);
      say("This suggestion crosses an existing match. Remove or update that match first.",true)
    }
  },"primary"));
  results.append(card);
 }
 function bounded(promise,ms,signal,message){
  return new Promise((resolve,reject)=>{
   let done=false;const finish=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener("abort",cancel);fn(value)};
   const cancel=()=>finish(reject,Error("Matching stopped"));
   const timer=setTimeout(()=>finish(reject,Error(message)),ms);
   if(signal?.aborted){cancel();return}
   signal?.addEventListener("abort",cancel,{once:true});
   Promise.resolve(promise).then(v=>finish(resolve,v),e=>finish(reject,e));
  });
 }
 async function findNearby(){
  if(running)return;
  const epoch=++matchEpoch;bd.matchAttempts++;setBusy(true);results.replaceChildren();
  const controller=new AbortController();abort=controller;const signal=controller.signal;let translator;
  const onClose=()=>controller.abort();modal.addEventListener("close",onClose,{once:true});
  try{
   // The native browser model can be downloaded only in response to this click.
   // Never send document text to a remote service or make a network request.
   if(start.language!==target.language){
    if(!("Translator" in globalThis))throw Error("On-device translation is unavailable in this browser. Try numbered references or align manually.");
    const opts={sourceLanguage:start.language,targetLanguage:target.language};
    if(await bounded(globalThis.Translator.availability(opts),8000,signal,"The local model is not responding. Try numbered references or manual alignment.")==="unavailable")throw Error("This device cannot prepare that local language pair. Try numbered references or manual alignment.");
    if(epoch!==matchEpoch)return;
    msg.textContent="Preparing the browser’s on-device language model…";
    const creation=globalThis.Translator.create({...opts,signal,monitor(m){m.addEventListener("downloadprogress",e=>{if(epoch===matchEpoch)msg.textContent="Preparing local language model · "+Math.round(e.loaded*100)+"%"})}});
    creation.then(t=>{if(signal.aborted)t.destroy?.()}).catch(()=>{});
    translator=await bounded(creation,90000,signal,"The browser did not finish preparing the local language model. Try again when ready.");
   }
   if(epoch!==matchEpoch)return;
   msg.textContent="Comparing nearby text…";
   const index=Math.floor(pos),{units}=await start.indexedPage(index);
   const sourceBlocks=blocks(units,index).filter(x=>x.text.trim().length>=30);
   if(!sourceBlocks.length)throw Error("This page has no readable text.");
   const source=[...sourceBlocks].reverse().find(x=>x.pos<=pos+.012)||sourceBlocks[0];
   let query=source.text;
   if(translator){
     if(translator.measureInputUsage&&Number.isFinite(translator.inputQuota)&&await bounded(translator.measureInputUsage(query),8000,signal,"Could not measure passage.")>translator.inputQuota)throw Error("The passage is too long for the local model. Select a shorter nearby passage.");
     query=await bounded(translator.translate(query,{signal}),20000,signal,"Local translation timed out. Try a shorter passage.");
   }
   if(epoch!==matchEpoch)return;
   const centers=new Set([Math.floor(target.pos),Math.floor(mapPosition(pos,k,pins)),Math.floor(pos/start.book.count*target.book.count)]);
   const pages=new Set();for(const c of centers)for(let off=-2;off<=2;off++){const n=c+off;if(n>=0&&n<target.book.count)pages.add(n)}
   const candidates=[];
   for(const p of pages){
     if(epoch!==matchEpoch)return;
     const data=await target.indexedPage(p);candidates.push(...blocks(data.units,p));
   }
   const hit=bestMatch(query,candidates);
   if(epoch!==matchEpoch)return;
   if(!hit){msg.textContent="No clear nearby match found. Move the other book closer, try numbered references, or align the lines yourself.";return}
   const item={label:"",source:"meaning",[k]:source.pos,[other]:hit.pos,[k+"Text"]:source.text,[other+"Text"]:hit.text};
   msg.textContent="Compare these excerpts before linking. Different wording or editions can still lead to a wrong suggestion.";
   pairLine(item);
  }catch(e){if(epoch===matchEpoch)msg.textContent=e.message||"Matching unavailable."}
  finally{controller.abort();modal.removeEventListener("close",onClose);try{translator?.destroy()}catch{}if(epoch===matchEpoch)setBusy(false)}
 }
 async function findRefs(){
  if(running)return;
  const epoch=++matchEpoch;bd.matchAttempts++;setBusy(true);results.replaceChildren();const maps={en:new Map(),ar:new Map()};
  const total=books.en.count+books.ar.count;let scanned=0;
  try{
   for(const key of sides){
    const r=readers[key],map=maps[key];for(let i=0;i<r.book.count;i++){
      if(epoch!==matchEpoch)return;
      try{
       const {units}=await r.indexedPage(i);
       for(let j=0;j<units.length;j++){
        const line=units[j],refs=refsIn(line.text);
        for(const ref of refs)if(map.has(ref)||map.size<2500)addReference(map,ref,{pos:i+line.y,text:units.slice(j,j+3).map(u=>u.text).join(" ").slice(0,600)});
       }
      }catch{}
      scanned++;
      if(scanned%12===0){msg.textContent="Checking "+scanned+" of "+total+" pages or parts…";await new Promise(r=>setTimeout(r,0))}
    }
   }
   if(epoch!==matchEpoch)return;
   const all=referencePairs(maps.en,maps.ar),proposed=all.slice(0,100);
   const cap=maps.en.size>=2500||maps.ar.size>=2500?" Reference scan reached its bounded index limit.":"";
   msg.textContent=(proposed.length?(all.length>100?"Showing first "+proposed.length+" of "+all.length:proposed.length)+" possible matches. Shared numbers alone do not prove that the text corresponds. Review the passages.":"No unique, consistently ordered matching reference found. Align manually or try nearby meaning.")+cap;
   const selected=[];
   if(proposed.length){
    results.append(row(btn("Select all shown",()=>{for(const item of selected)item.box.checked=true}),btn("Link selected",()=>{
      const picked=selected.filter(x=>x.box.checked).map(x=>x.point);
      if(!picked.length){msg.textContent="Select the matching passages first.";return}
      try{
       const additions=picked.filter(p=>!pins.some(q=>Math.abs(q.en-p.en)<.001&&Math.abs(q.ar-p.ar)<.001));
       if(pins.length+additions.length>LIMITS.marks)throw Error("This session cannot hold that many matches.");
       const merged=ordered([...pins,...additions]);
       pins=merged;const first=picked[0];close();go(first);changed(true);
       say("Linked "+picked.length+" reviewed passages.");
      }catch(e){msg.textContent=e.message||"These matches could not be linked."}
    },"primary")));
   }
   for(const item of proposed)pairLine(item,selected);
  }catch(e){if(epoch===matchEpoch)msg.textContent="Could not complete reference comparison."}
  finally{if(epoch===matchEpoch)setBusy(false)}
 }
}

async function copyDiagnostics(){
 const side=k=>({format:books[k]?.kind||"none",pagesOrParts:books[k]?.count||0,matches:finder.hits[k]?.length||0,language:readers[k]?.language||k});
 const report="Bayna 1.2.0 · diagnostics 2\n"+JSON.stringify({openErrors:bd.openErrors,reading:active,linked,aligning:!!draft,matchingPoints:pins.length,remember,english:side("en"),arabic:side("ar"),search:{started:bd.started,stopped:bd.stopped,complete:bd.complete,running:finder.running,pagesScanned:bd.pagesScanned,withoutText:bd.blank,unreadable:bd.errors,lastMs:bd.lastMs},speech:{attempts:bd.readStarts,active:speech.active},matching:{attempts:bd.matchAttempts,suggestions:bd.matchSuggestions},uiErrors:bd.uiErrors},null,1);
 try{await Promise.race([navigator.clipboard.writeText(report),new Promise((_,reject)=>setTimeout(reject,1000))]);say("Diagnostics copied");return}catch{}
 const dlg=document.createElement("dialog"),box=elem("textarea");box.readOnly=true;box.rows=14;box.dir="ltr";box.setAttribute("aria-label","Diagnostics");box.value=report;
 dlg.append(box,btn("Close",()=>dlg.close()));dlg.onclose=()=>dlg.remove();document.body.append(dlg);dlg.showModal();box.select();
}
