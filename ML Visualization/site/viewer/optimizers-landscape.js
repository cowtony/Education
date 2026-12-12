/* Shared plot geometry; the optional 3D renderer never advances optimizer state. */
(function(root) {
  'use strict';
  const M=typeof module==='object'&&module.exports?require('./optimizers-math.js'):root.MLVisualizationOptimizers;
  const COLORS=Object.freeze(['#294bb8','#258bd2','#25b7b8','#d5df56','#f4a347','#c83939']);
  function limits(options={}) {
    const c=M.config(options),min=M.objective([0,0],c),max=M.objective([5,3],c);
    return {min,max,span:max-min,floor:min-Math.ceil((max-min)*0.12)};
  }
  const MAX_LOSS=limits().max,FLOOR=limits().floor;
  const CAMERA=Object.freeze({eye:Object.freeze({x:1.7,y:1.25,z:1.7}),up:Object.freeze({x:0,y:0,z:1}),center:Object.freeze({x:0,y:0,z:0})});
  const vendor=typeof document!=='undefined'?new URL('vendor/plotly-gl3d-4.3.1.min.js',document.currentScript.src).href:null;
  let library;

  function cutPath(states) {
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

  function directions(trace,options={}) {
    const origin=[...trace.before],c=M.config(options),fullGradient=M.gradient(origin,c.curvature),length=1.3;
    const arrows=[{key:'gradient',label:'−g',color:'#b56b49',vector:trace.g.map(x=>-x)},
      {key:'update',label:'Δw',color:'#217c6c',vector:[...trace.delta]}].map(arrow=>{
      const norm=Math.hypot(...arrow.vector),unit=arrow.vector.map(x=>norm?x/norm:0);
      let distance=norm?length:0;
      const slope=fullGradient.reduce((sum,g,i)=>sum+g*unit[i],0),curvature=c.curvature.reduce((sum,a,i)=>sum+a*unit[i]**2,0);
      // A visibility-scaled downhill arrow must not wrap past the line minimum and point uphill.
      if(slope<0)distance=Math.min(distance,-0.85*slope/curvature);
      // Shorten at the view boundary without changing the parameter-space direction.
      unit.forEach((value,i)=>{
        const bound=i?3:5;
        if(value>0)distance=Math.min(distance,(bound-origin[i])/value);
        if(value<0)distance=Math.min(distance,(-bound-origin[i])/value);
      });
      distance=Math.max(0,distance)*(arrow.key==='update'?0.72:1);
      const tip=origin.map((x,i)=>x+unit[i]*distance),headLength=Math.min(0.25,distance*0.3),perpendicular=[-unit[1],unit[0]];
      const wing=sign=>tip.map((x,i)=>x-unit[i]*headLength+sign*perpendicular[i]*headLength*0.6);
      return {...arrow,unit,zero:norm===0,distance,tip,
        points:Array.from({length:13},(_,i)=>origin.map((x,j)=>x+unit[j]*distance*i/12)),head:[wing(1),tip,wing(-1)]};
    });
    return {origin,step:trace.t-1,arrows};
  }

  function surface(options={}) {
    const c=M.config(options),range=limits(c);
    const x=Array.from({length:51},(_,i)=>-5+i/5),y=Array.from({length:61},(_,i)=>-3+i/10);
    const z=y.map(w2=>x.map(w1=>M.objective([w1,w2],c)));
    return {type:'surface',name:'Loss',meta:{kind:'loss-surface'},x,y,z,
      surfacecolor:z.map(row=>row.map(loss=>Math.sqrt((loss-range.min)/range.span))),cmin:0,cmax:1,
      colorscale:COLORS.map((color,i)=>[Math.sqrt(i/(COLORS.length-1)),color]),
      opacity:0.9,lighting:{ambient:0.9,diffuse:0.2,specular:0,roughness:1},
      contours:{z:{show:true,start:range.min,end:range.max,size:range.span/8,color:'rgba(255,255,255,0.35)',width:1}},
      colorbar:{title:{text:'Loss',side:'top'},orientation:'h',x:0.5,y:0.01,xanchor:'center',yanchor:'bottom',
        len:0.44,thickness:9,outlinewidth:0,tickvals:[0,1],ticktext:[range.min,range.max].map(value=>String(Number(value.toFixed(4)))),tickfont:{size:10}},
      hovertemplate:'w₁ = %{x:.2f}<br>w₂ = %{y:.2f}<br>Loss = %{z:.4f}<extra></extra>'};
  }

  function coordinates(points,height,options) {
    return {x:points.map(p=>p[0]),y:points.map(p=>p[1]),z:points.map(p=>height===undefined?M.objective(p,options):height)};
  }

  function traces(model) {
    const c=M.config(model.config),range=limits(c),data=[surface(c)];
    const scatter=(points,options,height)=>({type:'scatter3d',showlegend:false,...coordinates(points,height,c),...options});
    for(const track of model.tracks){
      const {points,selected,color,method,name,exited}=track;
      // Intermediate vertices keep connectors on L(w); only real steps get dots.
      const line=[points[0]];
      for(let i=1;i<points.length;i++)for(let k=1;k<=20;k++)line.push(points[i-1].map((a,j)=>a+(points[i][j]-a)*k/20));
      data.push(scatter(points,{mode:'lines',line:{color,width:selected?3:2,dash:'dash'},opacity:0.5,
        hoverinfo:'skip',meta:{kind:'projection',method}},range.floor));
      data.push(scatter(line,{mode:'lines',line:{color:'#ffffff',width:selected?8:5},hoverinfo:'skip',meta:{kind:'path-halo',method}}));
      data.push(scatter(line,{mode:'lines',line:{color,width:selected?4:2.5},hoverinfo:'skip',meta:{kind:'path',method}}));
      const steps=exited?points.slice(0,-1):points;
      data.push(scatter(steps,{name,mode:'markers',marker:{color,size:selected?3.5:2.5,line:{color:'#ffffff',width:1}},
        customdata:steps.map((_,i)=>i),meta:{kind:'steps',method},
        hovertemplate:name+' · step %{customdata}<br>w₁ = %{x:.4f}<br>w₂ = %{y:.4f}<br>Loss = %{z:.4f}<extra></extra>'}));
      const last=points.at(-1);
      if(exited||selected)data.push(scatter([last],{mode:'markers',name:exited?'View boundary':name,
        marker:{color,size:selected?6:4,symbol:exited?'diamond-open':'circle',line:{color:'#ffffff',width:2}},
        meta:{kind:exited?'boundary':'current',method},
        hovertemplate:exited?'View boundary, not a clipped update<extra></extra>':name+' · step '+model.step+'<br>w₁ = %{x:.4f}<br>w₂ = %{y:.4f}<br>Loss = %{z:.4f}<extra></extra>'}));
      if(selected)data.push({type:'scatter3d',mode:'lines',x:[last[0],last[0]],y:[last[1],last[1]],z:[range.floor,M.objective(last,c)],
        line:{color,width:2,dash:'dot'},opacity:0.5,hoverinfo:'skip',showlegend:false,meta:{kind:'height-guide',method}});
    }
    data.push(scatter([model.start],{mode:'markers',marker:{color:'#263449',size:4,symbol:'circle-open',line:{color:'#ffffff',width:2}},
      meta:{kind:'start'},hovertemplate:'Start<br>w₁ = %{x}<br>w₂ = %{y}<br>Loss = %{z:.4f}<extra></extra>'}));
    data.push(scatter([[0,0]],{mode:'markers',marker:{color:'#ffffff',size:4,symbol:'cross'},
      meta:{kind:'minimum'},hovertemplate:'Minimum<br>w₁ = 0, w₂ = 0<br>Loss = %{z:.4f}<extra></extra>'}));
    if(model.trace){
      const direction=directions(model.trace,c);
      for(const arrow of direction.arrows){
        if(arrow.distance===0)continue;
        const points=[...arrow.points,null,...arrow.head];
        const geometry={x:points.map(p=>p?.[0]??null),y:points.map(p=>p?.[1]??null),z:points.map(p=>p?M.objective(p,c):null)};
        data.push({type:'scatter3d',mode:'lines',...geometry,showlegend:false,hoverinfo:'skip',
          line:{color:'#ffffff',width:9},meta:{kind:'direction-halo',direction:arrow.key}});
        data.push({type:'scatter3d',mode:'lines',...coordinates(arrow.points,undefined,c),showlegend:false,name:arrow.label,
          line:{color:arrow.color,width:5,dash:arrow.key==='gradient'?'dash':'solid'},
          meta:{kind:'direction',direction:arrow.key,vector:arrow.vector,origin:direction.origin,step:direction.step},
          hovertemplate:arrow.label+' direction from step '+direction.step+'<br>Arrows are scaled, not step sizes<extra></extra>'});
        data.push({type:'scatter3d',mode:'lines',...coordinates(arrow.head,undefined,c),showlegend:false,hoverinfo:'skip',
          line:{color:arrow.color,width:5},meta:{kind:'direction-head',direction:arrow.key}});
      }
      data.push(scatter([direction.origin],{mode:'markers',marker:{color:'#ffffff',size:5,symbol:'circle',line:{color:'#263449',width:2}},
        meta:{kind:'direction-origin',step:direction.step},hovertemplate:'Update starts here: step '+direction.step+'<br>Loss = %{z:.4f}<extra></extra>'}));
    }
    return data;
  }

  function directionLabels(trace,options) {
    if(!trace)return [];
    const d=directions(trace,options),label=(point,text,color,xshift,yshift)=>({x:point[0],y:point[1],z:M.objective(point,options),text,showarrow:false,
      xshift,yshift,bgcolor:'rgba(255,255,255,0.9)',borderpad:2,font:{size:11,color}});
    return d.arrows.filter(a=>a.distance>0).map(a=>
      label(a.tip,a.label,a.color,a.key==='gradient'?-10:10,a.key==='gradient'?26:-26));
  }

  function loadLibrary() {
    if(root.Plotly)return Promise.resolve(root.Plotly);
    if(!library)library=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=vendor;script.async=true;
      script.onload=()=>root.Plotly?resolve(root.Plotly):reject(Error('3D library did not initialize.'));
      script.onerror=()=>{script.remove();reject(Error('The local 3D library could not load.'));};
      document.head.append(script);
    }).catch(error=>{library=null;throw error;});
    return library;
  }

  function mount(host,{onError=()=>{}}={}) {
    let plotly=null,pending=null,busy=false,initialized=false,camera=structuredClone(CAMERA),resizeFrame,pinchDistance=null,viewportScale=1;
    const scaledEye=(eye,scale)=>Object.fromEntries(Object.entries(eye).map(([key,value])=>[key,value*scale]));
    function fitViewport() {
      const scale=Math.max(1,340/Math.max(240,host.clientWidth));
      if(scale===viewportScale)return false;
      camera={...camera,eye:scaledEye(camera.eye,scale/viewportScale)};viewportScale=scale;return true;
    }
    function layout(options,trace) {
      fitViewport();
      const range=limits(options);
      const axis={showbackground:false,gridcolor:'#d7dfe3',zerolinecolor:'#aab7bf',showspikes:false,tickfont:{size:10},title:{font:{size:11}}};
      return {autosize:true,margin:{l:0,r:0,t:0,b:0},paper_bgcolor:'rgba(0,0,0,0)',showlegend:false,
        font:{family:'sans-serif',size:11,color:'#465762'},uirevision:'optimizer-camera',
        scene:{domain:{x:[0,1],y:[0.14,1]},dragmode:'orbit',camera,annotations:directionLabels(trace,options),
          aspectmode:'manual',aspectratio:{x:1.45,y:0.87,z:0.95},
          xaxis:{...axis,title:{text:'w₁'},range:[-5,5],dtick:2},
          yaxis:{...axis,title:{text:'w₂'},range:[-3,3],dtick:1},
          zaxis:{...axis,title:{text:'L'},range:[range.floor,range.max+range.span*0.03],nticks:4,showbackground:true,backgroundcolor:'#f2f5f6'}}};
    }
    function fail(error) {
      pending=null;initialized=false;host.dataset.ready='false';host.dataset.error='true';
      if(plotly)plotly.purge(host);
      onError(error);
    }
    async function drain() {
      busy=true;
      try{
        if(!plotly){
          const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
          if(!gl)throw Error('WebGL is unavailable in this browser.');
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          plotly=await loadLibrary();
        }
        while(pending&&!host.hidden){
          const model=pending;pending=null;
          await plotly[initialized?'react':'newPlot'](host,traces(model),layout(model.config,model.trace),{displayModeBar:false,displaylogo:false,scrollZoom:false,
            responsive:false,plotGlPixelRatio:Math.min(root.devicePixelRatio||1,2)});
          if(!initialized){
            // Save the in-progress camera too, so playback cannot restore a pre-drag view.
            for(const eventName of ['plotly_relayouting','plotly_relayout'])host.on(eventName,event=>{
              if(event['scene.camera'])camera=structuredClone(event['scene.camera']);
            });
            host.on('plotly_webglcontextlost',()=>fail(Error('The 3D graphics context was lost.')));
            initialized=true;
          }
          host.dataset.step=String(model.step);host.dataset.ready='true';delete host.dataset.error;
        }
      }catch(error){fail(error);}finally{busy=false;}
    }
    function render(model) {pending=model;host.dataset.ready='false';if(!busy)void drain();}
    function resetCamera() {
      camera={...structuredClone(CAMERA),eye:scaledEye(CAMERA.eye,viewportScale)};
      if(initialized)void plotly.relayout(host,{'scene.camera':camera});
    }
    function zoom(factor) {
      const radius=Math.hypot(camera.eye.x,camera.eye.y,camera.eye.z),scale=Math.max(0.7,Math.min(6,radius*factor))/radius;
      camera={...camera,eye:scaledEye(camera.eye,scale)};
      void plotly.relayout(host,{'scene.camera':camera});
    }
    // Apply zoom through relayout so the saved camera includes the final wheel/pinch delta.
    host.addEventListener('wheel',event=>{
      if(!initialized)return;
      event.preventDefault();event.stopPropagation();
      const unit=event.deltaMode===1?16:event.deltaMode===2?host.clientHeight:1;
      zoom(Math.exp(Math.max(-0.6,Math.min(0.6,event.deltaY*unit*0.0015))));
    },{capture:true,passive:false});
    const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    host.addEventListener('touchstart',event=>{
      if(!initialized||event.touches.length!==2)return;
      event.preventDefault();event.stopPropagation();pinchDistance=distance(event.touches);
    },{capture:true,passive:false});
    host.addEventListener('touchmove',event=>{
      if(pinchDistance===null)return;
      event.preventDefault();event.stopPropagation();
      if(event.touches.length===2){const next=distance(event.touches);if(next>0&&pinchDistance>0)zoom(pinchDistance/next);pinchDistance=next;}
    },{capture:true,passive:false});
    for(const type of ['touchend','touchcancel'])host.addEventListener(type,event=>{
      if(pinchDistance===null)return;
      event.preventDefault();event.stopPropagation();if(!event.touches.length)pinchDistance=null;
    },{capture:true,passive:false});
    host.addEventListener('keydown',event=>{
      if(!initialized||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','Home'].includes(event.key))return;
      event.preventDefault();
      if(event.key==='Home'){resetCamera();return;}
      const eye=camera.eye,r=Math.hypot(eye.x,eye.y,eye.z);
      let azimuth=Math.atan2(eye.y,eye.x),elevation=Math.asin(eye.z/r),radius=r;
      if(event.key==='ArrowLeft')azimuth-=Math.PI/18;
      if(event.key==='ArrowRight')azimuth+=Math.PI/18;
      if(event.key==='ArrowUp')elevation=Math.min(1.45,elevation+Math.PI/18);
      if(event.key==='ArrowDown')elevation=Math.max(0.12,elevation-Math.PI/18);
      if(['+','='].includes(event.key))radius=Math.max(0.7,r*0.9);
      if(event.key==='-')radius=Math.min(6,r*1.1);
      camera={...camera,eye:{x:radius*Math.cos(elevation)*Math.cos(azimuth),y:radius*Math.cos(elevation)*Math.sin(azimuth),z:radius*Math.sin(elevation)}};
      void plotly.relayout(host,{'scene.camera':camera});
    });
    new ResizeObserver(()=>{
      cancelAnimationFrame(resizeFrame);
      resizeFrame=requestAnimationFrame(()=>{
        if(initialized&&!host.hidden){if(fitViewport())void plotly.relayout(host,{'scene.camera':camera});void plotly.Plots.resize(host);}
      });
    }).observe(host);
    return {render,resetCamera};
  }
  const api={COLORS,MAX_LOSS,FLOOR,CAMERA,limits,cutPath,directions,surface,traces,mount};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MLVisualizationOptimizerLandscape=api;
})(globalThis);
