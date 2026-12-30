import {chromium} from "playwright-core";
import {pathToFileURL} from "node:url";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:["--disable-dev-shm-usage","--disable-gpu","--no-sandbox"]});
const url=pathToFileURL(process.cwd()+"/dist/Bayna.html").href,dir=process.env.TESTDIR;
const external=[],errors=[];
const context=await browser.newContext({viewport:{width:1440,height:900},offline:true,acceptDownloads:true});
context.on("request",r=>{if(!/^(file|blob|data):/.test(r.url()))external.push(r.url())});
const p=await context.newPage();p.setDefaultTimeout(10000);
p.on("pageerror",e=>errors.push(e.message));
p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
p.on("dialog",d=>d.accept());
const L=s=>p.locator(s);
const B=s=>p.getByRole("button",{name:s,exact:true});
const wait=ms=>p.waitForTimeout(ms);
const snap=name=>p.screenshot({path:dir+"/"+name+".png"});
async function openPair(en,ar){
 await p.goto(url);
 await L("#book-en").setInputFiles(dir+"/"+en);
 await p.waitForFunction(()=>!document.querySelector("#sample").disabled);
 await L("#book-ar").setInputFiles(dir+"/"+ar);
 await L("#reader-en .sheet").first().waitFor();
 await L("#reader-ar .sheet").first().waitFor();
}
async function page(side,n){
 const inp=L("#reader-"+side+" .page");await inp.fill(String(n));await inp.press("Enter");await wait(250);
}
async function info(){return p.evaluate(()=>({voices:speechSynthesis.getVoices().map(v=>({lang:v.lang,local:v.localService})),translator:"Translator" in window,ua:navigator.userAgent}))}
try{
 await openPair("pair-en.docx","pair-ar.docx");
 console.log("Native engine capability", JSON.stringify(await info()));
 const avail=await p.evaluate(async()=>{if(!("Translator" in window))return "absent";return await Promise.race([Translator.availability({sourceLanguage:"en",targetLanguage:"ar"}).catch(e=>e.name),new Promise(r=>setTimeout(()=>r("timeout"),2500))])});console.log("Native English→Arabic model availability:",avail);
 assert.equal(await L("#reader-en .reading-language").inputValue(),"en");
 assert.equal(await L("#reader-ar .reading-language").inputValue(),"ar");
 await L("#reader-en .reading-language").selectOption("fr");
 assert.equal(await L("#reader-en .book-name strong").innerText(),"FRENCH");
 await L("#reader-en .reading-language").selectOption("en");
 const before=await L("#workspace").boundingBox();
 await B("Maximise both books").click();
 await wait(300);
 assert(await L("body").evaluate(n=>n.classList.contains("reading-max")));
 const after=await L("#workspace").boundingBox();
 assert(after.height>before.height);
 await snap("bayna-maximised");
 await B("Exit reading view").click();await wait(200);
 console.log("✓ independently selectable languages; both panels maximise ("+Math.round(before.height)+" → "+Math.round(after.height)+" px)");
 await B("Find match").click();await B("Find numbered references").click();
 await p.waitForFunction(()=>document.querySelectorAll(".match-results .record").length===3);
 await snap("bayna-matching-preview");
 // The second named match aligns the extra Arabic introductory part.
 await B("Select all shown").click();await B("Link selected").click();
 assert.equal(await L("#pin-count").innerText(),"3");
 assert.equal(await L("#reader-en .page").inputValue(),"1");assert.equal(await L("#reader-ar .page").inputValue(),"2");
 assert.equal(await L("#mode").innerText(),"Linked scrolling");
 await page("en",3);await L("#reader-en .scroller").evaluate(n=>n.scrollTop+=70);await wait(200);assert.equal(await L("#reader-ar .page").inputValue(),"4");
 console.log("✓ actual bilingual DOCX numbered alignment with an extra intro and linked navigation");
 // No engine model downloads are attempted in headless/offline capability probe.
 const native=await info();
 if(!native.voices.some(v=>v.local&&v.lang.startsWith("en"))){
  await L('#reader-en [data-do=read]').click();
  await p.waitForFunction(()=>document.querySelector("#toast").textContent.includes("No offline English voice"));
  console.log("✓ actual missing-local-voice rejection");
 }
 await openPair("pair-en.pdf","pair-ar.pdf");
 await L("#reader-en canvas").first().waitFor();await L("#reader-ar canvas").first().waitFor();
 await B("Find match").click();await B("Find numbered references").click();
 await p.waitForFunction(()=>document.querySelector(".match-results")?.parentElement?.innerText.match(/possible matches|No unique/));
 const count=await L(".match-results .record").count();assert(count>=2,"Arabic PDF text references should match; got "+count);
 await snap("bayna-pdf-match");console.log("✓ actual bilingual PDF reference matches: "+count);
 await B("Close").click();
 // Negative fixture: unnumbered unrelated PDF versus explicitly numbered Arabic file.
 await openPair("long.pdf","pair-ar.docx");
 const t=Date.now();await B("Find match").click();await B("Find numbered references").click();
 await p.waitForFunction(()=>document.querySelector(".match-results")?.parentElement?.innerText.includes("No unique"),null,{timeout:60000});
 assert.equal(await L(".match-results .record").count(),0);
 console.log("✓ 1,234-page unrelated comparison refused all matches in "+Math.round((Date.now()-t)/100)/10+"s");
 await B("Close").click();
 // Separate explicit simulation of browser speech/translation API contracts.
 // This is not a claim that any native synthesis/translation engine ran.
 const simulated=await browser.newContext({viewport:{width:1440,height:900},offline:true});
 simulated.on("request",r=>{if(!/^(file|blob|data):/.test(r.url()))external.push(r.url())});
 await simulated.addInitScript(()=>{
  let serial=0,paused=false;
  const local=[{name:"Local English",lang:"en-GB",localService:true},{name:"Local Arabic",lang:"ar-SA",localService:true}];
  Object.defineProperty(window,"SpeechSynthesisUtterance",{configurable:true,value:class{constructor(text){this.text=text}}});
  const words=[];
  Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{getVoices:()=>local,cancel(){serial++;paused=false},get paused(){return paused},pause(){paused=true},resume(){paused=false},speak(u){
   words.push({text:u.text,lang:u.lang,voice:u.voice.name,rate:u.rate});
   const ticket=++serial;const progress=[...u.text.matchAll(/\S+/g)].map(m=>m.index);
   setTimeout(()=>{if(ticket!==serial)return;u.onstart?.();let i=0;
    const id=setInterval(()=>{if(ticket!==serial){clearInterval(id);return}if(paused)return;if(i>=progress.length){clearInterval(id);u.onend?.();return}u.onboundary?.({charIndex:progress[i++]})},60)},40);
  }}});
  window.__utterances=words;
  Object.defineProperty(window,"Translator",{configurable:true,value:{availability:async()=>"available",create:async()=>({translate:async text=>{
   window.__translatedInput=text;
   if(text.includes("Careful readers"))return "يقارن القراء المتأنون كل فقرة بمصدرها ويتحققون من الكلمات غير المألوفة قبل الكتابة.";
   if(text.includes("oak tree"))return "تفقد شجرة البلوط أوراقها في كل خريف وتنمو لها أوراق جديدة عندما يحل الربيع.";
   return "يحمي الميناء قوارب الصيد من البحر الهائج أثناء عواصف الشتاء.";
  },destroy(){}})}});
 });
 const q=await simulated.newPage();q.on("pageerror",e=>errors.push(e.message));
 await q.goto(url);
 await q.locator("#book-en").setInputFiles(dir+"/pair-en.docx");
 await q.waitForFunction(()=>!document.querySelector("#sample").disabled);
 await q.locator("#book-ar").setInputFiles(dir+"/pair-ar.docx");
 await q.locator("#reader-en .sheet").first().waitFor();
 await q.locator("#reader-ar .sheet").first().waitFor();
 // Set a known linked point before reading the English paragraph.
 await q.locator("#reader-ar .page").fill("2");await q.locator("#reader-ar .page").press("Enter");
 await q.locator("#starts").click();
 const enText=q.locator("#reader-en .sheet .flow p").first();
 await enText.click({button:"right",position:{x:30,y:10}});
 await q.locator("#read-from").click();
 await q.waitForFunction(()=>document.querySelector("#reader-en .spoken")&&document.querySelector("#speech-status").textContent.includes("English"));
 assert(await q.locator("#reader-en").evaluate(n=>n.classList.contains("is-speaking")));
 assert.equal(await q.locator("#reader-ar .spoken").count(),0);
 const first=await q.evaluate(()=>__utterances[0]);
 assert(first.lang==="en-GB"&&first.voice==="Local English"&&first.text.includes("oak"));
 await q.waitForFunction(()=>CSS.highlights.has("bayna-reading-word"));
 await q.screenshot({path:dir+"/bayna-reading-highlight.png"});
 await q.locator("#speech-pause").click();await q.waitForFunction(()=>document.querySelector("#speech-pause").textContent==="Resume");
 await q.locator("#speech-pause").click();await q.locator("#speech-stop").click();
 assert.equal(await q.locator("#reader-en .spoken").count(),0);assert.equal(await q.evaluate(()=>CSS.highlights.has("bayna-reading-word")),false);
 console.log("✓ simulated local voice callback: exact selected paragraph, visible active side, progress, pause/resume/stop");
 // Match second source passage by meaning, do not claim native translator result.
 await q.locator("#reader-en .page").fill("2");await q.locator("#reader-en .page").press("Enter");
 const para=q.locator("#reader-en .sheet[data-page='2'] .flow p").first();
 await para.click({button:"right",position:{x:25,y:10}});
 await q.locator("#match-from").click();
 await q.getByRole("button",{name:"Find nearby by meaning",exact:true}).click();
 await q.waitForFunction(()=>document.querySelector(".match-results")?.parentElement?.innerText.match(/Compare these excerpts|No clear nearby/));
 const semanticCount=await q.locator(".match-results .record").count();
 assert.equal(semanticCount,0,"repeated near-identical target passages must be rejected as ambiguous");
 console.log("✓ simulated semantic search declines repeated near-identical passages");
 await q.goto(url);
 await q.locator("#book-en").setInputFiles(dir+"/semantic-en.docx");
 await q.waitForFunction(()=>!document.querySelector("#sample").disabled);
 await q.locator("#book-ar").setInputFiles(dir+"/semantic-ar.docx");
 await q.locator("#reader-en .sheet").first().waitFor();await q.locator("#reader-ar .sheet").first().waitFor();
 await q.locator("#reader-en .page").fill("2");await q.locator("#reader-en .page").press("Enter");
 await q.locator("#reader-en .sheet[data-page='2'] .flow p").first().click({button:"right",position:{x:25,y:10}});
 await q.locator("#match-from").click();await q.getByRole("button",{name:"Find nearby by meaning",exact:true}).click();
 await q.waitForFunction(()=>document.querySelector(".match-results")?.parentElement?.innerText.match(/Compare these excerpts|No clear nearby/));
 assert.equal(await q.locator(".match-results .record").count(),1,"known unique translated passage should be suggested");
 assert((await q.locator(".match-results").innerText()).includes("يقارن القراء"));
 assert((await q.evaluate(()=>__translatedInput)).includes("Careful readers"));
 await q.screenshot({path:dir+"/bayna-meaning-suggestion.png"});
 console.log("✓ simulated on-device translation API path uses actual extracted passage and uniquely verified matching fixture");
 // The same playback callbacks must track the original PDF text layer, not a
 // Word-only overlay. Use the genuine Arabic PDF fixture and its local voice.
 await q.goto(url);
 await q.locator("#book-en").setInputFiles(dir+"/pair-en.pdf");
 await q.waitForFunction(()=>!document.querySelector("#sample").disabled);
 await q.locator("#book-ar").setInputFiles(dir+"/pair-ar.pdf");
 await q.locator("#reader-ar canvas").first().waitFor();
 await q.locator("#reader-ar .page").fill("2");await q.locator("#reader-ar .page").press("Enter");
 await q.locator("#reader-ar .sheet[data-page='2'] .textLayer").waitFor();
 await q.locator("#reader-ar [data-do=read]").click();
 await q.waitForFunction(()=>document.querySelector("#reader-ar .textLayer .spoken")&&document.querySelector("#reader-ar .speech-band")&&/Arabic.* · Reading$/.test(document.querySelector("#speech-status").textContent));
 const arabicUtterance=await q.evaluate(()=>__utterances[0]);assert(arabicUtterance.lang==="ar-SA"&&/\p{Script=Arabic}/u.test(arabicUtterance.text));
 await q.screenshot({path:dir+"/bayna-pdf-reading.png"});
 await q.locator("#speech-stop").click();assert.equal(await q.locator("#reader-ar .textLayer .spoken").count(),0);
 console.log("✓ simulated Arabic local voice on the actual PDF: extracted Arabic utterance, visible original-text-layer line and clear stop");
 await simulated.close();
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log("✓ zero external document/network requests or uncaught page errors");
}finally{await browser.close()}
