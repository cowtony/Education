(() => {
  'use strict';
  const M=window.MLVisualizationOptimizers,L=window.MLVisualizationOptimizerLandscape, $=id=>document.getElementById(id);
  const site=new URL('../',document.currentScript.src);
  const methods={gd:{name:'Gradient descent',color:'#566e77',summary:'Use the current gradient directly. No running optimizer memory.'},
    momentum:{name:'Momentum',color:'#a77e26',summary:'Retain a decaying sum of past gradients. Repeated directions build up; opposing directions can cancel.'},
    adagrad:{name:'AdaGrad',color:'#4d7caa',summary:'Accumulate squared gradients separately for each coordinate, then scale its update by that history.'},
    adam:{name:'Adam',color:'#217c6c',summary:'Combine a moving average of gradient direction with a moving average of squared-gradient scale.'}};
  const scenarios={
    valley:{focus:'One steep direction, one shallow direction. Watch overshoot and coordinate scaling.',formula:'½(w<sub>1</sub>² + 12w<sub>2</sub>²)',minimum:0},
    sparse:{focus:'9 frequent-feature samples for each rare-feature sample. Watch the two AdaGrad multipliers.',formula:'½(0.9w<sub>1</sub>² + 0.1w<sub>2</sub>²)',minimum:0},
    noisy:{focus:'Four batches with disagreeing labels. Watch noisy gradients versus smoothed updates.',formula:'½(w<sub>1</sub>² + 4w<sub>2</sub>²) + 6.25',minimum:6.25}
  };
  let frames=[],cursor=0,timer=null,playing=false,lastPlotWidth=0,view='3d';
  const surface=L.mount($('optimizer-surface'),{onError:error=>{
    pause();setView('2d');$('optimizer-surface-error').hidden=false;
    $('optimizer-surface-error').textContent='3D is unavailable. '+error.message+' Showing 2D; your parameters and optimizer memory are unchanged.';
  }});
  const fmt=x=>x!==0&&Math.abs(x)<0.00005?'\u22480':Number(x.toFixed(Math.abs(x)>=10000?0:Math.abs(x)>=1000?1:Math.abs(x)>=100?2:4)).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:4});
  const current=()=>frames[cursor];
  const config=()=>({scenario:$('optimizer-scenario').value,method:$('optimizer-method').value,rate:Number($('optimizer-rate').value),momentum:Number($('optimizer-mu').value)});
  const methodInfo=(method,c)=>({...methods[method],name:method==='gd'&&c.scenario!=='valley'?'SGD':methods[method].name});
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
  const centered=(i,b)=>'w<sub>'+i+'</sub>'+(b===0?'':(b>0?' − ':' + ')+Math.abs(b));
  function scenarioInfo(t,c){
    const scene=scenarios[c.scenario],sampled=c.scenario!=='valley',b=t.batch;
    $('optimizer-scenario-focus').textContent=scene.focus;
    $('optimizer-objective').innerHTML='Full-data L = '+scene.formula+' <span>Minimum '+scene.minimum+' at (0, 0)</span>';
    $('optimizer-gradient-title').textContent=sampled?(c.scenario==='sparse'?'Sample gradient':'Batch gradient'):'Gradient at step start';
    $('optimizer-gradient-equation').innerHTML=c.scenario==='valley'?'g = [w<sub>1</sub>, 12w<sub>2</sub>]':
      c.scenario==='sparse'?(b.active[0]?'g = [w<sub>1</sub>, 0]':'g = [0, w<sub>2</sub>]'):
      'g = ['+centered(1,b.target[0])+', 4('+centered(2,b.target[1])+')]';
    $('optimizer-batch-sample').hidden=!sampled;$('full-gradient-vector').hidden=!sampled;$('optimizer-batch-loss').hidden=!sampled;
    if(sampled){
      $('optimizer-batch-sample').textContent=c.scenario==='sparse'?
        'Sample '+(b.index+1)+'/10 · '+(b.active[0]?'frequent feature x=[1,0]':'rare feature x=[0,1]')+' · label y=0':
        'Batch '+(b.index+1)+'/4 · target pair b=['+b.target.join(', ')+']';
      values('full-gradient-vector','Full-data gradient (reference)',t.fullGradient);
      $('optimizer-batch-loss').textContent='This '+(c.scenario==='sparse'?'sample':'batch')+' only: '+fmt(t.beforeBatchLoss)+' → '+fmt(t.afterBatchLoss);
    }
    const cycle=$('optimizer-batch-cycle');cycle.hidden=!sampled;cycle.replaceChildren();
    if(sampled){
      cycle.append(el('small','',c.scenario==='sparse'?'Sample cycle:':'Batch cycle:'));
      for(let i=0;i<b.period;i++){
        const rare=c.scenario==='sparse'&&i===9,label=c.scenario==='sparse'?(rare?'R':'F'):String(i+1);
        const chip=el('span',(rare?'rare ':'')+(b.index===i?'current':''),label);
        chip.title=c.scenario==='sparse'?'Sample '+(i+1)+': '+(rare?'rare feature':'frequent feature'):'Batch '+(i+1)+': b=['+M.TARGETS[i].join(', ')+']';
        if(b.index===i)chip.setAttribute('aria-current','step');cycle.append(chip);
      }
      cycle.append(el('small','','Fixed replay · highlighted = displayed update'));
    }
  }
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
  function drawDirections(root,x,y,t,plotWidth,left,top,plotHeight){
    const direction=L.directions(t,current().config),group=svg('g',{'data-directions-step':direction.step}),o=direction.origin,labels=[];
    root.append(group);
    for(const arrow of direction.arrows){
      const label=arrow.key==='gradient'?(current().config.scenario==='valley'?'Negative gradient −g':'Negative batch gradient −g'):'Update direction Δw';
      $('optimizer-'+arrow.key+'-label').textContent=label+(arrow.zero?' (zero)':'');
      if(arrow.distance===0)continue;
      const d='M'+x(o[0])+','+y(o[1])+'L'+x(arrow.tip[0])+','+y(arrow.tip[1]);
      const head=arrow.head.map((p,i)=>(i?'L':'M')+x(p[0])+','+y(p[1])).join(' ');
      group.append(svg('path',{d:d+' '+head,fill:'none',stroke:'#ffffff','stroke-width':6,'stroke-linejoin':'round','stroke-linecap':'round'}));
      group.append(svg('path',{d,fill:'none',stroke:arrow.color,'stroke-width':3,'stroke-dasharray':arrow.key==='gradient'?'5 3':'none',
        'data-direction':arrow.key,'data-vector':JSON.stringify(arrow.vector),'data-origin':JSON.stringify(o),'data-tip':JSON.stringify(arrow.tip)}));
      group.append(svg('path',{d:head,fill:'none',stroke:arrow.color,'stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round'}));
      const side=arrow.key==='gradient'?1:-1;
      const tx=Math.max(left+14,Math.min(left+plotWidth-14,x(arrow.tip[0])-side*11));
      const ty=Math.max(top+12,Math.min(top+plotHeight-4,y(arrow.tip[1])-side*13));
      labels.push({x:tx,y:ty,color:arrow.color,text:arrow.label});
    }
    if(labels.length===2&&Math.abs(labels[0].x-labels[1].x)<28&&Math.abs(labels[0].y-labels[1].y)<16){
      labels[0].y=Math.max(top+12,labels[0].y-10);labels[1].y=Math.min(top+plotHeight-4,labels[1].y+10);
    }
    labels.forEach(label=>group.append(svg('text',{x:label.x,y:label.y,'text-anchor':'middle','font-size':12,'font-weight':600,fill:label.color,
      stroke:'#ffffff','stroke-width':3,'paint-order':'stroke','stroke-linejoin':'round'},label.text)));
    group.append(svg('circle',{cx:x(o[0]),cy:y(o[1]),r:5,fill:'#ffffff',stroke:'#263449','stroke-width':1.6,'data-direction-origin':JSON.stringify(o)}));
    $('optimizer-direction-note').textContent=(current().t?'':'Preview · ')+'White point: step '+direction.step+' (update start). Arrow lengths show direction, not step size.';
  }
  function drawPlot(){
    const root=$('optimizer-plot'),width=Math.max(270,root.clientWidth||lastPlotWidth||640),plotWidth=Math.min(600,width-60),left=(width-plotWidth)/2,top=20,plotHeight=plotWidth*0.6;
    const height=plotHeight+96;root.style.height=height+'px';root.setAttribute('viewBox','0 0 '+width+' '+height);root.replaceChildren();lastPlotWidth=width;
    const x=w=>left+(w+5)*plotWidth/10,y=w=>top+(3-w)*plotHeight/6;
    const defs=svg('defs'),clip=svg('clipPath',{id:'optimizer-area'});clip.append(svg('rect',{x:left,y:top,width:plotWidth,height:plotHeight}));defs.append(clip);
    const range=L.limits(current().config),a=current().config.curvature,colors=L.COLORS;
    const heatmap=svg('radialGradient',{id:'optimizer-loss-colors',gradientUnits:'userSpaceOnUse',cx:0,cy:0,r:Math.sqrt(2*range.span),
      gradientTransform:'translate('+x(0)+' '+y(0)+') scale('+(plotWidth/10/Math.sqrt(a[0]))+' '+(plotHeight/6/Math.sqrt(a[1]))+')'});
    const colorbar=svg('linearGradient',{id:'optimizer-loss-scale'});
    colors.forEach((color,i)=>{
      const fraction=i/(colors.length-1);
      // Equal-loss ellipses have radius proportional to sqrt(loss).
      heatmap.append(svg('stop',{offset:Math.sqrt(fraction),'stop-color':color}));
      colorbar.append(svg('stop',{offset:Math.sqrt(fraction),'stop-color':color}));
    });
    defs.append(heatmap,colorbar);
    const arrow=svg('marker',{id:'optimizer-path-arrow',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:7,markerHeight:7,orient:'auto',markerUnits:'userSpaceOnUse'});
    arrow.append(svg('path',{d:'M1,1 L9,5 L1,9',fill:'none',stroke:methods[current().config.method].color,'stroke-width':1.7}));defs.append(arrow);root.append(defs);
    const area=svg('g',{'clip-path':'url(#optimizer-area)'});root.append(area);
    area.append(svg('rect',{x:left,y:top,width:plotWidth,height:plotHeight,fill:'url(#optimizer-loss-colors)'}));
    [0.96,0.48,0.24,0.12,0.06,0.03,0.015,0.004].forEach(fraction=>{
      const excess=fraction*range.span,level=range.min+excess,r1=Math.sqrt(2*excess/a[0]),r2=Math.sqrt(2*excess/a[1]);
      area.append(svg('ellipse',{cx:x(0),cy:y(0),rx:r1*plotWidth/10,ry:r2*plotHeight/6,
        fill:'none',stroke:'#ffffff','stroke-opacity':0.4,'stroke-width':0.7,'data-loss-level':level}));
    });
    for(let v=-5;v<=5;v++)root.append(svg('line',{x1:x(v),y1:top,x2:x(v),y2:top+plotHeight,stroke:'#ffffff','stroke-opacity':v===0?0.6:0.18,'stroke-width':v===0?1:0.5}));
    for(let v=-3;v<=3;v++)root.append(svg('line',{x1:left,y1:y(v),x2:left+plotWidth,y2:y(v),stroke:'#ffffff','stroke-opacity':v===0?0.6:0.18,'stroke-width':v===0?1:0.5}));
    const paths=svg('g',{'clip-path':'url(#optimizer-area)'});root.append(paths);
    const which=$('optimizer-compare').checked?M.METHODS:[current().config.method],tracks=[];
    const legend=$('optimizer-legend');legend.replaceChildren();
    for(const method of which){
      const selected=method===current().config.method;
      const states=selected?frames.slice(0,cursor+1):M.simulate({...current().config,method},cursor);
      const cut=L.cutPath(states),points=cut.points;
      tracks.push({method,...methodInfo(method,current().config),selected,...cut});
      const d=points.map((p,i)=>(i?'L':'M')+x(p[0])+','+y(p[1])).join(' ');
      paths.append(svg('path',{d,fill:'none',stroke:'#ffffff','stroke-width':selected?5.7:4.2,
        'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':selected?'none':'5 4',opacity:selected?0.95:0.8}));
      paths.append(svg('path',{d,fill:'none',stroke:methods[method].color,'stroke-width':selected?2.7:1.6,
        'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':selected?'none':'5 4','data-trajectory':method,'data-exit-step':cut.exited||''}));
      if(selected){
        points.slice(0,-1).forEach(p=>paths.append(svg('circle',{cx:x(p[0]),cy:y(p[1]),r:2.2,fill:methods[method].color,stroke:'#ffffff','stroke-width':0.8})));
        const last=points.at(-1);
        if(points.length>1){const prev=points.at(-2);paths.append(svg('line',{x1:x(prev[0]),y1:y(prev[1]),x2:x(last[0]),y2:y(last[1]),stroke:methods[method].color,'stroke-width':2.7,'marker-end':'url(#optimizer-path-arrow)'}));}
        root.append(svg('circle',{cx:x(last[0]),cy:y(last[1]),r:6.5,fill:'#ffffff'}));
        root.append(svg('circle',{cx:x(last[0]),cy:y(last[1]),r:4.5,fill:cut.exited?'#ffffff':methods[method].color,stroke:methods[method].color,'stroke-width':1.5,
          'data-current-parameters':JSON.stringify(current().theta),'data-outside':String(!!cut.exited)}));
      }
      const entry=el('span');const key=el('i');key.style.background=methods[method].color;
      entry.append(key,document.createTextNode(methodInfo(method,current().config).name+(cut.exited?' · left view at '+cut.exited:'')));legend.append(entry);
    }
    root.append(svg('path',{d:'M'+(x(0)-4)+','+y(0)+'h8 M'+x(0)+','+(y(0)-4)+'v8',stroke:'#ffffff','stroke-width':2,fill:'none'}));
    const s=current().config.start;root.append(svg('circle',{cx:x(s[0]),cy:y(s[1]),r:4,fill:'#fffefa',stroke:'#637c6b','stroke-width':1.4}));
    const t=trace();
    if(Math.hypot(...t.before.map((v,i)=>v-s[i]))>0.25)root.append(svg('text',{x:x(s[0])-7,y:y(s[1])-10,'text-anchor':'end','font-size':11,fill:'#263449',stroke:'#ffffff','stroke-width':3,'paint-order':'stroke','stroke-linejoin':'round'},'start'));
    drawDirections(root,x,y,t,plotWidth,left,top,plotHeight);
    for(const v of [-4,-2,0,2,4])root.append(svg('text',{x:x(v),y:top+plotHeight+19,'text-anchor':'middle','font-size':11,fill:'#63776d'},String(v)));
    for(const v of [-2,-1,0,1,2])root.append(svg('text',{x:left-10,y:y(v)+4,'text-anchor':'end','font-size':11,fill:'#63776d'},String(v)));
    root.append(svg('text',{x:left+plotWidth/2,y:top+plotHeight+39,'text-anchor':'middle','font-size':12,fill:'#33594b'},'Parameter w₁'));
    root.append(svg('text',{transform:'translate(12 '+(top+plotHeight/2)+') rotate(-90)','text-anchor':'middle','font-size':12,fill:'#33594b'},'Parameter w₂'));
    root.append(svg('text',{x:left,y:top-7,'font-size':10,fill:'#566476'},'Contours = equal full-data loss'));
    const barWidth=Math.min(150,plotWidth*0.45),barLeft=(width-barWidth)/2,barY=top+plotHeight+54;
    const scale=svg('g',{'data-loss-scale':'sqrt','aria-label':'Loss color scale (square-root spacing): '+fmt(range.min)+' (blue) to '+fmt(range.max)+' (red)'});
    scale.append(svg('rect',{x:barLeft,y:barY,width:barWidth,height:9,rx:2,fill:'url(#optimizer-loss-scale)'}),
      svg('text',{x:barLeft-9,y:barY+8,'text-anchor':'end','font-size':10,fill:'#566476'},'Loss '+fmt(range.min)),
      svg('text',{x:barLeft+barWidth+9,y:barY+8,'font-size':10,fill:'#566476'},fmt(range.max)));
    root.append(scale);
    if(view==='3d')surface.render({tracks,start:current().config.start,step:cursor,config:current().config,trace:t});
  }
  function syncView(){
    $('optimizer-view-2d').setAttribute('aria-pressed',String(view==='2d'));
    $('optimizer-view-3d').setAttribute('aria-pressed',String(view==='3d'));
    $('optimizer-plot').toggleAttribute('hidden',view!=='2d');$('optimizer-surface').hidden=view!=='3d';$('optimizer-surface-tools').hidden=view!=='3d';
  }
  function setView(next){
    pause();view=next;syncView();
    $('optimizer-surface-error').hidden=true;
    drawPlot();
  }
  function render(){
    const s=current(),t=trace(),c=s.config;
    $('optimizer-demo').dataset.method=c.method;$('optimizer-demo').dataset.step=String(s.t);$('optimizer-demo').dataset.scenario=c.scenario;
    $('optimizer-counter').textContent=s.t+' / '+c.maxSteps+' updates';
    $('calculation-title').textContent=(s.t?'Applied update ':'Preview of update ')+t.t;
    $('optimizer-rule-title').textContent=methodInfo(c.method,c).name;$('optimizer-rule-summary').textContent=methods[c.method].summary;
    scenarioInfo(t,c);
    $('optimizer-formula').innerHTML=formula(c.method,c);$('momentum-control').hidden=c.method!=='momentum';
    values('before-vector','Step '+(t.t-1),t.before);values('gradient-vector','g<sub>'+t.t+'</sub>',t.g);
    memory(t,c);values('multiplier-vector','Multiplier η / denominator',t.multiplier);
    t.denominator.forEach((denominator,i)=>{
      if(denominator!==c.epsilon||t.direction[i]!==0)return;
      const cell=$('multiplier-vector').querySelectorAll('.vector-cell')[i];
      cell.querySelector('strong').textContent='unused';cell.classList.add('unused-multiplier');
      cell.title='No gradient history yet. η / ε = '+fmt(t.multiplier[i])+', but direction = 0 and the update = 0.';
    });
    values('delta-vector','Δw<sub>'+t.t+'</sub>',t.delta);values('after-vector','Step '+t.t,t.after);
    $('loss-before').textContent=fmt(t.beforeLoss);$('loss-after').textContent=fmt(t.afterLoss);$('loss-after').classList.toggle('loss-increased',t.afterLoss>t.beforeLoss);
    $('loss-after-label').textContent=s.t?'Full loss after':'Full loss after (preview)';
    const opposed=t.g.findIndex((g,i)=>g*t.delta[i]>1e-12);
    let insight=c.method==='gd'?'No memory: the step points opposite the current gradient.':
      c.method==='momentum'?'Try two steps: past gradients can keep the update moving after the current gradient changes sign.':
      c.method==='adagrad'?'G stores a sum, not an average. Large accumulated g² makes that coordinate’s multiplier smaller.':
      'Adam averages direction and squared-gradient scale separately, then corrects their zero-initialization bias.';
    if(c.scenario==='sparse'&&c.method==='adagrad')insight='Compare the two G entries: rare features accumulate fewer gradients. A larger multiplier is not automatically a larger update; the current gradient still matters.';
    if(c.scenario==='noisy'&&['adam','momentum'].includes(c.method))insight='Each batch pulls toward different targets. Gradient memory smooths those directions; it does not guarantee that full-data loss decreases on every step.';
    if(opposed>=0)insight='On w'+(opposed+1)+', retained gradient history currently outweighs the reversed gradient. The actual update is not the same direction as −g.';
    else if(t.afterLoss>t.beforeLoss)insight=c.scenario==='valley'?'Loss rises on this step: its size overshoots. Even a negative-gradient direction does not guarantee a lower loss after a finite update.':
      'Full-data loss rose. This step uses a batch gradient, not the full-data gradient. Batch disagreement, memory or a large step can cause an increase.';
    $('optimizer-insight').textContent=insight;
    $('optimizer-boundary').hidden=M.inside(s.theta);
    $('optimizer-boundary').textContent='Parameters left the plot: ['+s.theta.map(fmt).join(', ')+']. Playback stopped; these values were not clipped. Reset or lower the LR.';
    $('optimizer-back').disabled=cursor===0;
    const stopped=s.t>=c.maxSteps||!M.inside(s.theta);
    $('optimizer-step').disabled=stopped;$('optimizer-play').disabled=stopped;
    $('optimizer-play').textContent=playing?'Pause':'Play';$('optimizer-play').setAttribute('aria-pressed',String(playing));
    $('optimizer-compare-note').hidden=!$('optimizer-compare').checked;
    drawPlot();$('optimizer-demo').dataset.ready='true';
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
  for(const id of ['optimizer-scenario','optimizer-method','optimizer-rate','optimizer-mu'])$(id).addEventListener('change',reset);
  $('optimizer-step').onclick=()=>{pause();forward();};
  $('optimizer-back').onclick=()=>{pause();if(cursor)cursor--;render();};
  $('optimizer-reset').onclick=reset;
  $('optimizer-play').onclick=()=>{if(playing){pause();return;}playing=true;tick();};
  $('optimizer-compare').onchange=()=>{pause();render();};
  $('optimizer-view-2d').onclick=()=>setView('2d');$('optimizer-view-3d').onclick=()=>setView('3d');
  $('optimizer-camera-reset').onclick=()=>surface.resetCamera();
  $('optimizer-memory').querySelector('summary').onclick=event=>{pause();if(current().config.method==='gd')event.preventDefault();};
  $('optimizer-scope').onclick=()=>{pause();$('optimizer-dialog').showModal();};
  $('optimizer-close').onclick=()=>$('optimizer-dialog').close();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  new ResizeObserver(()=>{if(view==='2d'&&Math.abs($('optimizer-plot').clientWidth-lastPlotWidth)>1&&frames.length)drawPlot();}).observe($('optimizer-plot'));
  window.ModelAtlasNavigation.mount($('model-navigation'),{repo:'optimizers_demo',label:'Optimizers'},window.MODEL_ATLAS_CATALOG,{adRoot:site});
  syncView();reset();
})();
