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
cases.push(...['sparse','noisy'].flatMap(scenario=>M.METHODS.flatMap(method=>[.01,.1,1].map(rate=>({scenario,method,rate,steps:40})))));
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
for(const scenario of Object.keys(M.SCENARIOS))for(const theta of [[4,2],[-1.3,.7],[0,0]]){
  const c=M.config({scenario}),period=M.SCENARIOS[scenario].period,epsilon=1e-6;
  let averageLoss=0,averageGradient=[0,0];
  for(let t=1;t<=period;t++){
    averageLoss+=M.batchLoss(theta,t,c)/period;
    const g=M.batchGradient(theta,t,c);
    for(let j=0;j<2;j++){
      averageGradient[j]+=g[j]/period;
      const plus=[...theta],minus=[...theta];plus[j]+=epsilon;minus[j]-=epsilon;
      assert(Math.abs(g[j]-(M.batchLoss(plus,t,c)-M.batchLoss(minus,t,c))/(2*epsilon))<1e-7);
    }
    close(M.batchGradient(theta,t+period,c),g,'reproducible batch cycle');
  }
  close(M.objective(theta,c),averageLoss,'full objective is the mean of actual batch losses');
  close(M.gradient(theta,c.curvature),averageGradient,'full gradient is the mean at fixed parameters');
}
const sparse=M.simulate({scenario:'sparse',method:'adagrad'},10);
assert(sparse.slice(0,10).every(s=>s.theta[1]===2&&s.G[1]===0),'Rare feature receives no gradient in the first nine steps');
close(sparse[10].last.g,[0,2]);close(sparse[10].G[1],4);
assert(sparse[10].last.multiplier[1]>sparse[10].last.multiplier[0]);
close(sparse[10].theta[0],sparse[9].theta[0]);
const sparseAdam=M.simulate({scenario:'sparse',method:'adam'},10).at(-1);
assert.equal(sparseAdam.last.g[0],0);assert.notEqual(sparseAdam.last.delta[0],0,'Dense Adam retains memory on a zero-gradient coordinate');
const noisy=M.step(M.create({scenario:'noisy',start:[0,0]}));
close(noisy.last.beforeLoss,6.25);assert(noisy.last.afterLoss>noisy.last.beforeLoss);
assert(noisy.last.afterBatchLoss<noisy.last.beforeBatchLoss,'A batch step can lower its batch loss while raising full loss');
close(noisy.last.fullGradient,[0,0]);close(noisy.last.g,[-2,-4]);
for(const scenario of Object.keys(M.SCENARIOS)){
  const history=M.simulate({scenario,method:'adam'},12),snapshot=JSON.stringify(history[9]);
  close(M.step(history[9]),history[10],'rewind reproduces batch, parameters and memory');
  assert.equal(JSON.stringify(history[9]),snapshot);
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
for(const config of [{scenario:'unknown'},{scenario:'sparse',curvature:[1,12]},{method:'unknown'},{rate:0},{rate:NaN},{momentum:1},{beta1:-1},{beta2:1},{epsilon:0},{start:[1]},{curvature:[1,0]}])assert.throws(()=>M.create(config));
assert.throws(()=>M.step({...start,t:100}));assert.throws(()=>M.step({...start,G:[-1,0]}));
assert.throws(()=>M.step({...start,theta:[1e200,1e200]}),/Nonfinite/);
assert.throws(()=>M.batchLoss([1],1,{scenario:'sparse'}));assert.throws(()=>M.batchGradient([Infinity,0],1,{scenario:'sparse'}));
assert.throws(()=>M.batch(0));
console.log('PASS optimizers: Python trajectories in all scenarios, batch/full finite-difference gradients, sparse exposure, noisy loss disagreement, replay, momentum, AdaGrad, Adam, no clipping and immutable state');
