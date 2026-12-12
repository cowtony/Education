const assert=require('node:assert/strict');
const M=require('./optimizers-math.js'),P=require('./optimizers-landscape.js');
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const surface=P.surface();
assert.equal(surface.x.length,51);assert.equal(surface.y.length,61);
assert.equal(P.MAX_LOSS,66.5);assert(P.FLOOR<0);
surface.z.forEach((row,j)=>row.forEach((z,i)=>{
  near(z,M.loss([surface.x[i],surface.y[j]]));
  near(surface.surfacecolor[j][i]**2*P.MAX_LOSS,z);
}));
surface.colorscale.forEach(([offset,color],i)=>{near(offset**2,i/5);assert.equal(color,P.COLORS[i]);});
const states=M.simulate({method:'momentum'},2),snapshot=JSON.stringify(states);
const model={tracks:[{...P.cutPath(states),method:'momentum',selected:true,color:'#a77e26',name:'Momentum'}],step:2,start:[4,2]};
const traces=P.traces(model),steps=traces.find(t=>t.meta.kind==='steps'),line=traces.find(t=>t.meta.kind==='path');
assert.deepEqual(steps.x,states.map(s=>s.theta[0]));assert.deepEqual(steps.y,states.map(s=>s.theta[1]));
assert.deepEqual(steps.z,states.map(s=>M.loss(s.theta)));assert.deepEqual(steps.customdata,[0,1,2]);
assert.equal(line.x.length,41);
line.x.forEach((x,i)=>near(line.z[i],M.loss([x,line.y[i]])));
assert(traces.find(t=>t.meta.kind==='projection').z.every(z=>z===P.FLOOR));
assert.equal(JSON.stringify(states),snapshot);
const exit=M.simulate({method:'gd',rate:1},1),cut=P.cutPath(exit);
assert.deepEqual(exit[1].theta,[0,-22]);assert.equal(cut.exited,1);near(cut.points.at(-1)[1],-3);
const clipped=P.traces({tracks:[{...cut,method:'gd',selected:true,color:'#566e77',name:'Gradient descent'}],step:1,start:[4,2]});
assert.equal(clipped.find(t=>t.meta.kind==='steps').x.length,1);
assert(!clipped.some(t=>t.meta.kind==='current'));
assert.equal(clipped.find(t=>t.meta.kind==='boundary').marker.symbol,'diamond-open');
assert.equal(P.cutPath(M.simulate({method:'gd'},0)).points.length,1);
for(const scenario of ['sparse','noisy']){
  const config=M.config({scenario}),range=P.limits(config),grid=P.surface(config);
  grid.z.forEach((row,j)=>row.forEach((z,i)=>{
    near(z,M.objective([grid.x[i],grid.y[j]],config));
    near(grid.surfacecolor[j][i]**2*range.span+range.min,z);
  }));
  const states=M.simulate(config,12),lines=P.traces({config,tracks:[{...P.cutPath(states),method:'gd',selected:true,color:'#566e77',name:'SGD'}],step:12,start:[4,2]});
  const dots=lines.find(t=>t.meta.kind==='steps');assert.deepEqual(dots.z,states.map(s=>M.objective(s.theta,config)));
  assert.equal(lines.find(t=>t.meta.kind==='minimum').z[0],range.min);
  assert(lines.find(t=>t.meta.kind==='projection').z.every(z=>z===range.floor));
}
assert.equal(P.limits({scenario:'noisy'}).min,6.25);
for(const scenario of Object.keys(M.SCENARIOS))for(const method of M.METHODS){
  const config=M.config({scenario,method});
  for(const state of M.simulate(config,50).slice(1)){
    const trace=state.last;if(!M.inside(trace.before))continue;
    const d=P.directions(trace,config);
    assert.deepEqual(d.origin,trace.before);assert.equal(d.step,state.t-1);
    assert.deepEqual(d.arrows[0].vector,trace.g.map(x=>-x));assert.deepEqual(d.arrows[1].vector,trace.delta);
    for(const a of d.arrows){
      const delta=a.tip.map((x,i)=>x-d.origin[i]);
      near(delta[0]*a.vector[1]-delta[1]*a.vector[0],0);
      assert(delta.reduce((sum,x,i)=>sum+x*a.vector[i],0)>=-1e-10);
      assert(a.points.every(p=>M.inside(p)));
      if(trace.fullGradient.reduce((sum,g,i)=>sum+g*a.unit[i],0)<0){
        const loss=a.points.map(p=>M.objective(p,config));
        for(let i=1;i<loss.length;i++)assert(loss[i]<=loss[i-1]+1e-10,'Downhill direction must not curl past the line minimum');
      }
    }
    const plotted=P.traces({config,tracks:[],start:config.start,step:state.t,trace});
    assert.deepEqual(plotted.find(t=>t.meta.kind==='direction-origin').x,[trace.before[0]]);
    for(const arrow of plotted.filter(t=>t.meta.kind==='direction')){
      assert.deepEqual(arrow.meta.origin,trace.before);
      arrow.x.forEach((x,i)=>near(arrow.z[i],M.objective([x,arrow.y[i]],config)));
    }
  }
}
const still=M.step(M.create({start:[0,0]}));
assert(P.directions(still.last).arrows.every(a=>a.zero&&a.distance===0));
const retained=M.create({method:'momentum',start:[0,0]});retained.u=[2,-1];
const drift=P.directions(M.step(retained).last);assert(drift.arrows[0].zero);assert(!drift.arrows[1].zero);
console.log('PASS shared landscape: exact objective heights and colors, actual step dots, on-surface connectors, projection and non-clamping boundary');
