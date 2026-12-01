(() => {
 const $=id=>document.getElementById(id),base=new URL('.',document.currentScript.src);
 try {
  ModelAtlasNavigation.mount($('model-navigation'),{repo:'seq2seq_demo',label:'Seq2Seq'},MODEL_ATLAS_CATALOG,{adRoot:new URL('../',base)});
  const svg=d3.select('#seq-graph'),camera=svg.append('g');let scene;
  const zoom=d3.zoom().scaleExtent([.1,3]).on('zoom',e=>{camera.attr('transform',e.transform);$('seq-zoom').textContent=Math.round(e.transform.k*100)+'%';});
  svg.call(zoom).on('dblclick.zoom',null);
  function fit(){const {width,height}=svg.node().getBoundingClientRect(),k=Math.min((width-32)/scene.width,(height-24)/scene.height,1.2);svg.call(zoom.transform,d3.zoomIdentity.translate((width-scene.width*k)/2,(height-scene.height*k)/2).scale(k));}
  function render(){scene=ModelAtlasSeq2Seq.draw(camera.node(),SEQ2SEQ_EXAMPLE,$('seq-mode').value);$('seq-graph').dataset.ready='true';$('seq-footer').textContent=$('seq-mode').value==='teacher'?'Teacher forcing: target labels are examples, not predicted translations. The current label is not fed into its own step.':'Generation: dashed feedback chooses and embeds the previous output. Shown tokens are symbolic; no trained translator is being run.';}
  $('seq-mode').onchange=render;$('seq-fit').onclick=fit;$('seq-plus').onclick=()=>svg.call(zoom.scaleBy,1.2);$('seq-minus').onclick=()=>svg.call(zoom.scaleBy,.8);
  $('source-toggle').onclick=()=>$('source-dialog').showModal();$('close-source').onclick=()=>$('source-dialog').close();
  $('seq-export').onclick=()=>{
   const clone=svg.node().cloneNode(true),live=[svg.node(),...svg.node().querySelectorAll('*')],copy=[clone,...clone.querySelectorAll('*')];
   live.forEach((n,i)=>{const css=getComputedStyle(n);for(const key of ['fill','stroke','stroke-width','stroke-dasharray','font-family','font-size','font-weight','opacity'])copy[i].style.setProperty(key,css.getPropertyValue(key));});
   clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('viewBox',`0 0 ${scene.width} ${scene.height}`);clone.setAttribute('width',scene.width);clone.setAttribute('height',scene.height);clone.querySelector('g').removeAttribute('transform');
   const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml'})),a=document.createElement('a');a.href=url;a.download='seq2seq-'+$('seq-mode').value+'.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  render();fit();new ResizeObserver(fit).observe(svg.node());
 }catch(e){$('seq-error').hidden=false;$('seq-error').textContent=e.message;}
})();
