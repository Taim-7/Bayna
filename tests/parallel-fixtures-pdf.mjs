import {chromium} from "playwright-core";
import {join} from "node:path";
const b=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-gpu","--no-sandbox","--disable-dev-shm-usage"]});
try{
 const p=await b.newPage();
 const passages=["تفقد شجرة البلوط أوراقها في كل خريف وتنمو لها أوراق جديدة عندما يحل الربيع.","يقارن القراء المتأنون كل فقرة بمصدرها ويتحققون من الكلمات غير المألوفة قبل الكتابة.","يحمي الميناء قوارب الصيد من البحر الهائج أثناء عواصف الشتاء."];
 await p.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@page{size:450pt 680pt;margin:45pt} section{break-after:page} section:last-child{break-after:auto} h2{font-size:20pt;margin-bottom:60pt}p{font-size:17pt;font-family:"Noto Naskh Arabic"}</style></head><body><section><p>مقدمة إضافية لا تتصل بالفصول.</p></section>${passages.map((x,i)=>"<section><h2>القسم "+(i+1)+"</h2><p>"+x+"</p></section>").join("")}</body></html>`);
 await p.pdf({path:join(process.env.TESTDIR,"pair-ar.pdf"),preferCSSPageSize:true});
}finally{await b.close()}
