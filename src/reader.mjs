import {getDocument,GlobalWorkerOptions,TextLayer,AnnotationMode} from "pdfjs-dist/build/pdf.mjs";
import {clip,metrics,toPosition,toY,pageAt,LIMITS,assertSize,normalize,numericEntry} from "./model.mjs";
import {docxToFlow} from "./docx.mjs";
import {LANGUAGES} from "./matching.mjs";
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const $=(s,root=document)=>root.querySelector(s);
export const demoFile=k=>new File([bytes(BAYNA_RESOURCES.demo[k])],k==="en"?"Reading with care.pdf":"القراءة المتأنية.pdf",{type:"application/pdf"});
export const notices=()=>BAYNA_RESOURCES.licenses;
let workerURL;
class LocalAssets{
  async fetch({kind,filename}){
    const dict=BAYNA_RESOURCES.binary[kind];
    if(!dict||!Object.hasOwn(dict,filename))throw Error("Unsupported PDF resource");
    return bytes(dict[filename]);
  }
}
function flowElement(rows){
  const root=document.createElement("div");root.className="flow";
  for(const row of rows){
    let p=document.createElement(row.bold?"h3":"p");
    const arabic=row.rtl||/^[^\p{L}]*\p{Script=Arabic}/u.test(row.text);
    p.lang=arabic?"ar":"en";p.dir=arabic?"rtl":"auto";p.textContent=row.text;
    root.append(p);
  }
  return root;
}
function ratioOf(page){
  const {height,width}=page.getViewport({scale:1}),ratio=height/width;
  if(!Number.isFinite(ratio)||ratio<.06||ratio>14||width<1||width>80000)
    throw Error("This PDF has an unsupported page size. Try printing it as standard pages first.");
  return ratio;
}
// PDF printers often place Arabic as separate glyphs in left-to-right drawing
// order. Recover words by grouping a baseline and reading its runs from the right.
// Keep the original text spans for visual highlight; never rewrite the PDF.
export function rowsForSearch(items,vp){
  const lines=[];let group=[];
  function flush(){
    if(!group.length)return;
    const first=group[0].idx,last=group.at(-1).idx;
    const arabic=group.reduce((n,u)=>n+(u.text.match(/\p{Script=Arabic}/gu)?.length||0),0);
    const latin=group.reduce((n,u)=>n+(u.text.match(/\p{Script=Latin}/gu)?.length||0),0);
    const rtl=arabic>latin;
    const ordered=rtl?group.slice().reverse().sort((a,b)=>Math.round(b.x)-Math.round(a.x)):group.slice().sort((a,b)=>a.x-b.x);
    let text="",prev;
    for(const u of ordered){
      if(!u.text.trim()){if(!text.endsWith(" "))text+=" ";continue}
      const gap=prev?(rtl?prev.x-u.x-u.width:u.x-prev.x-prev.width):0;
      if(gap>Math.max(1,u.h*.13)&&text&&!text.endsWith(" "))text+=" ";
      text+=u.text;prev=u;
    }
    if(text.trim())lines.push({text:text.normalize("NFKC").replace(/\s+/g," ").trim(),first,last,y:clip((group[0].y-.4*group[0].h)/vp.height,0,.9999)});
    group=[];
  }
  for(const [idx,item] of items.filter(t=>typeof t.str==="string").entries()){
    const [x,y]=vp.convertToViewportPoint(item.transform[4],item.transform[5]);
    const h=Math.abs(item.height)||12;
    if(group.length&&Math.abs(group[0].y-y)>.44*Math.max(h,group[0].h))flush();
    if(item.str)group.push({x,y,h,width:Math.abs(item.width),text:item.str,idx});
    if(item.hasEOL)flush();
  }
  flush();return lines;
}
export async function openBook(file){
  const kind=file.name.split(".").at(-1).toLowerCase();
  if(!["pdf","docx"].includes(kind)) throw Error("Choose a PDF or a Word .docx file.");
  assertSize(file,kind);
  const data=new Uint8Array(await file.arrayBuffer());
  if(!globalThis.crypto?.subtle)throw Error("Open the downloaded file in a current Edge or Chrome window.");
  const digest=await crypto.subtle.digest("SHA-256",data);
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const book={hash,name:file.name,kind,ratios:[],status:new Map(),destroy(){this.closed=true;this.task?.destroy().catch(()=>{})}};
  if(kind==="docx"){
    try{book.parts=await docxToFlow(data)}
    catch(e){if(e instanceof RangeError||e instanceof TypeError)throw Error("Could not read this Word file. Try saving a fresh .docx or PDF.");throw e}
    book.count=book.parts.length;
    await document.fonts.load("26px Naskh");
    const measure=$("#measure");
    book.positions=[];
    for(let i=0;i<book.count;i+=20){
      const nodes=book.parts.slice(i,i+20).map(flowElement);
      measure.replaceChildren(...nodes);
      for(const n of nodes){
        const h=n.offsetHeight;if(h>36000){measure.replaceChildren();throw Error("This Word part is too tall to display safely. Use a PDF.")}
        book.ratios.push(h/640);
        book.positions.push([...n.children].map(p=>(p.offsetTop-n.offsetTop)/h));
      }
      measure.replaceChildren();await tick();
    }
  }else{
    if(!new TextDecoder().decode(data.slice(0,1024)).includes("%PDF-"))throw Error("This file does not appear to contain a PDF.");
    if(!workerURL){
      workerURL=URL.createObjectURL(new Blob([bytes(BAYNA_RESOURCES.worker)],{type:"text/javascript"}));
      GlobalWorkerOptions.workerSrc=workerURL;
    }
    try{
      const task=getDocument({data,BinaryDataFactory:LocalAssets,useWorkerFetch:false,disableWorkerRendering:true,
        useSystemFonts:true,maxImageSize:64000000,canvasMaxAreaInBytes:64000000,enableXfa:false,
        disableAutoFetch:true,disableStream:true,disableRange:true,isEvalSupported:false,verbosity:0});
      book.task=task;
      book.pdf=await task.promise;
      book.count=book.pdf.numPages;
      if(!book.count||book.count>LIMITS.pages)throw Error("Open a PDF with up to "+LIMITS.pages+" pages.");
      const first=await book.pdf.getPage(1);
      book.ratios=Array(book.count).fill(ratioOf(first));
      book.sized=new Set([0]);
    }catch(e){
      book.destroy();
      if(e.name==="PasswordException")throw Error("This PDF is locked. Choose an unlocked copy you have permission to read.");
      if(e.message?.includes("pages.")||e.message?.includes("page size"))throw e;
      throw Error("This PDF could not be opened. Try saving a fresh PDF or using a current version of Edge or Chrome.");
    }
  }
  return book;
}
// Content positions rather than scroll percentages make unlike pages independent
// of browser zoom, side-panel width and the height of every preceding page.
export class Reader{
  constructor(side,book,callbacks){
    this.side=side; this.book=book; this.events=callbacks; this.language=side; this.languageName=LANGUAGES[side]; this.searchData=new Map(); this.searchWeight=0;
    this.node=$("#pane").content.firstElementChild.cloneNode(true);
    this.node.id="reader-"+side;this.node.dataset.format=book.kind;
    const label=side==="en"?"English translation":"Arabic original";
    this.node.setAttribute("aria-label",label);
    this.$=s=>$(s,this.node);
    this.scroll=this.$(".scroller");this.scroll.setAttribute("aria-label",label+" reading area");
    this.strip=this.$(".strip");this.pageInput=this.$(".page");this.zoomInput=this.$(".zoom");
    this.$(".book-title").textContent=book.name;this.$(".book-title").title=book.name;
    this.$(".book-name strong").textContent=label.split(" ")[0];
    this.$(".book-name em").textContent=book.kind==="pdf"?"PDF":"Word text";
    this.$(".book-name em").title=book.kind==="pdf"?"Original PDF pages":"Reflowed DOCX text, not Word’s original page layout";
    this.$('[data-do="contents"]').setAttribute("aria-label",label.split(" ")[0]+" contents");
    if(book.kind==="docx"){
      this.$("label span").textContent="Part";this.pageInput.setAttribute("aria-label","Text part number");
      for(const c of ["prev","next"])this.$('[data-do="'+c+'"]').setAttribute("aria-label",c==="prev"?"Previous part":"Next part");
    }
    this.$(".total").textContent="/ "+book.count;
    const select=this.$(".reading-language");
    for(const [code,name] of Object.entries(LANGUAGES)){const opt=document.createElement("option");opt.value=code;opt.textContent=name;select.append(opt)}
    select.value=this.language;select.onchange=()=>{this.setLanguage(select.value);this.events.language(this.side)};
    select.setAttribute("aria-label",label.split(" ")[0]+" reading language");
    this.scroll.addEventListener("contextmenu",e=>{
      if(!e.target.closest(".sheet")||this.events.aligning())return;
      e.preventDefault();
      const pos=this.atPointer(e),page=Math.floor(pos),item=this.visible.get(page);
      let point=null;
      if(this.book.kind==="docx"&&item){
        const paragraph=e.target.closest(".flow p,.flow h3"),row=item.texts?.indexOf(paragraph);
        const cp=document.caretPositionFromPoint?.(e.clientX,e.clientY);
        const cr=!cp&&document.caretRangeFromPoint?.(e.clientX,e.clientY);
        const node=cp?.offsetNode||cr?.startContainer,offset=cp?.offset??cr?.startOffset??0;
        if(Number.isInteger(row)&&row>=0&&paragraph?.contains(node))point={index:page,row,offset};
      }
      this.events.context(this.side,pos,point,e.clientX,e.clientY);
    });
    for(const a of ["up","down"]){
      const bt=this.$('[data-do="'+a+'"]');bt.setAttribute("aria-label","Move only "+label.split(" ")[0]+" "+a);
      bt.title="Move only "+label.split(" ")[0]+" "+a+" (Alt + \u2191 / \u2193)";
    }
    this.visible=new Map();this.failures=new Set();this.zoom=100;this.pan=side==='ar'?1:0;
    this.pos=0;this.guide=.11;this.show=true;this.lastTarget=null;this.lastPanTarget=null;
    this.node.onfocusin=this.node.onpointerdown=()=>this.events.focus(this.side);
    this.scroll.addEventListener("keydown",e=>{
      if(e.altKey&&!e.ctrlKey&&!e.metaKey&&["ArrowDown","ArrowUp"].includes(e.key)){
        e.preventDefault();this.nudge(e.key==="ArrowDown"?22:-22);
      }
    });
    this.scroll.addEventListener("scroll",()=>this.scrolled(),{passive:true});
    this.scroll.addEventListener("wheel",e=>{
      this.events.focus(this.side);
      if(e.ctrlKey||e.metaKey){e.preventDefault();this.setZoom(this.zoom+(e.deltaY<0?10:-10));return}
      if(e.altKey){e.preventDefault();this.nudge(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.scroll.clientHeight:1))}
    },{passive:false});
    this.scroll.addEventListener("click",e=>{
      if(this.events.pickReading?.(this.side)&&!e.shiftKey&&!this.events.aligning()&&e.target.closest(".sheet")){e.preventDefault();this.events.read(this.side,this.atPointer(e));return}
      if(!(e.shiftKey||this.events.aligning())||e.button!==0||!e.target.closest(".sheet"))return;
      e.preventDefault();this.events.pause(this.side);
      this.move(this.atPointer(e));window.getSelection()?.removeAllRanges();
    });
    this.scroll.addEventListener("mousedown",e=>{if(e.shiftKey||this.events.aligning())e.preventDefault()});
    this.node.addEventListener("click",e=>{
      const command=e.target.closest("button")?.dataset.do; if(!command)return;
      const i=Math.floor(this.pos);
      switch(command){
        case "prev":this.move(Math.max(0,i-1));break;
        case "next":this.move(Math.min(this.book.count-1,i+1));break;
        case "up":case "down":this.nudge(command==="up"?18:-18);break;
        case "contents":this.events.contents(this.side);break;
        case "read":this.events.read(this.side,this.pos);break;
        case "read-pick":this.events.pickMode(this.side);break;
        case "smaller":case "larger":this.setZoom(this.zoom+(command==="larger"?10:-10));break;
        case "fit":this.setZoom(100);break;
      }
    });
    for(const inp of [this.pageInput,this.zoomInput]){
      inp.onfocus=()=>inp.select();
      inp.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();this.scroll.focus({preventScroll:true})}
        if(e.key==="Escape"){e.stopPropagation();inp.value="";inp.blur()}};
      inp.onchange=()=>{
        const value=numericEntry(inp.value);
        if(value>0&&Number.isFinite(value)){
          if(inp===this.pageInput)this.move(clip(Math.round(value),1,book.count)-1);
          else this.setZoom(value);
        }
      };
      inp.onblur=()=>this.update(true);
    }
    $("#pair").append(this.node);
    this.observer=new ResizeObserver(()=>this.layout());
    this.observer.observe(this.scroll);this.layout();
  }
  setLanguage(code){
    if(!Object.hasOwn(LANGUAGES,code))return;
    this.language=code;this.languageName=LANGUAGES[code];
    this.$(".reading-language").value=code;
    this.$(".book-name strong").textContent=this.languageName;
    this.$('[data-do="contents"]').setAttribute("aria-label",this.languageName+" contents");
    this.scroll.setAttribute("aria-label",this.languageName+" reading area");
    this.node.dataset.language=code;
    for(const item of this.visible?.values()||[])item.node.lang=code;
  }
  readingAt(mark){
    const previous=this.readingMark;this.readingMark=mark;
    this.wordProgress();
    if(previous&&mark&&previous.index===mark.index&&previous.row===mark.row&&previous.first===mark.first&&previous.last===mark.last)return;
    this.node.classList.toggle("is-speaking",!!mark);
    for(const i of this.visible.keys())this.highlight(i);
  }
  wordProgress(){
    if(!globalThis.CSS?.highlights||!globalThis.Highlight)return;
    // Exact word ranges are defensible for reflowed DOCX paragraphs. In PDF,
    // drawing order and shaped glyphs can differ from the extracted reading order;
    // retain the reliable visible line highlight instead.
    if(this.book.kind!=="docx"){if(!this.readingMark)CSS.highlights.delete("bayna-reading-word");return}
    CSS.highlights.delete("bayna-reading-word");
    const mark=this.readingMark;
    if(!mark||mark.coarse)return;
    const p=this.visible.get(mark.index)?.texts?.[mark.row],t=p?.firstChild;
    if(!t||t.nodeType!==Node.TEXT_NODE||!t.length)return;
    try{
      const offset=Math.min(t.length-1,Math.max(0,mark.charOffset));
      const words=new Intl.Segmenter(this.language,{granularity:"word"}).segment(t.data);
      const word=words.containing(offset);
      if(!word?.isWordLike)return;
      const range=document.createRange();range.setStart(t,word.index);range.setEnd(t,word.index+word.segment.length);
      CSS.highlights.set("bayna-reading-word",new Highlight(range));
    }catch{}
  }
  destroy(){
    this.closed=true;this.observer.disconnect();clearTimeout(this.moving);cancelAnimationFrame(this.raf);this.searchData.clear();
    for(const i of this.visible.keys())this.unmount(i);
    this.node.remove();this.book.destroy();
  }
  nudge(delta){this.events.pause(this.side);this.scroll.scrollTop+=delta}
  setZoom(value){this.zoom=clip(Math.round(value),40,300);this.layout();this.events.changed()}
  atPointer(e){return toPosition(e.clientY-this.scroll.getBoundingClientRect().top+this.scroll.scrollTop*this.rail-this.off,this.geo)}
  layout(){
    if(this.closed||!this.scroll.clientWidth)return;
    const width=Math.max(100,Math.round((this.scroll.clientWidth-24)*this.zoom/100));
    if(this.geo?.width!==width)for(const i of this.visible.keys())this.unmount(i);
    this.geo=metrics(this.book.ratios,width);
    // A proportional rail keeps very large documents below Chromium's max CSS height.
    this.rail=Math.max(1,this.geo.total/24000000);
    const h=this.scroll.clientHeight;
    this.off=Math.round(h*this.guide);
    this.$(".guide").style.top=this.off+"px";this.$(".guide").classList.toggle("off",!this.show);
    this.strip.style.width=width+"px";
    this.strip.style.height=Math.ceil(this.geo.total/this.rail+h)+"px";
    const max=this.scroll.scrollWidth-this.scroll.clientWidth;
    this.scroll.scrollLeft=this.pan*max;this.lastPanTarget=this.scroll.scrollLeft;
    this.move(this.pos,false);
  }
  scrolled(){
    if(this.closed||!this.geo)return;
    const denom=this.scroll.scrollWidth-this.scroll.clientWidth;
    const left=this.scroll.scrollLeft;
    if(this.lastPanTarget===null||Math.abs(left-this.lastPanTarget)>.5){
      this.lastPanTarget=left;
      if(denom>0){this.pan=clip(left/denom,0,1);this.events.changed()}
    }
    const y=this.scroll.scrollTop;
    if(this.lastTarget!==null&&Math.abs(y-this.lastTarget)<.5)return;
    this.lastTarget=y;
    this.pos=toPosition(y*this.rail,this.geo);this.update();this.queue();
    this.node.classList.add("moving");clearTimeout(this.moving);
    this.moving=setTimeout(()=>this.node.classList.remove("moving"),550);
    this.events.moved(this.side,this.pos);
  }
  move(pos,notify=true){
    this.pos=clip(pos,0,this.book.count-.000001);
    if(this.geo){this.scroll.scrollTop=toY(this.pos,this.geo)/this.rail;this.lastTarget=this.scroll.scrollTop}
    this.update();this.queue();
    if(notify)this.events.moved(this.side,this.pos);
  }
  update(force=false){
    const i=Math.floor(this.pos);
    if(force||document.activeElement!==this.pageInput)this.pageInput.value=i+1;
    if(force||document.activeElement!==this.zoomInput)this.zoomInput.value=this.zoom+"%";
    this.$('[data-do="prev"]').disabled=i===0;
    this.$('[data-do="next"]').disabled=i>=this.book.count-1;
    this.$('[data-do="smaller"]').disabled=this.zoom<=40;this.$('[data-do="larger"]').disabled=this.zoom>=300;
    this.$(".guide span").textContent=(this.book.pdf?"p. ":"part ")+(i+1)+" · "+Math.round(100*(this.pos-i))+"%";
    const info=this.$(".info"),msg=this.book.status.get(i);
    info.hidden=!msg;info.textContent=msg||"";
  }
  queue(){if(this.raf)return;this.raf=requestAnimationFrame(()=>{this.raf=0;this.paint()})}
  unmount(i){
    const item=this.visible.get(i);if(!item)return;
    this.visible.delete(i);item.stop=true;
    item.render?.cancel();item.layer?.cancel();item.node.remove();
    if(item.canvas)item.canvas.width=item.canvas.height=0;
    if(item.page)item.page.cleanup();
  }
  paint(){
    if(this.closed||!this.geo)return;
    const {starts,heights,width}=this.geo;
    const y=this.scroll.scrollTop*this.rail, h=this.scroll.clientHeight;
    const first=pageAt(y-this.off-120,this.geo),last=pageAt(y+h-this.off+120,this.geo);
    for(const i of this.visible.keys())if(i<first||i>last)this.unmount(i);
    for(let i=first;i<=last;i++){
      let item=this.visible.get(i);
      if(!item){
        const node=document.createElement("article"); node.className="sheet";node.dataset.page=i+1;
        node.lang=this.language;node.setAttribute("aria-label",(this.book.kind==="pdf"?"Page ":"Text part ")+(i+1));
        this.strip.append(node);
        this.visible.set(i,item={node});
        if(this.book.pdf)this.paintPage(item,i,width);
        else{
          const view=flowElement(this.book.parts[i]);view.style.transform="scale("+(width/640)+")";
          node.append(view);item.texts=[...view.children];this.highlight(i);if(this.readingMark?.index===i)this.wordProgress();
        }
      }
      item.node.style.width=width+"px";item.node.style.height=heights[i]+"px";
      item.node.style.top=(this.off+starts[i]-y+this.scroll.scrollTop)+"px";
    }
  }
  highlight(i){
    const item=this.visible.get(i);if(!item?.texts)return;
    for(const [id,n] of item.texts.entries()){
      n.classList.toggle("hit",this.hit?.index===i&&id>=this.hit.first&&id<=this.hit.last);
      n.classList.toggle("spoken",this.readingMark?.index===i&&id>=this.readingMark.first&&id<=this.readingMark.last);
    }
    if(this.book.pdf)this.speechBands(item);
  }
  speechBands(item){
    for(const band of item.speechBands||[])band.remove();
    item.speechBands=[];
    const base=item.node.getBoundingClientRect(),rows=[];
    for(const text of item.texts||[]){
      if(!text.classList.contains("spoken"))continue;
      const r=text.getBoundingClientRect();if(!r.width||!r.height)continue;
      const cy=(r.top+r.bottom)/2,h=r.height;
      let row=rows.find(x=>Math.abs(x.cy-cy)<Math.max(h,x.height)*.55);
      if(!row){row={cy,height:h,left:r.left,right:r.right,top:r.top,bottom:r.bottom};rows.push(row)}
      else{row.left=Math.min(row.left,r.left);row.right=Math.max(row.right,r.right);row.top=Math.min(row.top,r.top);row.bottom=Math.max(row.bottom,r.bottom)}
    }
    for(const row of rows){
      const band=document.createElement("div");band.className="speech-band";band.setAttribute("aria-hidden","true");
      Object.assign(band.style,{left:Math.max(0,row.left-base.left-1)+"px",top:Math.max(0,row.top-base.top-1)+"px",width:Math.min(base.width,row.right-row.left+2)+"px",height:row.bottom-row.top+2+"px"});
      item.node.append(band);item.speechBands.push(band);
    }
  }
  hitAt(hit){this.hit=hit;for(const i of this.visible.keys())this.highlight(i)}
  async paintPage(item,i,width){
    const placeholder=document.createElement("div");placeholder.className="loading";placeholder.textContent="Page "+(i+1);item.node.append(placeholder);
    try{
      const page=await this.book.pdf.getPage(i+1); if(item.stop)return;
      item.page=page;
      const ratio=ratioOf(page);
      if(!this.book.sized.has(i)){
        this.book.sized.add(i);
        if(Math.abs(this.book.ratios[i]-ratio)>.0001){this.book.ratios[i]=ratio;this.layout()}
      }
      const scale=width/page.getViewport({scale:1}).width;
      const vp=page.getViewport({scale});
      const dpr=Math.min(2,Math.max(1.4,devicePixelRatio||1.5),Math.sqrt(4500000/(vp.width*vp.height)),8192/vp.width,8192/vp.height);
      const canvas=document.createElement("canvas");item.canvas=canvas;canvas.setAttribute("aria-hidden","true");
      canvas.width=Math.ceil(vp.width*dpr);canvas.height=Math.ceil(vp.height*dpr);
      const render=page.render({canvasContext:canvas.getContext("2d",{alpha:false}),viewport:vp,
        transform:[dpr,0,0,dpr,0,0],annotationMode:AnnotationMode.ENABLE});
      item.render=render;await render.promise;if(item.stop)return;
      item.render=null;item.node.replaceChildren(canvas);
      const source=await page.getTextContent();if(item.stop)return;
      if(!source.items.some(t=>t.str?.trim())){
        this.book.status.set(i,"No text layer here · visual review only");this.update();return;
      }
      const layer=document.createElement("div");layer.className="textLayer";
      layer.style.setProperty("--total-scale-factor",vp.scale);
      item.node.append(layer);
      item.layer=new TextLayer({textContentSource:source,container:layer,viewport:vp});
      await item.layer.render();if(item.stop)return;
      item.texts=item.layer.textDivs;this.highlight(i);
    }catch(e){
      if(item.stop)return;
      if(!item.node.querySelector("canvas")){
        placeholder.textContent="This page could not be displayed.";this.book.status.set(i,"Page unavailable");
      }else this.book.status.set(i,"Text unavailable · visual review only");
      this.update();
    }
  }
  async indexedPage(index){
    if(this.searchData.has(index))return this.searchData.get(index);
    let units,page;
    try{
      if(this.book.pdf){
        page=await this.book.pdf.getPage(index+1);
        const vp=page.getViewport({scale:1}),content=await page.getTextContent();
        units=rowsForSearch(content.items,vp);
      }else units=this.book.parts[index].map((t,i)=>({text:t.text,y:this.book.positions[index][i]}));
      let source="",tokens=[];
      for(const [idx,u] of units.entries()){
        const s=normalize(u.text);if(!s)continue;
        tokens.push({idx,offset:source.length});source+=s+" ";
      }
      let available={units,source,tokens};
      const cost=source.length+units.length*36;
      if(!this.closed&&cost<50000){
        while(this.searchWeight+cost>1500000||this.searchData.size>=1800){
          const k=this.searchData.keys().next().value;if(k===undefined)break;
          this.searchWeight-=this.searchData.get(k).cost;this.searchData.delete(k);
        }
        available.cost=cost;this.searchWeight+=cost;this.searchData.set(index,available);
      }
      return available;
    }finally{if(page&&!this.visible.has(index))page.cleanup()}
  }
  async find(index,q,limit){
    const {units,source,tokens}=await this.indexedPage(index);
    if(!source)return {hits:[],blank:1};
    let hits=[],start=0,cursor=0;
      while(hits.length<limit){
        let goal=source.indexOf(q,start);if(goal<0)break;
        start=goal+q.length;
        while(cursor+1<tokens.length&&tokens[cursor+1].offset<=goal)cursor++;
        let stop=cursor;
        while(stop+1<tokens.length&&tokens[stop+1].offset<start)stop++;
        const first=tokens[cursor].idx,last=tokens[stop].idx;
        const snippet=units.slice(first,last+3).map(t=>t.text).join(" ").trim();
        // Map the normalized match to original grapheme boundaries, retaining Arabic marks.
        const offset=goal-tokens[cursor].offset;
        let rawStart=0, rawEnd=snippet.length, seen=0, started=false;
        for(const {segment,index} of new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(snippet)){
          const n=normalize(segment).length||(/\s/u.test(segment)?1:0);
          if(!started&&seen+n>offset){rawStart=index;started=true}
          seen+=n;
          if(seen>=offset+q.length){rawEnd=index+segment.length;break}
        }
        const from=Math.max(0,rawStart-47), to=Math.max(from+155,rawEnd+34);
        hits.push({side:this.side,index,first:units[first].first??first,last:units[last].last??last,pos:index+units[first].y,
          excerpt:(from?"…":"")+snippet.slice(from,to)+(snippet.length>to?"…":"")});
      }
    return {hits,blank:0};
  }
}

