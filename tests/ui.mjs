import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {pathToFileURL} from "node:url";
const tmp=process.env.TESTDIR;
if(!tmp)throw Error("Set TESTDIR to the test fixture directory.");
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:["--disable-dev-shm-usage","--disable-gpu"]});
const errors=[],external=[];
const app=pathToFileURL(process.env.APP_FILE||"dist/Bayna.html").href;
const context=await browser.newContext({acceptDownloads:true,viewport:{width:1366,height:850},offline:true});
const p=await context.newPage();
console.log("Browser",await browser.version());
p.setDefaultTimeout(6500);
p.on("pageerror",e=>{errors.push(e.message);console.log("page error:",e)});
p.on("console",m=>{if(m.type()==="error"){console.log(m.text().slice(0,190));errors.push(m.text().slice(0,190))}});
context.on("request",r=>{if(!/^(file|blob|data):/.test(r.url()))external.push(r.url())});
p.on("dialog",d=>d.accept());
const L=s=>p.locator(s),B=name=>p.getByRole("button",{name,exact:true});
const hit=async s=>L(s).click(), ready=async s=>L(s).first().waitFor({state:"visible"});
const snap=name=>p.screenshot({path:tmp+"/"+name+".png"});
const wait=async(ms=125)=>p.waitForTimeout(ms);
const text=async s=>L(s).innerText();
const book=async(k,file)=>{
 await L("#book-"+k).setInputFiles(file.startsWith("./")?file:tmp+"/"+file);
 await p.waitForFunction(()=>!document.querySelector("#sample").disabled);
 await wait(30);
};
const enter=async(s,t)=>{await L(s).fill(String(t));await L(s).press("Enter");await wait()};
const page=async(k,n)=>enter("#reader-"+k+" .page",n);
const zoom=async(k,n)=>enter("#reader-"+k+" .zoom",n+"%");
const value=async k=>Number(await L("#reader-"+k+" .page").inputValue());
const current=async k=>L("#reader-"+k+" .scroller").evaluate(n=>n.scrollTop);
const scroll=async(k,y)=>{await L("#reader-"+k+" .scroller").evaluate((n,y)=>{n.scrollTop=y},y);await wait()};
const readerFocus=k=>L("#reader-"+k+" .scroller").focus();
const clickLine=async(k,y,shift=false)=>{
 const b=await L("#reader-"+k+" .scroller").boundingBox();
 if(shift)await p.keyboard.down("Shift");
 await p.mouse.click(b.x+b.width*.43,b.y+y);
 if(shift)await p.keyboard.up("Shift");
 await wait();
};
const download=async fn=>{
 const [d]=await Promise.all([p.waitForEvent("download"),fn()]);
 return fs.readFile(await d.path(),"utf-8");
};
const save=async()=>JSON.parse(await download(()=>p.keyboard.press("Control+s")));
const search=async(en,ar)=>{
 await L('#panel input[lang=en]').fill(en||"");
 await L('#panel input[lang=ar]').fill(ar||"");
 await B("Search").click();
 await p.waitForFunction(()=>/^(English|Arabic):/.test(document.querySelector("#panel .search-status")?.textContent||""),null,{timeout:30000});
 return text("#panel .search-status");
};
const near=(a,b,e=.003)=>assert(Math.abs(a-b)<e,"Expected "+a+" close to "+b);
async function step(label,fn){await fn();console.log("✓",label)}
async function load(){await p.goto(app);await ready("#sample")}
async function sample(){await hit("#sample");await ready("#reader-en canvas");await ready("#reader-ar canvas")}
async function dismissDrawer(){if(await L("#close-drawer").isVisible())await hit("#close-drawer")}
async function checkDraft(expected){assert.equal(await L("#desk").evaluate(n=>n.classList.contains("aligning")),expected)}
async function checkLink(expected){assert.equal(await L("#desk").evaluate(n=>n.classList.contains("linked")),expected)}
try{
 await step("Offline entry point with no former note controls or hotkeys",async()=>{
  await load();await snap("v11-home");await sample();
  assert.equal(await text("#reader-ar .total"),"/ 2");assert.equal(await text("#reader-en .total"),"/ 3");
  assert.equal(await text("#mode"),"Separate scrolling");
  assert.equal(await p.getByRole("button",{name:/\bnotes?\b/i}).count(),0);
  for(const key of ["n","j","p"])await p.keyboard.press(key);
  assert.equal(await L("dialog[open]").count(),0);
  await snap("v11-reading");
 });
 await step("Separate page movement; RTL pan and zoom; cancel direct alignment without losing either position",async()=>{
  await page("en",2);await zoom("ar",125);assert.equal(await value("en"),2);assert.equal(await value("ar"),1);
  const pan=await L("#reader-ar .scroller").evaluate(n=>n.scrollLeft);
  assert(pan>35,"Zoomed Arabic opens on the right edge.");
  const before=await save();
  await readerFocus("en");await p.keyboard.press("a");await checkDraft(true);
  await clickLine("en",250);await clickLine("ar",380);await snap("v11-aligning");await hit("#cancel-align");
  await checkDraft(false);
  const after=await save();assert.deepEqual(before.position,after.position);assert.deepEqual(before.pan,after.pan);
  await clickLine("ar",272,true);assert((await save()).position.ar>.1);
 });
 await step("Link matched lines at unequal offsets; move either book and adjust only one with Alt",async()=>{
  await hit("#align");await clickLine("en",260);await clickLine("ar",316);
  await readerFocus("ar");await p.keyboard.press("Enter");await checkLink(true);assert.equal(await text("#pin-count"),"1");
  const locked=await save();assert(locked.pins[0].en>1.1);assert(locked.pins[0].ar>.3);assert.equal(locked.position.en,locked.pins[0].en);
  const a=await current("ar");await L("#reader-en .scroller").hover();await p.mouse.wheel(0,93);await wait(220);
  assert((await current("ar"))>a+80);
  const en=await current("en"),ar=await current("ar");
  await readerFocus("ar");await p.keyboard.press("Alt+ArrowDown");await wait();
  await checkLink(false);assert((await current("ar"))>ar);assert.equal(await current("en"),en);
 });
 await step("Add a second pair, interpolate in both directions, safely refuse a crossed match",async()=>{
  await page("en",3);await page("ar",2);await hit("#starts");await checkLink(true);
  const state=await save();assert.equal(state.pins.length,2);
  const x=(2+state.pins[0].en)/2,y=(1+state.pins[0].ar)/2;
  const h=await L('#reader-en .sheet[data-page="3"]').evaluate(n=>n.offsetHeight);
  await scroll("en",h+18+(x-1)*h);
  const mid=await save();near(mid.position.en,x);near(mid.position.ar,y);
  await page("ar",2);assert.equal(await value("en"),3);
  await B("Move only Arabic up").click();await wait();await checkLink(false);
  await page("en",1);await hit("#link");assert.match(await text("#toast"),/cross/i);
  assert.equal(await text("#pin-count"),"2");
  await hit("#pins");await L("#panel .record>button").first().click();await checkLink(true);
  await dismissDrawer();
 });
 await step("One-side search moves independently even when linked; find separate Arabic and English phrases",async()=>{
  const prev=await save();
  await p.keyboard.press("Control+f");
  const result=await search("proofreader","الْمُرَاجِع");
  assert.match(result,/English: 1 match/);assert.match(result,/Arabic: 1 match/);
  const match=L("#panel .result-group").nth(0).locator(".record button").first();
  await match.click();await ready("#reader-en .textLayer .hit");
  await checkLink(false);near((await save()).position.ar,prev.position.ar);
  const en=(await save()).position.en;
  await L("#panel .result-group").nth(1).locator(".record button").first().click();
  await ready("#reader-ar .textLayer .hit");near((await save()).position.en,en);
  await snap("v11-search");
  await p.keyboard.press("Escape");await p.keyboard.press("Control+f");
  assert.equal(await L("#panel input[lang=en]").inputValue(),"proofreader");
  await dismissDrawer();
 });
 let saved;
 await step("Pointer and keyboard divider, pane swap in tab order, guide keeps reading positions",async()=>{
  const start=await save(), box=await L("#splitter").boundingBox();
  await p.mouse.move(box.x+box.width*.52,box.y+box.height*.5);await p.mouse.down();
  await p.mouse.move(box.x+185,box.y+box.height*.5,{steps:8});await p.mouse.up();await wait();
  assert(Number(await L("#splitter").getAttribute("aria-valuenow"))>=63);
  await L("#splitter").press("Home");assert.equal(await L("#splitter").getAttribute("aria-valuenow"),"28");
  await L("#splitter").press("ArrowRight");assert(Number(await L("#splitter").getAttribute("aria-valuenow"))>28);
  await L("#splitter").press("Enter");assert.equal(await L("#splitter").getAttribute("aria-valuenow"),"50");
  await L("#splitter").press("Shift+ArrowRight");
  await hit("#swap");assert.equal(await L("#pair > :first-child").getAttribute("id"),"reader-ar");
  assert.equal(await L("#splitter").getAttribute("aria-controls"),"reader-ar");
  await L("#guide").fill("26");saved=await save();
  assert.equal(saved.guide,.26);assert.equal(saved.split,.6);assert.equal(saved.reverse,true);
  near(saved.position.en,start.position.en);near(saved.position.ar,start.position.ar);
  assert.equal(saved.version,2);assert.equal("notes" in saved,false);
  await fs.writeFile(tmp+"/paired.bayna.json",JSON.stringify(saved));await hit("#new");
 });
 await step("Resume session exactly; refuse different books and round-trip view settings",async()=>{
  await L("#review-file").setInputFiles(tmp+"/paired.bayna.json");await ready("#pending");
  await book("en","scan.pdf");assert.match(await text("#load-status"),/not the saved/);
  await sample();
  const restored=await save();
  assert.deepEqual(restored,saved);
  await hit("#new");
 });
 const legacy=await fs.readFile(tmp+"/legacy.bayna.json","utf-8");
 const old=JSON.parse(legacy);
 await step("Open a version-1-format fixture and save only positions, view settings and matches into 1.2",async()=>{
  await L("#review-file").setInputFiles(tmp+"/legacy.bayna.json");await ready("#pending");await sample();
  assert.match(await text("#saved"),/Older session/);
  assert.match(await text("#toast"),/Only positions, matching points and view settings/);
  const v2=await save();
  for(const n of ["position","pins","zoom","pan","linked","reverse","guide","line","files"])assert.deepEqual(v2[n],old[n],n);
  assert.equal(v2.version,2);assert.equal(v2.split,.5);assert.equal("notes" in v2,false);
  assert(!JSON.stringify(v2).includes("Synthetic legacy note"));
  assert.equal(await fs.readFile(tmp+"/legacy.bayna.json","utf-8"),legacy);
  await hit("#new");
 });
 await step("Optional browser restore and forget leave the legacy copy untouched and do not reopen it",async()=>{
  const v1="bayna:v1:"+old.files.en.hash+":"+old.files.ar.hash;
  const v2="bayna:v2:"+old.files.en.hash+":"+old.files.ar.hash;
  await p.evaluate(({v1,legacy})=>localStorage.setItem(v1,legacy),{v1,legacy});
  await sample();await B("Resume").click();await wait(550);
  const stored=await p.evaluate(key=>localStorage.getItem(key),v2);
  assert(stored&&!stored.includes("Synthetic legacy note")&&JSON.parse(stored).pins.length===1);
  await hit("#session");await B("Forget browser copy").click();await B("Forget").click();
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),v1),legacy);
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),v2),null);
  await save();await hit("#new");await sample();assert.equal(await L("dialog[open]").count(),0);
  await hit("#new");
 });
 await step("Malformed, oversized, scan and attacker-controlled PDF links stay local",async()=>{
  for(const f of ["wrong.pdf","wrong2.pdf","bad.docx","dtd.docx","large.docx"]){
    await book("ar",f);assert(await L("#load-status.error").count()===1,f);
  }
  await L("#review-file").setInputFiles(tmp+"/bad.bayna.json");await ready("#load-status.error");
  await book("en","link.pdf");await book("ar","scan.pdf");await ready("#reader-ar .info");
  assert.match(await text("#reader-ar .info"),/no text/i);
  assert.equal(await L(".sheet a").count(),0);await clickLine("en",170);
  await hit("#find");assert.match(await search("","example"),/0 matches.*1 page without text/);
  await dismissDrawer();await hit("#new");
 });
 await step("Genuine DOCX headings and input numerals, PDF internal bookmark precise top, mixed layout",async()=>{
  await book("en","outline.pdf");await book("ar","ar.docx");await ready("#reader-ar .flow");
  assert.equal(await L("#reader-ar .flow p").first().evaluate(n=>getComputedStyle(n).direction),"rtl");
  await page("en","۲");assert.equal(await value("en"),2);
  await B("Arabic contents").click();await ready("#panel .contents-row");assert.match(await text("#panel"),/المراجعة 3/);
  await L("#panel input").fill("المراجعة 3");assert.equal(await L("#panel .contents-row").count(),1);
  await L("#panel .contents-row button").first().click();await wait();assert.equal(await value("ar"),3);assert.equal(await value("en"),2);
  await B("English").click();await ready("#panel .contents-row");
  await L("#panel input").fill("Practice");
  assert.equal(await L("#panel .contents-row").count(),1);await L("#panel .contents-row button").first().click();
  await wait();assert.equal(await value("en"),3);
  const mid=(await save()).position.en;assert(mid>2.38&&mid<2.55,"PDF bookmark vertical offset: "+mid);
  await dismissDrawer();await hit("#starts");assert.equal((await save()).pins[0].en,2);
  await hit("#pins");await B("Edit").click();await L("#modal-body input").fill("Third section");
  await B("Save name").click();assert.match(await text("#panel"),/Third section/);
  await B("Clear alignment").click();await B("Clear matches").click();await checkLink(false);
  await dismissDrawer();await save();await hit("#new");
 });
 await step("Jump and search in a 1,234-page variable-height PDF using virtual canvases",async()=>{
  await book("en","long.pdf");await book("ar","en.docx");await ready("#reader-en canvas");
  for(const n of [980,22,1,1212,1234]){
    await page("en",n);await ready('#reader-en article[data-page="'+n+'"] canvas');
    const cv=await L('#reader-en article[data-page="'+n+'"] canvas').evaluate(el=>el.height/el.width);
    assert(Math.abs(cv-[690,800,500,980][(n-1)%4]/450)<.01);
    assert.equal(await value("en"),n);assert(await L("#reader-en canvas").count()<=4);
  }
  const t=Date.now();await hit("#find");assert.match(await search("Last checkpoint",""),/1 match\./);
  await L("#panel .result-group").nth(0).locator(".record button").first().click();assert.equal(await value("en"),1234);
  console.log("  Whole-book search",Date.now()-t,"ms in this environment");
  await dismissDrawer();await hit("#new");
 });
 await step("320 px and 390 px touch-sized views, guide and keyboard resizing, errors and network",async()=>{
  for(const width of [320,390,720]){
    await p.setViewportSize({width,height:844});
    await sample();await hit("#align");
    await checkDraft(true);await snap("v11-width-"+width);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const controls=await L("#cancel-align").boundingBox();assert(controls.x+controls.width<=width+1);
    const vertical=width>620;assert.equal(await L("#splitter").getAttribute("aria-orientation"),vertical?"vertical":"horizontal");
    await L("#splitter").press(vertical?"ArrowRight":"ArrowDown");assert(Number(await L("#splitter").getAttribute("aria-valuenow"))>50);
    await hit("#cancel-align");await p.keyboard.press("?");await ready("#modal[open]");await p.keyboard.press("Escape");
    await hit("#new");
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 });
 console.log("All browser checks passed.");
} catch(e){
 console.error(e.message);console.error((await p.locator("body").innerText()).slice(0,1200));
 await snap("failure");throw e;
} finally{await browser.close()}
