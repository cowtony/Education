(() => {
  'use strict';
  const M=window.MLVisualizationOptimizers, $=id=>document.getElementById(id);
  const site=new URL('../',document.currentScript.src);
  const methods={gd:{name:'Gradient descent',color:'#566e77',summary:'Use the current gradient directly. No running optimizer memory.'},
    momentum:{name:'Momentum',color:'#a77e26',summary:'Retain a decaying sum of past gradients. Repeated directions build up; opposing directions can cancel.'},
    adagrad:{name:'AdaGrad',color:'#4d7caa',summary:'Accumulate squared gradients separately for each coordinate, then scale its update by that history.'},
    adam:{name:'Adam',color:'#217c6c',summary:'Combine a moving average of gradient direction with a moving average of squared-gradient scale.'}};
  let frames=[],cursor=0,timer=null,playing=false,lastPlotWidth=0;
  const fmt=x=>x!==0&&Math.abs(x)<0.00005?'\u22480':Number(x.toFixed(Math.abs(x)>=10000?0:Math.abs(x)>=1000?1:Math.abs(x)>=100?2:4)).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:4});
  const current=()=>frames[cursor];
  const config=()=>({method:$('optimizer-method').value,rate:Number($('optimizer-rate').value),momentum:Number($('optimizer-mu').value)});
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const svgNS='http://www.w3.org/2000/svg';
  function svg(tag,attrs={},text){const n=document.createElementNS(svgNS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
  function vector(host,label,values) {
    const block=el('div','value-vector');
    const name=el('small');name.innerHTML=label;block.append(name);
    const row=el('div','vector-values');
    values.forEach((value,i)=>{
      const cell=el('div','vector-cell');cell.dataset.coordinate=String(i);cell.dataset.value=String(value);
      cell.title='Full precision: '+String(value);
      const coordinate=el('small');coordinate.innerHTML='w<sub>'+(i+1)+'</sub>';
      cell.append(coordinate,el('strong','',fmt(value)));row.append(cell);
    });
    block.append(row);host.append(block);
  }
  function values(id,label,array){$(id).replaceChildren();vector($(id),label,array);}
  function trace(){return current().last||M.step(current()).last;}
  function fraction(a,b){return '<span class="fraction"><span>'+a+'</span><span>'+b+'</span></span>';}
  function formula(method,c){
    const update='<div>w<sub>t</sub> = w<sub>t−1</sub> + Δw<sub>t</sub></div>';
    if(method==='gd')return '<div>Δw<sub>t</sub> = −ηg<sub>t</sub></div>'+update;
    if(method==='momentum')return '<div>u<sub>t</sub> = μu<sub>t−1</sub> + g<sub>t</sub></div><div>Δw<sub>t</sub> = −ηu<sub>t</sub></div>'+update+'<div>μ = '+c.momentum+'</div>';
    if(method==='adagrad')return '<div>G<sub>t</sub> = G<sub>t−1</sub> + g<sub>t</sub><sup>2</sup></div><div>Δw<sub>t</sub> = −η '+fraction('g<sub>t</sub>','√G<sub>t</sub> + ε')+'</div>'+update;
    return '<div>m<sub>t</sub> = β<sub>1</sub>m<sub>t−1</sub> + (1−β<sub>1</sub>)g<sub>t</sub></div><div>v<sub>t</sub> = β<sub>2</sub>v<sub>t−1</sub> + (1−β<sub>2</sub>)g<sub>t</sub><sup>2</sup></div><div>Δw<sub>t</sub> = −η '+fraction('m̂<sub>t</sub>','√v̂<sub>t</sub> + ε')+'</div>'+update+'<div>β<sub>1</sub> = 0.9 &nbsp; β<sub>2</sub> = 0.999</div>';
  }
  function memory(t,c){
    const summary=$('memory-vectors'),detail=$('memory-detail');summary.replaceChildren();detail.replaceChildren();
    const box=$('optimizer-memory');box.classList.toggle('no-memory',c.method==='gd');
    if(c.method==='gd'){
      $('memory-title').textContent='No history';summary.append(el('p','','The numerator is the current gradient g.'));box.open=false;return;
    }
    if(c.method==='momentum'){
      $('memory-title').textContent='Gradient memory';vector(summary,'u<sub>t</sub>',t.u);
      vector(detail,'Previous u<sub>t−1</sub>',t.previous.u);
      vector(detail,'Retained μu<sub>t−1</sub>',t.previous.u.map(x=>c.momentum*x));
      vector(detail,'Add current g<sub>t</sub>',t.g);
      detail.append(el('p','',c.momentum+' × previous buffer + current gradient. No division by (1−μ).'));
    }else if(c.method==='adagrad'){
      $('memory-title').textContent='Squared-gradient sum';vector(summary,'G<sub>t</sub>',t.G);
      vector(detail,'Previous G<sub>t−1</sub>',t.previous.G);vector(detail,'Add g<sub>t</sub><sup>2</sup>',t.g.map(x=>x*x));
      vector(detail,'√G<sub>t</sub> + ε',t.denominator);
      detail.append(el('p','','This accumulator only grows. Each coordinate has its own denominator.'));
    }else{
      $('memory-title').textContent='Direction + scale memory';
      vector(summary,'Corrected m̂<sub>t</sub>',t.mHat);vector(summary,'Corrected v̂<sub>t</sub>',t.vHat);
      vector(detail,'Previous m<sub>t−1</sub>',t.previous.m);vector(detail,'New m<sub>t</sub>',t.m);
      const p=el('p');p.innerHTML='m̂<sub>t</sub> = m<sub>t</sub> / (1−0.9<sup>'+t.t+'</sup>)';detail.append(p);
      vector(detail,'Previous v<sub>t−1</sub>',t.previous.v);vector(detail,'New v<sub>t</sub>',t.v);
      const q=el('p');q.innerHTML='v̂<sub>t</sub> = v<sub>t</sub> / (1−0.999<sup>'+t.t+'</sup>)';detail.append(q);
      vector(detail,'√v̂<sub>t</sub> + ε',t.denominator);
      detail.append(el('p','','v tracks squared gradients, not variance. The hats correct zero-initialization attenuation.'));
    }
  }
  function drawDirections(t){
    const root=$('optimizer-directions');root.replaceChildren();root.setAttribute('viewBox','0 0 126 126');
    const defs=svg('defs');
    for(const[key,color,size]of [['gradient','#b56b49',8],['update','#217c6c',6]]){
      const marker=svg('marker',{id:'compass-'+key,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:size,markerHeight:size,orient:'auto',markerUnits:'userSpaceOnUse'});
      marker.append(svg('path',{d:'M1,1 L9,5 L1,9',fill:'none',stroke:color,'stroke-width':1.7}));defs.append(marker);
    }
    root.append(defs,svg('circle',{cx:63,cy:63,r:45,fill:'#f6f8f2',stroke:'#d7e0d4'}),
      svg('path',{d:'M12,63 H114 M63,12 V114',fill:'none',stroke:'#c4d0c4'}));
    for(const[key,vec,color,width]of [['gradient',t.g.map(x=>-x),'#b56b49',3.5],['update',t.delta,'#217c6c',1.8]]){
      const norm=Math.hypot(...vec);
      if(!norm)continue;
      root.append(svg('line',{x1:63,y1:63,x2:63+45*vec[0]/norm,y2:63-45*vec[1]/norm,
        stroke:color,'stroke-width':width,'stroke-dasharray':key==='gradient'?'5 4':'none',
        'marker-end':'url(#compass-'+key+')','data-direction':key,'data-vector':JSON.stringify(vec)}));
    }
    root.append(svg('text',{x:109,y:57,fill:'#71817b','font-size':10},'w₁'),svg('text',{x:69,y:15,fill:'#71817b','font-size':10},'w₂'));
    if(!Math.hypot(...t.g)&&!Math.hypot(...t.delta))root.append(svg('text',{x:63,y:82,'text-anchor':'middle','font-size':10,fill:'#71817b'},'zero vectors'));
  }
  function cutPath(states){
    const points=[states[0].theta];let exited=null;
    for(let i=1;i<states.length;i++){
      const a=states[i-1].theta,b=states[i].theta;
      if(M.inside(b)){points.push(b);continue;}
      let fraction=1;
      for(let j=0;j<2;j++){
        const bound=j?3:5,d=b[j]-a[j];
        if(b[j]>bound)fraction=Math.min(fraction,(bound-a[j])/d);
        if(b[j]<-bound)fraction=Math.min(fraction,(-bound-a[j])/d);
      }
      points.push(a.map((x,j)=>x+fraction*(b[j]-x)));exited=states[i].t;break;
    }
    return {points,exited};
  }
  function drawPlot(){
    const root=$('optimizer-plot'),width=Math.max(270,root.clientWidth||640),plotWidth=Math.min(600,width-60),left=(width-plotWidth)/2,top=20,plotHeight=plotWidth*0.6;
    const height=plotHeight+68;root.style.height=height+'px';root.setAttribute('viewBox','0 0 '+width+' '+height);root.replaceChildren();lastPlotWidth=width;
    const x=w=>left+(w+5)*plotWidth/10,y=w=>top+(3-w)*plotHeight/6;
    const defs=svg('defs'),clip=svg('clipPath',{id:'optimizer-area'});clip.append(svg('rect',{x:left,y:top,width:plotWidth,height:plotHeight}));defs.append(clip);
    const arrow=svg('marker',{id:'optimizer-path-arrow',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:7,markerHeight:7,orient:'auto',markerUnits:'userSpaceOnUse'});
    arrow.append(svg('path',{d:'M1,1 L9,5 L1,9',fill:'none',stroke:methods[current().config.method].color,'stroke-width':1.7}));defs.append(arrow);root.append(defs);
    const area=svg('g',{'clip-path':'url(#optimizer-area)'});root.append(area);
    area.append(svg('rect',{x:left,y:top,width:plotWidth,height:plotHeight,fill:'#f6f8f0'}));
    [128,64,32,16,8,4,2,1,0.25].forEach((level,i)=>{
      const r1=Math.sqrt(2*level),r2=Math.sqrt(2*level/12);
      area.append(svg('ellipse',{cx:x(0),cy:y(0),rx:r1*plotWidth/10,ry:r2*plotHeight/6,
        fill:i%2?'#eff3e8':'#e8efdf',stroke:'#c0d0b4','stroke-width':0.7,'data-loss-level':level}));
    });
    for(let v=-5;v<=5;v++)root.append(svg('line',{x1:x(v),y1:top,x2:x(v),y2:top+plotHeight,stroke:v===0?'#94a695':'#dee6d7','stroke-width':v===0?1:0.5}));
    for(let v=-3;v<=3;v++)root.append(svg('line',{x1:left,y1:y(v),x2:left+plotWidth,y2:y(v),stroke:v===0?'#94a695':'#dee6d7','stroke-width':v===0?1:0.5}));
    const paths=svg('g',{'clip-path':'url(#optimizer-area)'});root.append(paths);
    const which=$('optimizer-compare').checked?M.METHODS:[current().config.method];
    const legend=$('optimizer-legend');legend.replaceChildren();
    for(const method of which){
      const selected=method===current().config.method;
      const states=selected?frames.slice(0,cursor+1):M.simulate({...current().config,method},cursor);
      const cut=cutPath(states),points=cut.points;
      const d=points.map((p,i)=>(i?'L':'M')+x(p[0])+','+y(p[1])).join(' ');
      paths.append(svg('path',{d,fill:'none',stroke:methods[method].color,'stroke-width':selected?2.7:1.6,
        'stroke-dasharray':selected?'none':'5 4',opacity:selected?1:.6,'data-trajectory':method,'data-exit-step':cut.exited||''}));
      if(selected){
        points.slice(0,-1).forEach(p=>paths.append(svg('circle',{cx:x(p[0]),cy:y(p[1]),r:2.2,fill:methods[method].color,opacity:.45})));
        const last=points.at(-1);
        if(points.length>1){const prev=points.at(-2);paths.append(svg('line',{x1:x(prev[0]),y1:y(prev[1]),x2:x(last[0]),y2:y(last[1]),stroke:methods[method].color,'stroke-width':2.7,'marker-end':'url(#optimizer-path-arrow)'}));}
        root.append(svg('circle',{cx:x(last[0]),cy:y(last[1]),r:5,fill:cut.exited?'#fffefa':methods[method].color,stroke:methods[method].color,'stroke-width':2,
          'data-current-parameters':JSON.stringify(current().theta),'data-outside':String(!!cut.exited)}));
      }
      const entry=el('span');const key=el('i');key.style.background=methods[method].color;
      entry.append(key,document.createTextNode(methods[method].name+(cut.exited?' · left view at '+cut.exited:'')));legend.append(entry);
    }
    root.append(svg('path',{d:'M'+(x(0)-4)+','+y(0)+'h8 M'+x(0)+','+(y(0)-4)+'v8',stroke:'#264b41','stroke-width':1.7,fill:'none'}));
    const s=current().config.start;root.append(svg('circle',{cx:x(s[0]),cy:y(s[1]),r:4,fill:'#fffefa',stroke:'#637c6b','stroke-width':1.4}));
    root.append(svg('text',{x:x(s[0])-7,y:y(s[1])-10,'text-anchor':'end','font-size':11,fill:'#526a5c'},'start'));
    for(const v of [-4,-2,0,2,4])root.append(svg('text',{x:x(v),y:top+plotHeight+19,'text-anchor':'middle','font-size':11,fill:'#63776d'},String(v)));
    for(const v of [-2,-1,0,1,2])root.append(svg('text',{x:left-10,y:y(v)+4,'text-anchor':'end','font-size':11,fill:'#63776d'},String(v)));
    root.append(svg('text',{x:left+plotWidth/2,y:height-7,'text-anchor':'middle','font-size':12,fill:'#33594b'},'Parameter w₁'));
    root.append(svg('text',{transform:'translate(12 '+(top+plotHeight/2)+') rotate(-90)','text-anchor':'middle','font-size':12,fill:'#33594b'},'Parameter w₂'));
    root.append(svg('text',{x:left+9,y:top+14,'font-size':10,fill:'#6f8271'},'Contours = equal loss'));
  }
  function render(){
    const s=current(),t=trace(),c=s.config;
    $('optimizer-demo').dataset.method=c.method;$('optimizer-demo').dataset.step=String(s.t);
    $('optimizer-counter').textContent=s.t+' / '+c.maxSteps+' updates';
    $('calculation-title').textContent=(s.t?'Applied update ':'Preview of update ')+t.t;
    $('optimizer-rule-title').textContent=methods[c.method].name;$('optimizer-rule-summary').textContent=methods[c.method].summary;
    $('optimizer-formula').innerHTML=formula(c.method,c);$('momentum-control').hidden=c.method!=='momentum';
    values('before-vector','Step '+(t.t-1),t.before);values('gradient-vector','g<sub>'+t.t+'</sub>',t.g);
    memory(t,c);values('multiplier-vector','Multiplier η / denominator',t.multiplier);
    values('delta-vector','Δw<sub>'+t.t+'</sub>',t.delta);values('after-vector','Step '+t.t,t.after);
    $('loss-before').textContent=fmt(t.beforeLoss);$('loss-after').textContent=fmt(t.afterLoss);$('loss-after').classList.toggle('loss-increased',t.afterLoss>t.beforeLoss);
    $('loss-after-label').textContent=s.t?'Loss after':'Loss after (preview)';
    const opposed=t.g.findIndex((g,i)=>g*t.delta[i]>1e-12);
    let insight=c.method==='gd'?'No memory: the step points opposite the current gradient.':
      c.method==='momentum'?'Try two steps: past gradients can keep the update moving after the current gradient changes sign.':
      c.method==='adagrad'?'G stores a sum, not an average. Large accumulated g² makes that coordinate’s multiplier smaller.':
      'Adam averages direction and squared-gradient scale separately, then corrects their zero-initialization bias.';
    if(opposed>=0)insight='On w'+(opposed+1)+', retained gradient history currently outweighs the reversed gradient. The actual update is not the same direction as −g.';
    else if(t.afterLoss>t.beforeLoss)insight='Loss rises on this step: its size overshoots. Even a negative-gradient direction does not guarantee a lower loss after a finite update.';
    $('optimizer-insight').textContent=insight;
    $('optimizer-boundary').hidden=M.inside(s.theta);
    $('optimizer-boundary').textContent='Parameters left the plot: ['+s.theta.map(fmt).join(', ')+']. Playback stopped; these values were not clipped. Reset or lower the LR.';
    $('optimizer-back').disabled=cursor===0;
    const stopped=s.t>=c.maxSteps||!M.inside(s.theta);
    $('optimizer-step').disabled=stopped;$('optimizer-play').disabled=stopped;
    $('optimizer-play').textContent=playing?'Pause':'Play';$('optimizer-play').setAttribute('aria-pressed',String(playing));
    $('optimizer-compare-note').hidden=!$('optimizer-compare').checked;
    drawDirections(t);drawPlot();$('optimizer-demo').dataset.ready='true';
  }
  function pause(){playing=false;if(timer!==null)clearTimeout(timer);timer=null;$('optimizer-play').textContent='Play';$('optimizer-play').setAttribute('aria-pressed','false');}
  function forward(){
    try{
      if(current().t>=current().config.maxSteps||!M.inside(current().theta)){pause();return false;}
      if(cursor===frames.length-1)frames.push(M.step(current()));
      cursor++;if(!M.inside(current().theta)||current().t>=current().config.maxSteps)pause();
      $('optimizer-error').hidden=true;render();$('optimizer-status').textContent='Applied update '+current().t;return true;
    }catch(e){pause();$('optimizer-error').hidden=false;$('optimizer-error').textContent=e.message;return false;}
  }
  function tick(){if(!playing)return;if(forward()&&playing)timer=setTimeout(tick,650);}
  function reset(){pause();frames=[M.create(config())];cursor=0;$('optimizer-error').hidden=true;render();}
  for(const id of ['optimizer-method','optimizer-rate','optimizer-mu'])$(id).addEventListener('change',reset);
  $('optimizer-step').onclick=()=>{pause();forward();};
  $('optimizer-back').onclick=()=>{pause();if(cursor)cursor--;render();};
  $('optimizer-reset').onclick=reset;
  $('optimizer-play').onclick=()=>{if(playing){pause();return;}playing=true;tick();};
  $('optimizer-compare').onchange=()=>{pause();render();};
  $('optimizer-memory').querySelector('summary').onclick=event=>{pause();if(current().config.method==='gd')event.preventDefault();};
  $('optimizer-scope').onclick=()=>{pause();$('optimizer-dialog').showModal();};
  $('optimizer-close').onclick=()=>$('optimizer-dialog').close();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  new ResizeObserver(()=>{if(Math.abs($('optimizer-plot').clientWidth-lastPlotWidth)>1&&frames.length)drawPlot();}).observe($('optimizer-plot'));
  window.ModelAtlasNavigation.mount($('model-navigation'),{repo:'optimizers_demo',label:'Optimizers'},window.MODEL_ATLAS_CATALOG,{adRoot:site});
  reset();
})();
