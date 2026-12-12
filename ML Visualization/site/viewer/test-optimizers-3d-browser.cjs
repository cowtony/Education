const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const M=require('./optimizers-math.js'),P=require('./optimizers-landscape.js');
const url=process.env.OPTIMIZERS_URL||pathToFileURL(path.join(__dirname,'demos/optimizers/index.html')).href;
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1080},reducedMotion:'reduce'}),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()));
    await page.route('**/*',route=>{
      const request=route.request().url();requests.push(request);
      if(!request.startsWith('file:')&&new URL(request).origin!==new URL(url).origin){errors.push('Outside request: '+request);return route.abort();}
      return route.continue();
    });
    await page.goto(url);await page.waitForSelector('#optimizer-demo[data-ready="true"]');
    const root=page.locator('#optimizer-surface');
    const ready=()=>page.waitForFunction(()=>{
      const surface=document.getElementById('optimizer-surface');
      return surface.dataset.ready==='true'&&surface.dataset.step===document.getElementById('optimizer-demo').dataset.step;
    });
    const camera=()=>root.evaluate(n=>n.layout.scene.camera);
    const state=()=>page.locator('[data-current-parameters]').getAttribute('data-current-parameters');
    const dots=()=>root.evaluate(n=>n.data.filter(t=>t.meta?.kind==='steps').map(t=>({method:t.meta.method,x:t.x,y:t.y,z:t.z})));
    assert.equal(await page.evaluate(()=>typeof Plotly),'undefined');
    assert(!requests.some(r=>r.includes('plotly-gl3d')));
    await page.locator('#optimizer-method').selectOption('momentum');
    await page.locator('#optimizer-step').click();await page.locator('#optimizer-step').click();
    const before=await state();
    await page.locator('#optimizer-view-3d').click();await ready();
    assert.equal(await state(),before);assert(await page.locator('#optimizer-plot').isHidden());assert(await root.isVisible());
    assert.equal((await dots())[0].x.length,3);
    const expected=M.simulate({method:'momentum'},2);
    assert.deepEqual((await dots())[0].z,expected.map(s=>M.loss(s.theta)));
    const directions=await root.evaluate(n=>n.data.filter(t=>t.meta?.kind==='direction').map(t=>({meta:t.meta,x:t.x,y:t.y,z:t.z})));
    assert.equal(directions.length,2);
    for(const arrow of directions){
      assert.deepEqual(arrow.meta.origin,expected[2].last.before);
      assert.deepEqual(arrow.meta.vector,arrow.meta.direction==='gradient'?expected[2].last.g.map(g=>-g):expected[2].last.delta);
      arrow.x.forEach((x,i)=>assert(Math.abs(arrow.z[i]-M.loss([x,arrow.y[i]]))<1e-9));
    }
    assert.equal(await page.locator('#optimizer-directions').count(),0);
    const initialCamera=await camera(),box=await root.boundingBox();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.45);
    await page.mouse.down();await page.mouse.move(box.x+box.width*.5+100,box.y+box.height*.45+30,{steps:12});await page.mouse.up();
    await page.waitForFunction(initial=>JSON.stringify(document.getElementById('optimizer-surface').layout.scene.camera)!==JSON.stringify(initial),initialCamera);
    const rotated=await camera();
    await page.locator('#optimizer-step').click();await ready();assert.deepEqual(await camera(),rotated);
    await page.locator('#optimizer-back').click();await ready();assert.equal(await state(),before);assert.deepEqual(await camera(),rotated);
    await page.locator('#optimizer-view-2d').click();assert(await root.isHidden());assert(await page.locator('#optimizer-plot').isVisible());
    await page.locator('#optimizer-view-3d').click();await ready();assert.deepEqual(await camera(),rotated);assert.equal(await state(),before);
    await root.focus();await page.keyboard.press('ArrowLeft');assert.notDeepEqual(await camera(),rotated);
    const beforeZoom=await camera();await page.keyboard.press('+');assert.notDeepEqual(await camera(),beforeZoom);
    await page.keyboard.press('Home');assert.deepEqual(await camera(),P.CAMERA);
    const wheelBox=await root.boundingBox();await page.mouse.move(wheelBox.x+wheelBox.width/2,wheelBox.y+wheelBox.height/2);
    await page.mouse.wheel(0,-150);
    await page.waitForFunction(initial=>JSON.stringify(document.getElementById('optimizer-surface').layout.scene.camera)!==JSON.stringify(initial),P.CAMERA);
    const wheeled=await camera();await page.locator('#optimizer-step').click();await ready();assert.deepEqual(await camera(),wheeled);
    const actualEye=await root.evaluate(n=>n._fullLayout.scene._scene.getCamera().eye);
    for(const axis of ['x','y','z'])assert(Math.abs(actualEye[axis]-wheeled.eye[axis])<1e-6);
    await page.locator('#optimizer-back').click();await ready();
    await page.locator('#optimizer-camera-reset').click();
    await page.locator('#optimizer-compare').check();await ready();assert.equal((await dots()).length,4);
    await page.locator('#optimizer-play').click();
    await page.waitForFunction(()=>Number(document.getElementById('optimizer-demo').dataset.step)>=4);
    await root.focus();await page.keyboard.press('ArrowRight');
    const keepsPlaying=async()=>{
      assert.equal(await page.locator('#optimizer-play').textContent(),'Pause');
      const step=Number(await page.locator('#optimizer-demo').getAttribute('data-step'));
      await page.waitForFunction(previous=>Number(document.getElementById('optimizer-demo').dataset.step)>previous,step);
      await page.waitForFunction(previous=>Number(document.getElementById('optimizer-surface').dataset.step)>previous,step);
    };
    await keepsPlaying();
    const dragBox=await root.boundingBox(),dragCamera=await camera();
    await page.mouse.move(dragBox.x+dragBox.width*.5,dragBox.y+dragBox.height*.45);await page.mouse.down();
    await page.mouse.move(dragBox.x+dragBox.width*.5+60,dragBox.y+dragBox.height*.45+15,{steps:12});
    await keepsPlaying();
    const heldCamera=await root.evaluate(n=>n._fullLayout.scene._scene.getCamera());
    assert.notDeepEqual(heldCamera.eye,dragCamera.eye);
    await keepsPlaying();
    const afterUpdateEye=await root.evaluate(n=>n._fullLayout.scene._scene.getCamera().eye);
    for(const axis of ['x','y','z'])assert(Math.abs(afterUpdateEye[axis]-heldCamera.eye[axis])<1e-6,'Playback must not reset a held drag');
    await page.mouse.move(dragBox.x+dragBox.width*.5+90,dragBox.y+dragBox.height*.45+25,{steps:8});await page.mouse.up();
    assert.notDeepEqual((await camera()).eye,heldCamera.eye,'Dragging must still respond after a playback update');
    await keepsPlaying();
    await page.mouse.wheel(0,-100);await keepsPlaying();
    await root.focus();await page.keyboard.press('+');await keepsPlaying();
    await page.locator('#optimizer-camera-reset').click();assert.deepEqual(await camera(),P.CAMERA);await keepsPlaying();
    await page.locator('#optimizer-play').click();
    const stopped=await state();await page.waitForTimeout(800);assert.equal(await state(),stopped);assert.equal(await page.locator('#optimizer-play').textContent(),'Play');
    await ready();
    await page.locator('#optimizer-reset').click();await page.locator('#optimizer-step').click();await page.locator('#optimizer-step').click();await ready();
    await page.screenshot({path:'/tmp/optimizers-3d-desktop.png',fullPage:true});
    await page.locator('#optimizer-method').selectOption('gd');await page.locator('#optimizer-rate').selectOption('1');await page.locator('#optimizer-step').click();await ready();
    assert.deepEqual(JSON.parse(await state()),[0,-22]);
    assert.equal((await dots())[0].x.length,1);
    assert(await root.evaluate(n=>n.data.some(t=>t.meta?.kind==='boundary'&&t.marker.symbol==='diamond-open')));
    assert(await page.locator('#optimizer-boundary').isVisible());
    await page.locator('#optimizer-rate').selectOption('0.1');await page.locator('#optimizer-method').selectOption('adam');await page.locator('#optimizer-step').click();await ready();
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      await page.waitForFunction(()=>{
        const n=document.getElementById('optimizer-surface');return Math.abs(n._fullLayout.width-n.clientWidth)<2;
      });
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:'/tmp/optimizers-3d-mobile-'+width+'.png',fullPage:true});
    }
    assert.deepEqual(errors,[]);
    assert.equal(requests.filter(r=>r.includes('plotly-gl3d')).length,1);
    await page.close();

    const fallback=await browser.newPage();
    await fallback.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){return type.includes('webgl')?null:original.call(this,type,...args);};
    });
    await fallback.goto(url);await fallback.locator('#optimizer-step').click();
    const unchanged=await fallback.locator('[data-current-parameters]').getAttribute('data-current-parameters');
    await fallback.locator('#optimizer-view-3d').click();await fallback.waitForSelector('#optimizer-surface-error:not([hidden])');
    assert.match(await fallback.locator('#optimizer-surface-error').textContent(),/WebGL/);
    assert(await fallback.locator('#optimizer-plot').isVisible());assert(await fallback.locator('#optimizer-surface').isHidden());
    assert.equal(await fallback.locator('[data-current-parameters]').getAttribute('data-current-parameters'),unchanged);
    await fallback.locator('#optimizer-step').click();assert.equal(await fallback.locator('#optimizer-demo').getAttribute('data-step'),'2');await fallback.close();

    const failure=await browser.newPage();
    await failure.route('**/plotly-gl3d-*.min.js',route=>route.abort());
    await failure.goto(url);await failure.locator('#optimizer-view-3d').click();await failure.waitForSelector('#optimizer-surface-error:not([hidden])');
    assert(await failure.locator('#optimizer-plot').isVisible());
    await failure.unroute('**/plotly-gl3d-*.min.js');
    await failure.locator('#optimizer-view-3d').click();await failure.waitForSelector('#optimizer-surface[data-ready="true"]');
    assert(await failure.locator('#optimizer-surface-error').isHidden());await failure.close();

    const touchContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const touch=await touchContext.newPage(),cdp=await touchContext.newCDPSession(touch);
    await touch.goto(url);await touch.locator('#optimizer-view-3d').tap();await touch.waitForSelector('#optimizer-surface[data-ready="true"]');
    const touchRoot=touch.locator('#optimizer-surface');await touchRoot.scrollIntoViewIfNeeded();
    await touch.locator('#optimizer-play').tap();
    const touchCamera=await touchRoot.evaluate(n=>n.layout.scene.camera);
    const touchBox=await touchRoot.boundingBox(),cx=touchBox.x+touchBox.width/2,cy=touchBox.y+touchBox.height/2;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx-30,y:cy,id:1},{x:cx+30,y:cy,id:2}]});
    for(let d=35;d<=65;d+=5)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx-d,y:cy,id:1},{x:cx+d,y:cy,id:2}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await touch.waitForFunction(initial=>JSON.stringify(document.getElementById('optimizer-surface').layout.scene.camera)!==JSON.stringify(initial),touchCamera);
    assert.equal(await touch.locator('#optimizer-play').textContent(),'Pause');
    const pinchStep=Number(await touch.locator('#optimizer-demo').getAttribute('data-step'));
    await touch.waitForFunction(previous=>Number(document.getElementById('optimizer-demo').dataset.step)>previous,pinchStep);
    await touchContext.close();
    console.log('PASS 3D optimizer: offline lazy load, actual loss heights, shared history, live playback during drag/zoom/reset/pinch, camera persistence, explicit pause, unclipped values, mobile, WebGL/load fallback and retry');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
