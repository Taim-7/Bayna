import {test} from "node:test";
import assert from "node:assert/strict";
import {assertSize,clip,normalize,ordered,mapPosition,toPosition,toY,metrics,validProject,sameFiles,numericEntry,LIMITS} from "../src/model.mjs";
import {partsOf,crc32} from "../src/docx.mjs";
import fs from "node:fs/promises";
test("a pin keeps its within-page anchors through unmatched covers",()=>{
 const points=[{en:4.43,ar:1.18}];
 assert.equal(mapPosition(4.43,"en",points),1.18);
 assert.ok(Math.abs(mapPosition(1.48,"ar",points)-4.73)<1e-8);
 assert.equal(clip(mapPosition(0,"en",points),0,55),0);
});
test("piecewise alignment, forward then reverse without drift",()=>{
 const p=ordered([{en:4.3,ar:2.88},{en:2,ar:1.25},{en:7,ar:3.5}]);
 assert.ok(Math.abs(mapPosition(3.15,"en",p)-2.065)<1e-8);
 for(let i=0;i<10000;i++){let x=i/853;assert.ok(Math.abs(mapPosition(mapPosition(x,"en",p),"ar",p)-x)<1e-8)}
});
test("reject crossing, duplicate and near-coincident pins",()=>{
 for(const p of [{en:4,ar:.1},{en:2.1,ar:4},{en:4,ar:1},{en:2.10001,ar:4}])assert.throws(()=>ordered([{en:2.1,ar:1},p]));
});
test("positions independent of zoom, unequal heights and long pages",()=>{
 for(const w of [251,1200,3888]){
   const g=metrics(Array.from({length:5000},(_,i)=>[1,.5,2,3.5][i%4]),w);
   for(let i=0;i<5000;i++){const x=i+.378;assert.ok(Math.abs(toPosition(toY(x,g),g)-x)<1e-9)}
   assert.equal(toPosition(-4,g),0);
   assert.equal(Math.floor(toPosition(g.total,g)),4999);
 }
});
test("search folds harakat, presentation forms, alif, tatweel and Latin case",()=>{
 assert.equal(normalize("الـسِّيَاقُ"),"السياق");
 assert.equal(normalize("إﻳﻤﺎﻥ"),"ايمان");assert.equal(normalize(" READ  This "), "read this");
});
const files={en:{name:"T",kind:"pdf",hash:"a".repeat(64),count:30},ar:{name:"ك",kind:"docx",hash:"4".repeat(64),count:15}};
const state={format:"bayna-review",version:2,files,pins:[{en:1,ar:2,label:"chapter"}],position:{en:1.3,ar:2.4},zoom:{en:100,ar:75},pan:{en:0,ar:.75},linked:true,reverse:false,guide:.2,line:true,split:.67};
test("persist metadata, reject replacement PDF with the same name",()=>{
 const obj=validProject(JSON.parse(JSON.stringify(state)));assert.deepEqual(obj,{...state,legacy:false});
 assert.equal(sameFiles(obj,files),true);assert.equal(sameFiles(obj,{...files,ar:{...files.ar,hash:"0".repeat(64)}}),false);
});
test("reject unexpected review data and bound input sizes",()=>{
 for(const extra of [{guide:NaN},{split:.02},{files:{}},{position:{en:-1,ar:4}},{position:{en:1,ar:15}},{version:3},{pins:[]},{zoom:{en:500,ar:50}}])assert.throws(()=>validProject({...state,...extra}));
 for(const type of ["pdf","docx","project"]){assert.throws(()=>assertSize({size:0},type));assert.throws(()=>assertSize({size:LIMITS[type]+1},type))}
});
test("ZIP CRC and truncated archive rejection",async()=>{
 assert.equal(crc32(new TextEncoder().encode("123456789")),0xcbf43926);
 await assert.rejects(()=>partsOf(new Uint8Array(42)));
});
if(process.env.TESTDIR)test("ZIP XML checks, including forged DEFLATE expansion boundary",async()=>{
 const load=async f=>new Uint8Array(await fs.readFile(process.env.TESTDIR+"/"+f+".docx"));
 assert((await partsOf(await load("ar"))).has("word/document.xml"));
 await assert.rejects(async()=>partsOf(await load("dtd")));
 await assert.rejects(async()=>partsOf(await load("large")));
 const data=await load("large");const view=new DataView(data.buffer);
 for(let i=0;i<data.length-46;i++)if(view.getUint32(i,true)===0x02014b50){view.setUint32(i+24,908,true);break}
 await assert.rejects(()=>partsOf(data));
});
test("legacy session keeps every matching point and reading position without carrying other legacy fields forward",()=>{
 const old={...state,version:1,notes:[{body:"Private legacy text"}]};delete old.split;
 const migrated=validProject(old);
 assert.deepEqual(migrated,{...state,split:.5,legacy:true});
 assert.equal(old.notes[0].body,"Private legacy text");
 assert.equal("notes" in migrated,false);
});
test("typing page numbers and zoom with Arabic or Persian digits",()=>{
 assert.equal(numericEntry("۱٬۲۳۴"),1234);
 assert.equal(numericEntry("١٣٥٪"),135);
 assert.equal(numericEntry("150%"),150);
 assert.equal(numericEntry("1.5"),null);
 assert.equal(numericEntry("-10"),null);
});

