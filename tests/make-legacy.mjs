import {chromium} from "playwright-core";
import {pathToFileURL} from "node:url";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:["--disable-gpu","--disable-dev-shm-usage"]});
const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1300,height:810}});
try{
 await p.goto(pathToFileURL(process.env.BAYNA_OLD_APP).href);
 await p.locator("#sample").click();
 await p.locator("#reader-en canvas").first().waitFor();
 await p.locator("#reader-en .page").fill("2");await p.locator("#reader-en .page").press("Enter");
 const a=await p.locator("#reader-ar .scroller").boundingBox();
 await p.keyboard.down("Shift");await p.mouse.click(a.x+180,a.y+270);await p.keyboard.up("Shift");
 await p.locator("#mark").click();await p.locator("#modal-body input").fill("Moved preface");await p.getByRole("button",{name:"Pin and link",exact:true}).click();
 await p.locator("#reader-ar .zoom").fill("140%");await p.locator("#reader-ar .zoom").press("Enter");
 await p.locator("#note").click();await p.locator("textarea").fill("Synthetic legacy note that must never be copied.");
 await p.getByRole("button",{name:"Add note",exact:true}).click();
 const [save]=await Promise.all([p.waitForEvent("download"),p.locator("#save").click()]);
 const data=await fs.readFile(await save.path());
 const json=JSON.parse(data);
 assert.equal(json.version,1);assert.equal(json.zoom.ar,140);assert.equal(json.notes.length,1);assert.equal(json.pins.length,1);
 await fs.writeFile(process.env.TESTDIR+"/legacy.bayna.json",data);
 console.log("Confirmed Bayna 1.0 creates a version-1 session with old notes, a named match, and independent zoom.");
}finally{await browser.close()}
