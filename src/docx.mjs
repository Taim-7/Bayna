import {LIMITS} from "./model.mjs";

// Read just the text-bearing parts. Do not expand the whole user ZIP, write files,
// follow relationships, execute macros, or put any imported markup in the DOM.
function bad(){throw Error("This isn’t a readable DOCX. Save as a standard Word .docx or print to PDF.")}
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  let c=n;for(let i=0;i<8;i++) c=(c&1)?(0xedb88320^(c>>>1)):c>>>1;
  return c;
});
export function crc32(data){
  let c=0xffffffff; for(const b of data)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;
}
export async function partsOf(data){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  let end=-1;
  for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--){
    if(u32(i)===0x06054b50&&i+22+u16(i+20)===data.length){end=i;break}
  }
  if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))bad();
  let n=u16(end+10), p=u32(end+16),sum=0,entries=new Map();
  if(n>10000||p+u32(end+12)!==end)bad();
  const decoder=new TextDecoder("utf-8");
  for(let i=0;i<n;i++){
    if(p+46>end||u32(p)!==0x02014b50)bad();
    const flags=u16(p+8),type=u16(p+10),crc=u32(p+16),packed=u32(p+20),size=u32(p+24),lh=u32(p+42);
    let next=p+46+u16(p+28)+u16(p+30)+u16(p+32);
    if(next>end||flags&1)bad();
    const name=decoder.decode(data.subarray(p+46,p+46+u16(p+28)));
    p=next;
    if(!/^word\/(document|footnotes|endnotes)\.xml$/.test(name))continue;
    if(entries.has(name)||lh+30>end||u32(lh)!==0x04034b50||(u16(lh+6)&1)||u16(lh+8)!==type||![0,8].includes(type))bad();
    const start=lh+30+u16(lh+26)+u16(lh+28);
    if(start+packed>u32(end+16)||decoder.decode(data.subarray(lh+30,lh+30+u16(lh+26)))!==name)bad();
    sum+=size;
    if(sum>LIMITS.xml) throw Error("The Word text is too large to reflow safely (24 MB XML limit). Print it to PDF instead.");
    entries.set(name,{start,packed,type,size,crc});
  }
  if(p!==end||!entries.has("word/document.xml"))bad();
  const parts=new Map();
  for(const [name,{start,packed,type,size,crc}] of entries){
    let bytes=data.subarray(start,start+packed);
    if(type===8){
      const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const output=new Uint8Array(size);let used=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          if(value.length+used>size)bad();
          output.set(value,used); used+=value.length;
        }
      }finally{await reader.cancel().catch(()=>{})}
      if(used!==size)bad(); bytes=output;
    }
    if(bytes.length!==size||crc32(bytes)!==crc)bad();
    const enc=(bytes[0]===255&&bytes[1]===254)?"utf-16le":(bytes[0]===254&&bytes[1]===255)?"utf-16be":"utf-8";
    const xml=new TextDecoder(enc,{fatal:true}).decode(bytes);
    if(/<!DOCTYPE|<!ENTITY|\u0000/i.test(xml)||(xml.match(/</g)?.length||0)>500000)bad();
    parts.set(name,xml);
  }
  return parts;
}
const WORD_NS=["http://schemas.openxmlformats.org/wordprocessingml/2006/main","http://purl.oclc.org/ooxml/wordprocessingml/main"];
const attr=(node,key)=>node?.getAttributeNS(node.namespaceURI,key);
function readXML(text,tag){
  const root=new DOMParser().parseFromString(text,"application/xml").documentElement;
  if(root.localName!==tag||!WORD_NS.includes(root.namespaceURI))bad();
  return root;
}
function textParagraphs(parent){
  let list=[],ns=parent.namespaceURI;
  // Word text only. Omit deleted text and field instructions; read current values.
  function walk(n,depth,block){
    if(depth>96)bad();
    if(n.namespaceURI!==ns||["del","moveFrom","instrText","drawing","object","pict","altChunk"].includes(n.localName))return;
    if(n.localName==="p"){
      const props=[...n.children].find(x=>x.localName==="pPr");
      const prop=s=>props?.getElementsByTagNameNS(ns,s)[0];
      const style=attr(prop("pStyle"),"val")||"";
      const before=prop("pageBreakBefore");
      block={text:"",bold:/^heading|^title|^عنوان/i.test(style),level:Number(style.match(/d+/)?.[0])||1,rtl:!!prop("bidi")&&!["0","false"].includes(attr(prop("bidi"),"val"))};
      if(before&&!["0","false"].includes(attr(before,"val")))block.text="\f";
      list.push(block);
    }
    if(block){
      switch(n.localName){
        case "t": block.text+=n.textContent;return;
        case "tab":block.text+="\t";return;
        case "cr":case "br":block.text+=attr(n,"type")==="page"?"\f":"\n";return;
        case "footnoteReference":case "endnoteReference":block.text+=" ["+(n.localName==="endnoteReference"?"E":"")+(attr(n,"id")||"")+"]";return;
      }
    }
    for(const x of n.children)walk(x,depth+1,block);
  }
  walk(parent,0,null);
  return list;
}
export async function docxToFlow(bytes){
  const map=await partsOf(bytes);
  const root=readXML(map.get("word/document.xml"),"document");
  const body=root.getElementsByTagNameNS(root.namespaceURI,"body")[0];if(!body)bad();
  const blocks=textParagraphs(body);
  for(const [type,label,abbr] of [["footnote","Footnotes",""],["endnote","Endnotes","E"]]){
    const file=map.get("word/"+type+"s.xml");if(!file) continue;
    const notes=readXML(file,type+"s");
    let first=true;
    for(const note of notes.children){
      const code=attr(note,"id"); if(!code||!(/^\d+$/.test(code))||(attr(note,"type")&&attr(note,"type")!=="normal"))continue;
      const rows=textParagraphs(note).filter(p=>p.text.trim());
      if(rows.length){
        if(first){blocks.push({text:"\f"+label,bold:true});first=false}
        rows[0].text="["+abbr+code+"] "+rows[0].text; blocks.push(...rows);
      }
    }
  }
  const parts=[];let current=[],weight=0;
  const split=()=>{if(current.length)parts.push(current);current=[];weight=0};
  for(const b of blocks){
    let i=0;
    for(let t of b.text.split("\f")){
      if(i++)split(); t=t.trim();
      while(t){
        let stop=t.length;
        if(stop>1900){
          stop=t.lastIndexOf(" ",1800);if(stop<400)stop=1800;
          if(/[\uD800-\uDBFF]/.test(t[stop-1]))stop--;
        }
        const piece=t.slice(0,stop);
        const cost=piece.length+68+((piece.match(/\n/g)||[]).length*52);
        if(weight+cost>2150)split();
        current.push({...b,text:piece}); weight+=cost; t=t.slice(stop).trimStart();
        if(parts.length>LIMITS.pages)bad();
      }
    }
  }
  split();
  if(!parts.length)throw Error("This file has no readable Word paragraphs. Print it to a PDF to compare the pages visually.");
  if(parts.length>LIMITS.pages)bad();
  return parts;
}
