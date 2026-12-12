const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const M=require('./optimizers-math.js');
const url=process.env.OPTIMIZERS_URL||pathToFileURL(path.join(__dirname,'demos/optimizers/index.html')).href;
const close=(a,b)=>a.forEach((x,i)=>assert(Math.abs(x-b[i])<1e-9));
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1080},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()));
    await page.route('**/*',route=>{
      const request=route.request().url();
      if(!request.startsWith('file:')&&new URL(request).origin!==new URL(url).origin){errors.push('Outside request: '+request);return route.abort();}
      return route.continue();
    });
    await page.goto(url);await page.waitForSelector('#optimizer-demo[data-ready="true"]');
    const values=id=>page.locator('#'+id+' .vector-cell').evaluateAll(ns=>ns.map(n=>Number(n.dataset.value)));
    const theta=()=>page.locator('[data-current-parameters]').evaluate(n=>JSON.parse(n.dataset.currentParameters));
    const step=()=>page.locator('#optimizer-step').click();
    await page.locator('#optimizer-scenario').selectOption('sparse');await page.locator('#optimizer-method').selectOption('adagrad');
    assert.equal(await page.locator('#multiplier-vector .unused-multiplier strong').textContent(),'unused');
    assert.match(await page.locator('#multiplier-vector .unused-multiplier').getAttribute('title'),/update = 0/);
    for(let i=0;i<9;i++)await step();
    assert.equal((await theta())[1],2);assert.equal((await values('gradient-vector'))[1],0);
    const beforeRare=await theta();await step();
    close(await theta(),M.simulate({scenario:'sparse',method:'adagrad'},10).at(-1).theta);
    close(await values('gradient-vector'),[0,2]);assert.match(await page.locator('#optimizer-batch-sample').textContent(),/rare feature/);
    assert.equal(await page.locator('#optimizer-batch-cycle [aria-current]').textContent(),'R');
    const multiplier=await values('multiplier-vector');assert(multiplier[1]>multiplier[0]);
    await page.locator('#optimizer-back').click();close(await theta(),beforeRare);
    assert.equal(await page.locator('#optimizer-batch-cycle [aria-current]').textContent(),'F');await step();
    await page.screenshot({path:'/tmp/optimizers-sparse.png',fullPage:true});

    await page.locator('#optimizer-scenario').selectOption('noisy');await page.locator('#optimizer-method').selectOption('gd');
    assert.equal(await page.locator('#optimizer-demo').getAttribute('data-step'),'0');close(await theta(),[4,2]);
    assert.equal(await page.locator('#optimizer-rule-title').textContent(),'SGD');
    assert.match(await page.locator('#optimizer-objective').textContent(),/Minimum 6.25/);
    close(await values('gradient-vector'),[2,4]);close(await values('full-gradient-vector'),[4,8]);
    await step();close(await theta(),[3.8,1.6]);
    assert.equal(Number(await page.locator('#loss-before').textContent()),22.25);
    assert.equal(Number(await page.locator('#loss-after').textContent()),18.59);
    assert.match(await page.locator('#optimizer-batch-loss').textContent(),/4 → 2.34/);
    await page.locator('#optimizer-method').selectOption('adam');for(let i=0;i<8;i++)await step();
    assert.equal(await page.locator('#optimizer-batch-cycle [aria-current]').textContent(),'4');
    await page.locator('#optimizer-compare').check();assert.equal(await page.locator('[data-trajectory]').count(),4);
    await page.screenshot({path:'/tmp/optimizers-noisy.png',fullPage:true});

    // Each 2D contour and 3D height must use the selected full-data objective.
    for(const scenario of ['sparse','noisy','valley']){
      await page.locator('#optimizer-scenario').selectOption(scenario);
      await page.locator('#optimizer-view-2d').click();
      const contourValues=await page.evaluate(()=>{
        const rect=document.querySelector('#optimizer-area rect'),c=MLVisualizationOptimizers.config({scenario:document.getElementById('optimizer-scenario').value});
        return [...document.querySelectorAll('[data-loss-level]')].map(n=>({level:Number(n.dataset.lossLevel),
          horizontal:MLVisualizationOptimizers.objective([Number(n.getAttribute('rx'))/(Number(rect.getAttribute('width'))/10),0],c),
          vertical:MLVisualizationOptimizers.objective([0,Number(n.getAttribute('ry'))/(Number(rect.getAttribute('height'))/6)],c)}));
      });
      contourValues.forEach(n=>{assert(Math.abs(n.level-n.horizontal)<1e-9);assert(Math.abs(n.level-n.vertical)<1e-9);});
      await step();await step();await page.locator('#optimizer-view-3d').click();
      await page.waitForFunction(()=>document.getElementById('optimizer-surface').dataset.ready==='true'&&document.getElementById('optimizer-surface').dataset.step==='2');
      const data=await page.locator('#optimizer-surface').evaluate(n=>({surface:n.data[0].z,minimum:n.data.find(t=>t.meta?.kind==='minimum').z[0],
        paths:n.data.filter(t=>t.meta?.kind==='steps').map(t=>({method:t.meta.method,x:t.x,y:t.y,z:t.z}))}));
      assert.equal(data.minimum,M.objective([0,0],{scenario}));
      assert.equal(data.surface[30][25],data.minimum);
      for(const track of data.paths){
        const expected=M.simulate({scenario,method:track.method},2);
        close(track.x,expected.map(s=>s.theta[0]));close(track.y,expected.map(s=>s.theta[1]));close(track.z,expected.map(s=>M.objective(s.theta,{scenario})));
      }
      const camera=await page.locator('#optimizer-surface').evaluate(n=>n.layout.scene.camera);
      await page.locator('#optimizer-scenario').selectOption(scenario==='noisy'?'valley':'noisy');
      await page.waitForFunction(()=>document.getElementById('optimizer-surface').dataset.ready==='true'&&document.getElementById('optimizer-surface').dataset.step==='0');
      assert.deepEqual(await page.locator('#optimizer-surface').evaluate(n=>n.layout.scene.camera),camera);
    }
    await page.locator('#optimizer-scenario').selectOption('noisy');await page.locator('#optimizer-play').click();
    await page.waitForFunction(()=>Number(document.getElementById('optimizer-demo').dataset.step)>=2);
    await page.locator('#optimizer-scenario').selectOption('sparse');
    assert.equal(await page.locator('#optimizer-play').textContent(),'Play');assert.equal(await page.locator('#optimizer-demo').getAttribute('data-step'),'0');
    close(await theta(),[4,2]);
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      for(const view of ['2d','3d']){
        await page.locator('#optimizer-view-'+view).click();
        if(view==='3d')await page.waitForFunction(()=>document.getElementById('optimizer-surface').dataset.ready==='true');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      }
      await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:'/tmp/optimizers-scenarios-mobile-'+width+'.png',fullPage:true});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS optimizer scenarios: sparse exposure and replay, batch/full losses and gradients, matching 2D/3D geometry, shared batch comparison, scenario reset, camera preservation and mobile');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
