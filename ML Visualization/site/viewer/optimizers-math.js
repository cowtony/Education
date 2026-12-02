/* Exact gradients of a declared quadratic; all optimizer updates are local and immutable. */
(function(root) {
  'use strict';
  const METHODS = ['gd','momentum','adagrad','adam'];
  const DEFAULTS = Object.freeze({method:'gd',rate:0.1,momentum:0.9,beta1:0.9,beta2:0.999,epsilon:1e-8,
    start:Object.freeze([4,2]),curvature:Object.freeze([1,12]),maxSteps:100});
  const pair = a => Array.isArray(a) && a.length===2 && a.every(Number.isFinite);
  function config(options={}) {
    const c={...DEFAULTS,...options,start:[...(options.start||DEFAULTS.start)],curvature:[...(options.curvature||DEFAULTS.curvature)]};
    if(!METHODS.includes(c.method)||!pair(c.start)||!pair(c.curvature)||c.curvature.some(x=>x<=0)||
       !Number.isFinite(c.rate)||c.rate<=0||!Number.isFinite(c.epsilon)||c.epsilon<=0||
       ![c.momentum,c.beta1,c.beta2].every(v=>Number.isFinite(v)&&v>=0&&v<1)||
       !Number.isInteger(c.maxSteps)||c.maxSteps<1||c.maxSteps>1000) throw Error('Invalid optimizer settings');
    return c;
  }
  function loss(theta,curvature=DEFAULTS.curvature) {
    if(!pair(theta)||!pair(curvature)||curvature.some(x=>x<=0))throw Error('Invalid loss input');
    return 0.5*theta.reduce((sum,w,i)=>sum+curvature[i]*w*w,0);
  }
  function gradient(theta,curvature=DEFAULTS.curvature) {
    if(!pair(theta)||!pair(curvature)||curvature.some(x=>x<=0))throw Error('Invalid gradient input');
    return theta.map((w,i)=>curvature[i]*w);
  }
  function create(options={}) {
    const c=config(options);
    if(!Number.isFinite(loss(c.start,c.curvature)))throw Error('Nonfinite initial loss');
    return {config:c,t:0,theta:[...c.start],u:[0,0],G:[0,0],m:[0,0],v:[0,0],last:null};
  }
  function step(state) {
    const c=config(state.config);
    if(!Number.isInteger(state.t)||state.t<0||state.t>=c.maxSteps||
       ![state.theta,state.u,state.G,state.m,state.v].every(pair)||
       [...state.G,...state.v].some(x=>x<0))throw Error('Invalid state or step limit reached');
    const t=state.t+1,before=[...state.theta],g=gradient(before,c.curvature);
    let u=[...state.u],G=[...state.G],m=[...state.m],v=[...state.v];
    let direction=[...g],denominator=[1,1],mHat=null,vHat=null;
    if(c.method==='momentum') {
      u=g.map((x,i)=>c.momentum*u[i]+x);direction=[...u];
    } else if(c.method==='adagrad') {
      G=g.map((x,i)=>G[i]+x*x);denominator=G.map(x=>Math.sqrt(x)+c.epsilon);
    } else if(c.method==='adam') {
      m=g.map((x,i)=>c.beta1*m[i]+(1-c.beta1)*x);
      v=g.map((x,i)=>c.beta2*v[i]+(1-c.beta2)*x*x);
      mHat=m.map(x=>x/(1-c.beta1**t));vHat=v.map(x=>x/(1-c.beta2**t));
      direction=[...mHat];denominator=vHat.map(x=>Math.sqrt(x)+c.epsilon);
    }
    const multiplier=denominator.map(x=>c.rate/x);
    const delta=direction.map((x,i)=>-multiplier[i]*x);
    const theta=before.map((x,i)=>x+delta[i]);
    const beforeLoss=loss(before,c.curvature),afterLoss=loss(theta,c.curvature);
    if(![...g,...u,...G,...m,...v,...(mHat||[]),...(vHat||[]),...denominator,...multiplier,...delta,...theta,beforeLoss,afterLoss].every(Number.isFinite))
      throw Error('Nonfinite update; previous state was not changed');
    const last={t,method:c.method,before,g,previous:{u:[...state.u],G:[...state.G],m:[...state.m],v:[...state.v]},
      u,G,m,v,mHat,vHat,direction,denominator,multiplier,delta,after:[...theta],beforeLoss,afterLoss};
    return {config:c,t,theta,u,G,m,v,last};
  }
  function simulate(options,steps) {
    let s=create(options);
    if(!Number.isInteger(steps)||steps<0||steps>s.config.maxSteps)throw Error('Invalid trajectory length');
    const states=[s];
    for(let i=0;i<steps;i++){s=step(s);states.push(s);}
    return states;
  }
  function inside(theta) { return pair(theta)&&Math.abs(theta[0])<=5&&Math.abs(theta[1])<=3; }
  const api={METHODS,DEFAULTS,config,loss,gradient,create,step,simulate,inside};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MLVisualizationOptimizers=api;
})(globalThis);
