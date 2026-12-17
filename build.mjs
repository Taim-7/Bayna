import {build} from "esbuild";
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
const utf=p=>readFileSync(p,"utf8"),b64=p=>readFileSync(p).toString("base64");
const pdf="node_modules/pdfjs-dist/";
const binary={};
let licenses=["Mozilla PDF.js 6.5.438 © Mozilla Foundation (reader bundled and minified; adapted text-layer styles).",utf(pdf+"LICENSE"),utf("assets/Noto-LICENSE"),utf("assets/Liberation-LICENSE")];
for(const [folder,key] of [["cmaps","cMapUrl"],["standard_fonts","standardFontDataUrl"],["wasm","wasmUrl"]]){
  binary[key]={};
  for(const file of readdirSync(pdf+folder).sort()){
    if(/quickjs/i.test(file))continue;
    const path=pdf+folder+"/"+file;
    if(file.startsWith("LICENSE"))licenses.push(folder+"/"+file+"\n"+utf(path));
    else if(/\.(ttf|pfb|bcmap|wasm)$/.test(file))binary[key][file]=b64(path);
  }
}
const contents={binary,licenses:licenses.join("\n\n"),worker:b64(pdf+"build/pdf.worker.min.mjs"),demo:{ar:b64("assets/ar.pdf"),en:b64("assets/en.pdf")}};
const {outputFiles}=await build({entryPoints:["src/app.mjs"],bundle:true,write:false,format:"esm",minify:true,legalComments:"inline",platform:"browser",target:"chrome128",charset:"utf8"});
const js=("const BAYNA_RESOURCES="+JSON.stringify(contents)+";\n"+outputFiles[0].text).replace(/<\/script/gi,"<\\/script").replace(/\r\n?/g,"\n");
const hash=createHash("sha256").update(js).digest("base64");
const logo='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="11" fill="#155946"/><path d="M7 9Q13 8 18 12V31Q14 27 7 27Z" fill="#f3faf3"/><path d="M33 9Q27 8 22 12V31Q26 27 33 27Z" fill="#e9c68b"/><path d="M12 19H28" stroke="#155946" stroke-width="2.2" stroke-linecap="round"/></svg>';
const css=utf("src/app.css").replace("ARABIC_FONT",b64("assets/NotoNaskhArabic-Regular.ttf"));
let html=utf("src/app.html").replace("APP_HASH",hash).replace("APP_ICON",encodeURIComponent(logo)).replace("BRAND_ICON",logo).replace("APP_STYLE",()=>css).replace("APP_SCRIPT",()=>js);
const out=process.env.BAYNA_OUT_DIR||"dist";
mkdirSync(out,{recursive:true});
writeFileSync(join(out,"Bayna.html"),html);
console.log("Bayna 1.1.0:",Buffer.byteLength(html),"bytes |",createHash("sha256").update(html).digest("hex"));