export async function contentsOf(book){
  if(book.contents)return book.contents;
  if(book.contentTask)return book.contentTask;
  book.contentTask=(async()=>{
    let list=[];
    if(book.pdf){
      const walk=(items,depth)=>{
        if(!Array.isArray(items)||depth>16||list.length>=5000)return;
        for(const el of items){
          if(list.length>=5000)break;
          if(el.dest&&el.title)list.push({title:el.title.slice(0,700),depth,dest:el.dest});
          walk(el.items,depth+1);
        }
      };
      walk(await book.pdf.getOutline(),0);
    }else for(const [part,rows] of book.parts.entries()){
      for(const [i,row] of rows.entries()){
        if(!row.bold)continue;
        list.push({title:row.text.trim().slice(0,700),depth:Math.max(0,(row.level||1)-1),pos:part+book.positions[part][i]});
        if(list.length>=5000)break;
      }
      if(list.length>=5000)break;
    }
    book.contents=list;return list;
  })();
  try{return await book.contentTask}
  finally{book.contentTask=null}
}
export async function contentsPosition(book,entry){
  if(entry.pos!==undefined)return entry.pos;
  let dest=entry.dest;
  if(typeof dest==="string")dest=await book.pdf.getDestination(dest);
  if(!Array.isArray(dest))throw Error("This bookmark has no readable destination.");
  const index=Number.isInteger(dest[0])?dest[0]:await book.pdf.getPageIndex(dest[0]);
  if(index<0||index>=book.count)throw Error("This bookmark points outside the file.");
  const type=dest[1]?.name;
  const top=type==="XYZ"?dest[3]:["FitH","FitBH"].includes(type)?dest[2]:type==="FitR"?dest[5]:null;
  if(typeof top!=="number"||!Number.isFinite(top))return index;
  const page=await book.pdf.getPage(index+1),vp=page.getViewport({scale:1});
  const left=type==="XYZ"&&typeof dest[2]==="number"?dest[2]:page.view[0];
  return index+clip(vp.convertToViewportPoint(left,top)[1]/vp.height,0,.9999);
}

