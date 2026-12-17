import {chromium} from 'playwright-core';
import fs from "node:fs";
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:["--disable-dev-shm-usage","--disable-gpu"]});
const p=await browser.newPage();
const art={
en:[
["Reading with care","A proofreader reads with a pencil nearby, but does not reach for it straight away. The first task is to understand what the writer means.","A reader may notice an unfamiliar word and still understand the whole sentence. The harder mistake to spot is a familiar word that carries a different meaning here.","A small example","The Arabic word ʿayn can mean an eye or a spring of water. The sentence tells us which one to choose."],
["An added line","A translator may need two sentences where the writer used one. A longer paragraph, by itself, does not tell us anything has been added.","Compare the thought, not the length. Look for a missing condition or a change in who is speaking. Both can be easy to miss when every word sounds natural.","Returning to a passage","Keep a note of the first words on each side. When the pages stop lining up, use these words to find the passage again."],
["One last reading","Read the translation without looking at the original. A sentence that seemed clear with both books open may be hard to follow on its own.","Then return to the Arabic. Has the meaning changed? Is there an unexplained name, a missing exception, or a note that belongs to the author rather than the translator?","Before closing the book","Resolve the points you are sure about. Leave the others open for another reading."]
],
ar:[
["القراءة المتأنية","يقرأ المراجع والقلم قريب منه، ولا يسارع إلى استعماله. فأول ما عليه أن يفهم مراد الكاتب.","قد يرى القارئ كلمة غريبة ويفهم معنى الجملة كلها. وإنما يخفى عليه الخطأ في كلمة مألوفة أُريد بها هنا معنى آخر.","مثال صغير","تأتي كلمة «عين» بمعنى العين التي يُبصَر بها، وتأتي بمعنى نبع الماء، ويُعرَف المراد من سياق الكلام.","زيادة سطر","قد يحتاج المترجم إلى جملتين لأداء معنى جملة واحدة. وطول الفقرة وحده لا يدل على أنه زاد شيئًا."],
["العودة إلى النص","قارن المعنى ولا تقارن طول الكلام. وانظر هل سقط شرط أو تغيّر المتكلم. فقد يخفى هذا وذاك إذا كان الكلام سلسًا.","دوّن أول الكلمات في الموضعين. فإذا اختلف ترتيب الصفحات هَدَتْك الكلمات إلى موضعك من الكتاب.","قراءة أخيرة","اقرأ الترجمة من غير أن تنظر في الأصل. فرب جملة بدت واضحة والكتابان مفتوحان، فإذا قرأتها وحدها عسر عليك فهمها.","ثم ارجع إلى العربية. هل تغير المعنى؟ وهل بقي اسم لم يُبيَّن، أو سقط استثناء، أو كان التعليق للمؤلف من دون المترجم؟","قبل إغلاق الكتاب","أنهِ مراجعة ما استبان لك ودع ما بقي لقراءة أخرى."]
]};
for(const lang of ["ar","en"]){
  const rtl=lang==="ar";
  const html='<!doctype html><html lang="'+lang+'" dir="'+(rtl?'rtl':'ltr')+'"><style>@page{size:510pt 735pt;margin:0} *{box-sizing:border-box}body{color:#202e32;margin:0;padding:0;font: '+(rtl?'19pt/1.67 "Noto Naskh Arabic"':'16pt/1.58 "Liberation Serif"')+'}section{padding:38pt 44pt 45pt;position:relative;break-before:page;}section:first-of-type{break-before:auto}label{font:11pt "Liberation Sans";letter-spacing:1.7pt;color:#577b6e;display:block;border-bottom:1pt solid #d3dcd5;padding-bottom:12pt}h1,h2{color:#185a49;font-weight:normal}h1{font-size:29pt;margin:16pt 0 10pt}h2{font-size:21pt;margin:12pt 0 5pt}p{margin:0 0 11pt}small{position:absolute;top:690pt;left:45pt;right:45pt;text-align:center;font:11pt "Liberation Serif";color:#5f6764}</style>'+art[lang].map((parts,i)=>'<section><label dir="ltr">BAYNA &nbsp; / &nbsp; '+(rtl?'ARABIC':'ENGLISH')+' &nbsp; · &nbsp; SAMPLE</label>'+parts.map((t,j)=>{let tag=j===0?'h1':t.length<35?'h2':'p';return '<'+tag+'>'+t+'</'+tag+'>'}).join('')+'<small>'+(i+1)+'</small></section>').join('')+'</html>';
  await p.setContent(html); await p.evaluate(()=>document.fonts.ready);
  await p.pdf({path:"assets/"+lang+".pdf",printBackground:true,preferCSSPageSize:true});
}
await browser.close();
