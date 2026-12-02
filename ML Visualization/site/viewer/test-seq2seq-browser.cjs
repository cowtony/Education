const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const{pathToFileURL}=require('node:url'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const p=await browser.newPage({viewport:{width:1500,height:1100},reducedMotion:'reduce',acceptDownloads:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(pathToFileURL(path.join(__dirname,'demos/seq2seq/index.html')).href);
  await p.waitForFunction(()=>document.getElementById('seq-graph')?.dataset.ready==='true');
  const initial=await p.evaluate(()=>JSON.stringify(SEQ2SEQ_EXAMPLE));
  const labels=await p.locator('#model-navigation option').allTextContents();
  assert.equal(labels[labels.indexOf('Seq2Seq')-1],'LSTM');assert.equal(labels[labels.indexOf('Seq2Seq')+1],'Attention');
  for(const mode of ['teacher','generation','teacher']) {
   await p.selectOption('#seq-mode',mode);
   assert.equal(await p.locator('.seq-step').count(),7);
   const positions=await p.locator('.seq-frame').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.section,{x:+n.getAttribute('x'),y:+n.getAttribute('y'),width:+n.getAttribute('width')}])));
   assert(positions.encoder.x+positions.encoder.width<positions.decoder.x);assert.equal(positions.encoder.y,positions.decoder.y);
   const route=p.locator('.seq-route.context');assert.equal(await route.count(),1);
   assert.equal(await route.getAttribute('data-from'),'encoder.3');assert.equal(await route.getAttribute('data-to'),'decoder.1');
   assert.equal(await p.locator('.seq-route.feedback').count(),mode==='generation'?3:0);
   const inputs=await p.locator('[data-input^="D.input"]').evaluateAll(nodes=>nodes.map(n=>n.dataset.token));
   assert.deepEqual(inputs,mode==='teacher'?['<BOS>','le','chat','dort']:['<BOS>','ŷ_1','ŷ_2','ŷ_3']);
   assert.equal(await p.locator('.seq-route[data-from-state="h"]').count(),4,'Vocabulary heads read h, not c');
   const problems=await p.evaluate(()=>{
    const texts=[...document.querySelectorAll('.seq-diagram text')].map(e=>({text:e.textContent,rect:e.getBoundingClientRect()}));
    const errors=[];
    for(const line of document.querySelectorAll('.seq-route')){
      if(getComputedStyle(line).fill!=='none')errors.push('Filled line');
      const m=line.getScreenCTM();
      for(let d=0;d<line.getTotalLength();d+=4){const q=line.getPointAtLength(d),p=new DOMPoint(q.x,q.y).matrixTransform(m);const hit=texts.find(({rect:r})=>p.x>r.left+1&&p.x<r.right-1&&p.y>r.top+1&&p.y<r.bottom-1);if(hit){errors.push('Line covers '+hit.text);break;}}
    }
    return errors;
   });assert.deepEqual(problems,[]);
   await p.screenshot({path:'/tmp/seq2seq-'+mode+'.png'});
  }
  const download=p.waitForEvent('download');await p.locator('#seq-export').click();const svg=fs.readFileSync(await(await download).path(),'utf8');
  assert(svg.includes('encoder.3')&&svg.includes('decoder.1'));assert(!/\p{Script=Han}/u.test(svg));
  for(const width of [390,320]){await p.setViewportSize({width,height:844});await p.locator('#seq-fit').click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await p.screenshot({path:'/tmp/seq2seq-mobile-'+width+'.png'});}
  assert.equal(await p.evaluate(()=>JSON.stringify(SEQ2SEQ_EXAMPLE)),initial);assert.deepEqual(errors,[]);
  console.log('PASS Seq2Seq teacher/generation routes, labels, navigation, mobile and SVG export');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
