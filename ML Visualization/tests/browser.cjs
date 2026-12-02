/* Optional real-browser acceptance: existing Chrome and Playwright only. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const repository=path.resolve(__dirname,'../..');
async function main(){
  const {serve}=await import(pathToFileURL(path.join(repository,'scripts/serve-pages.mjs')));
  const {emptyState,recordProgress}=await import(pathToFileURL(path.join(repository,'ML Infra/site/lib/model.mjs')));
  const server=await serve({prefix:'/Education/'});
  const base='http://127.0.0.1:'+server.address().port+'/Education/';
  const diagrams=base+'ml-visualization/';
  const lessons=JSON.parse(fs.readFileSync(path.join(repository,'_site/ml-visualization/lessons.json'),'utf8'));
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1020},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    page.on('requestfailed',r=>errors.push(r.url()));
    await page.route('**/*',r=>{
      if(!r.request().url().startsWith(base)){errors.push('Unexpected outside request: '+r.request().url());return r.abort();}
      return r.continue();
    });
    await page.goto(base);await page.waitForSelector('#author-list summary');
    const progress=emptyState();
    const saved=recordProgress(progress,'wangshusen-recommender-systems',{videoId:'5dTOPen28ts',index:0,position:123,duration:300,rate:1.5,completed:false},Date.now());
    await page.evaluate(state=>localStorage.setItem('education.ml-infra.progress.v1',JSON.stringify(state)),saved);
    const initial=await page.evaluate(()=>localStorage.getItem('education.ml-infra.progress.v1'));
    await page.locator('.diagram-link').click();await page.waitForURL(diagrams);
    await page.waitForSelector('body[data-ready="true"]');
    assert.equal(await page.locator('.card').count(),lessons.length);
    await page.locator('#topic-search').fill('attention');
    assert((await page.locator('.card').count())<lessons.length);
    await page.locator('#topic-search').fill('');
    for(const lesson of lessons){
      await page.goto('about:blank');await page.goto(diagrams+lesson.path);
      if(['backprop','bptt'].includes(lesson.id)){
        await page.waitForSelector('#lesson-graph[data-ready="true"]');
        assert.equal(await page.locator('body').getAttribute('data-lesson'),lesson.id==='bptt'?'rnn':'chain');
        if(lesson.id==='backprop')await page.locator('#sgd-step').click();
      }else if(lesson.id==='optimizers'){
        await page.waitForSelector('#optimizer-demo[data-ready="true"]');
        await page.locator('#optimizer-method').selectOption('momentum');
        await page.locator('#optimizer-step').click();
        assert.equal(await page.locator('#optimizer-demo').getAttribute('data-step'),'1');
      }else if(lesson.id==='function-fit'){
        await page.waitForSelector('#function-fit-demo[data-ready="true"]');
        await page.locator('#fit-activation').selectOption('sigmoid');
      }else if(lesson.id==='seq2seq'){
        await page.waitForSelector('#seq-graph[data-ready="true"]');
        await page.locator('#seq-mode').selectOption('generation');
      }else if(lesson.id==='din'){
        await page.waitForSelector('#din-graph[data-ready="true"]');
        await page.locator('#candidate-choice').selectOption('5');
      }else if(['attention','self-attention','multihead-attention','transformer'].includes(lesson.id)){
        await page.waitForSelector('#attention-graph[data-ready="true"]');
        await page.locator('#query-choice').selectOption(lesson.id==='attention'?'d':lesson.id==='transformer'?'position-2':'position-3');
      }else{
        await page.waitForSelector('#model-atlas-root[data-state="ready"]');
        if(lesson.id==='rnn'){
          await page.locator('#rnn-batch-size').selectOption('1');
          await page.waitForSelector('#model-atlas-root[data-state="ready"]');
        }
      }
      await page.waitForSelector('[data-public-home]');
      assert.equal(await page.locator('#model-navigation option').count(),new Set(lessons.map(item=>item.repo)).size);
      const values=await page.locator('#model-navigation option').evaluateAll(items=>items.map(n=>n.value));
      assert(values.every(url=>url.startsWith(diagrams+'viewer/demos/')));
      assert.equal(await page.evaluate(()=>localStorage.getItem('education.ml-infra.progress.v1')),initial);
      await page.locator('[data-public-home]').click();
      await page.waitForURL(diagrams+'index.html');
      await page.waitForSelector('body[data-ready="true"]');
      console.log('PASS public lesson: '+lesson.label);
    }
    await page.evaluate(()=>document.querySelectorAll('img').forEach(n=>n.loading='eager'));
    await page.waitForFunction(()=>[...document.images].every(n=>n.complete&&n.naturalWidth>0));
    await page.screenshot({path:'/tmp/education-ml-visualization.png',fullPage:true});
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.locator('.video-link').click();await page.waitForURL(base);
      await page.waitForSelector('#author-list summary');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await page.evaluate(()=>localStorage.getItem('education.ml-infra.progress.v1')),initial);
      await page.locator('.diagram-link').click();await page.waitForSelector('body[data-ready="true"]');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS combined Pages prefix, home navigation, mobile layouts and unchanged video progress; no outside requests');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1});
