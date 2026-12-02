const assert=require('node:assert/strict'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const M=require('./optimizers-math');
function close(a,b,label='number'){
  if(typeof a==='number'){assert(Number.isFinite(a)&&Number.isFinite(b));assert(Math.abs(a-b)<2e-10*Math.max(1,Math.abs(b)),label+': '+a+' vs '+b);}
  else if(Array.isArray(a)){assert.equal(a.length,b.length,label);a.forEach((x,i)=>close(x,b[i],label+'['+i+']'));}
  else if(a&&typeof a==='object'){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),label);for(const k of Object.keys(a))close(a[k],b[k],label+'.'+k);}
  else assert.equal(a,b,label);
}
const cases=M.METHODS.flatMap(method=>[.01,.1,1].map(rate=>({method,rate,steps:60})));
cases.push({method:'momentum',rate:.1,momentum:0,steps:12},{method:'adam',rate:.1,epsilon:.5,beta1:.5,beta2:.8,steps:5},
  {method:'adagrad',rate:.1,start:[0,0],steps:4},{method:'adam',rate:.1,start:[0,0],steps:4});
const reference=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-B',path.join(__dirname,'demos/optimizers/reference.py'),'--cases',JSON.stringify(cases)],{encoding:'utf8',maxBuffer:12*1024*1024}));
for(const [i,options]of cases.entries()){
  const {steps,...config}=options;
  const sequence=M.simulate(config,steps);
  close(sequence.slice(1).map(s=>s.last),reference[i],'independent Python trajectory '+i);
}
for(const theta of [[4,2],[-1.3,.7],[0,0]]){
  const g=M.gradient(theta),epsilon=1e-6;
  for(let j=0;j<2;j++){
    const plus=[...theta],minus=[...theta];plus[j]+=epsilon;minus[j]-=epsilon;
    assert(Math.abs(g[j]-(M.loss(plus)-M.loss(minus))/(2*epsilon))<1e-7);
  }
}
const start=M.create(),before=JSON.stringify(start),one=M.step(start);
close(one.theta,[3.6,-.4]);close(one.last.g,[4,24]);close(one.last.beforeLoss,32);close(one.last.afterLoss,7.44);
assert.equal(JSON.stringify(start),before,'No mutation of input parameters or optimizer buffers');
const gd=M.simulate({method:'gd'},20),zeroMomentum=M.simulate({method:'momentum',momentum:0},20);
close(gd.map(s=>s.theta),zeroMomentum.map(s=>s.theta));
const momentum=M.simulate({method:'momentum'},2).at(-1);
close(momentum.theta,[2.88,-2.08]);assert(momentum.last.g[1]<0&&momentum.last.delta[1]<0,'Momentum can outweigh a reversed current gradient');
const accumulated=M.simulate({method:'adagrad'},40);
for(let t=2;t<accumulated.length;t++)for(let j=0;j<2;j++){
  assert(accumulated[t].G[j]>=accumulated[t-1].G[j]);
  assert(accumulated[t].last.multiplier[j]<=accumulated[t-1].last.multiplier[j]);
}
const adam=M.step(M.create({method:'adam'}));
close(adam.last.mHat,adam.last.g);close(adam.last.vHat,adam.last.g.map(g=>g*g));close(adam.theta,[3.9,1.9]);
const silent=M.create({method:'momentum',start:[0,0]});silent.t=2;silent.u=[2,-1];
close(M.step(silent).theta,[-.18,.09],'Zero current gradient need not erase momentum');
const divergent=M.step(M.create({method:'gd',rate:1}));close(divergent.theta,[0,-22]);assert(!M.inside(divergent.theta),'View limits do not clamp updates');
for(const config of [{method:'unknown'},{rate:0},{rate:NaN},{momentum:1},{beta1:-1},{beta2:1},{epsilon:0},{start:[1]},{curvature:[1,0]}])assert.throws(()=>M.create(config));
assert.throws(()=>M.step({...start,t:100}));assert.throws(()=>M.step({...start,G:[-1,0]}));
assert.throws(()=>M.step({...start,theta:[1e200,1e200]}),/Nonfinite/);
console.log('PASS optimizers: Python trajectories, finite-difference gradients, momentum/sign reversal, per-coordinate AdaGrad, Adam bias correction, zero gradient, no clipping and immutable state');
