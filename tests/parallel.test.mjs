import test from "node:test";
import assert from "node:assert/strict";
import {refsIn,addReference,referencePairs,blocks,similarity,bestMatch} from "../src/matching.mjs";
import {speechChunks,markAt,localVoice,SpeechReader} from "../src/speech.mjs";
test("typed references normalise Arabic/Persian numerals and avoid treating ordinary numbers as reference anchors",()=>{
 assert.deepEqual(refsIn("Verse 41"),["verse:41"]);
 assert.deepEqual(refsIn("الآية ٤١"),["verse:41"]);
 assert.deepEqual(refsIn("الفصل الثالث"),["chapter:3"]);
 assert.deepEqual(refsIn("see (5:41)"),["ref:5:41"]);
 assert.deepEqual(refsIn("تأمل (۵:۴۱)"),["ref:5:41"]);
 assert.deepEqual(refsIn("Wednesday 2026 12:45"),[]); // do not use likely clock labels as anchors
 assert.deepEqual(refsIn("This number is 41"),[]);
});
test("unique, monotonically ordered anchors reject repeated and crossed coordinates",()=>{
 const a=new Map(),b=new Map();
 for(const [k,x,y] of [["verse:1",.1,.9],["verse:2",2.8,4.2],["verse:3",4.3,8.3]]){
  addReference(a,k,{pos:x,text:"English "+k});addReference(b,k,{pos:y,text:"Arabic "+k});
 }
 assert.deepEqual(referencePairs(a,b).map(x=>[x.en,x.ar]),[[.1,.9],[2.8,4.2],[4.3,8.3]]);
 addReference(a,"verse:2",{pos:3.6,text:"duplicate"});assert.equal(referencePairs(a,b).length,2);
 addReference(a,"verse:4",{pos:5,text:"crossed"});addReference(b,"verse:4",{pos:1,text:"crossed"});
 assert.deepEqual(referencePairs(a,b).map(x=>x.label),["verse:1"]);
});
test("same-language lexical matching after a local translation does not accept a tie or weak unrelated text",()=>{
 const q="Careful readers compare every passage with its source and verify unfamiliar words before writing.";
 const a={pos:.5,text:"Careful readers compare each passage with its source and verify unfamiliar words before writing."};
 const b={pos:1.2,text:"The harbour shelters ships from rough seas during the winter."};
 assert(bestMatch(q,[a,b]));assert.equal(bestMatch(q,[a,{...a,pos:4}]),null);assert.equal(bestMatch(q,[b]),null);
 assert(similarity(q,a.text)>.75);
});
test("reading chunks preserve exact PDF run/Word paragraph mappings and offset on progress events",()=>{
 const units=[{text:"First sentence about careful reading.",y:.1,first:2,last:5},{text:"Next line explaining how Arabic words are formed.",y:.15,first:6,last:8}];
 const chunks=speechChunks(units,3,0,6,420);
 assert.equal(chunks[0].text,"sentence about careful reading. Next line explaining how Arabic words are formed.");
 assert.equal(markAt(chunks[0],0).charOffset,6);
 assert.equal(markAt(chunks[0],34).row,1);assert.equal(markAt(chunks[0],34).first,6);assert.equal(markAt(chunks[0],34).pos,3.15);
 const long=[{text:"A long paragraph with relevant words. ".repeat(60),y:.4}];const split=speechChunks(long,0,0,0,180);
 assert(split.length>3);assert(split.every(x=>x.text.length<=180));
 assert(split.at(-1).marks[0].rawOffset>500);
});
test("reader explicitly excludes remote voices and does not use a mismatched language",()=>{
 const voices=[{lang:"ar-SA",localService:false},{lang:"en-US",localService:true},{lang:"en-GB",localService:true}];
 assert.equal(localVoice({getVoices:()=>voices},"ar"),null);
 assert.equal(localVoice({getVoices:()=>voices},"en").lang,"en-GB");
});
