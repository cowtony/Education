/* Shared visual boundaries and ports for the recurrent teaching pages. */
(function(root) {
  const svg = () => root.ModelAtlasLessonSVG || require('./lesson-svg');
  function activation(parent, type, x, y, shape, attrs = {}) {
    const {el} = svg(), size = 60;
    const group = el('g', {class:'recurrent-activation', transform:`translate(${x-size/2},${y-size/2})`, ...attrs});
    parent.append(group);
    root.ModelAtlasActivationGlyph.drawBadge(group,{title:type,shape:`[${shape}]`,activation:{type}},
      {size,showShape:false});
    return group;
  }
  function embedding(parent, p) {
    const {el,text} = svg(), frame = p.embedding;
    if (!frame) return;
    const group = el('g',{class:'recurrent-embedding-layer',role:'group','aria-label':'Embedding layer below the recurrent layer'});
    group.append(el('rect',{...frame,rx:9,class:'recurrent-embedding-frame'}));
    text(group,'Embedding Layer',frame.x+frame.width-18,frame.y+25,'recurrent-embedding-title','end');
    parent.append(group);
  }
  function exit(parent, p, top = 0) {
    if (!p.output) return;
    const {el} = svg(), out=p.output;
    const points=out.points.map(q=>({...q}));
    const last=points.at(-1), end={x:last.x,y:top};
    points.push({x:last.x,y:last.y+(top-last.y)/3},{x:end.x,y:top-(top-last.y)/3},end);
    let d=`M${points[0].x},${points[0].y}`;
    for(let i=1;i<points.length;i+=3)d+='C'+points.slice(i,i+3).map(q=>`${q.x},${q.y}`).join(' ');
    parent.append(el('path',{class:'recurrent-readout-link','data-from-part':out.id,'data-to':'readout.affine',
      d,fill:'none',style:'fill:none'}));
  }
  function outputFromState(id, rect, width) {
    const start={x:rect.x+rect.width+3,y:rect.y+rect.height/2};
    const lane=Math.min(width-6,start.x+24), y=-10, center=width/2;
    return {id,x:center,points:[start,{x:lane,y:start.y},{x:lane,y:start.y-20},{x:lane,y:start.y-36},
      {x:lane,y:y+24},{x:lane,y},{x:lane-24,y},
      {x:center+36,y},{x:center,y},{x:center,y:y-24}]};
  }
  function kernelRows(parent, dense, {inputDim, inputLabel, hiddenLabel, lowerLayer=false}) {
    const {el,text}=svg(),w=dense.parts.find(p=>p.role==='weight');
    const weight=parent.querySelector('.dense-weight'),input=parent.querySelector('.dense-input');
    weight.dataset.inputRows=inputDim;weight.dataset.inputSource=inputLabel;weight.dataset.recurrentSource=hiddenLabel;
    for(const cell of weight.querySelectorAll('.tensor-cell'))cell.dataset.kernelSlice=+cell.dataset.row<inputDim?'input':'recurrent';
    for(const cell of input.querySelectorAll('.tensor-cell'))cell.dataset.concatPart=+cell.dataset.col<inputDim?(lowerLayer?'u':'x'):'h';
    const before=w.geometry.rowIndices.filter(row=>row<inputDim).length;
    const divider=w.gridY+before*(dense.cell+dense.gap)-dense.gap/2;
    weight.append(el('path',{class:'kernel-row-divider',d:`M${w.gridX-2},${divider}H${w.gridX+w.geometry.width+2}`,fill:'none'}));
    const labels=[...weight.querySelectorAll('.tensor-dimension')];
    const center=w.left+w.blockWidth/2;
    for(const [i,label]of labels.entries()) {
      const row=el('g',{class:'kernel-row-legend','data-slice':i?'recurrent':'input'}),y=+label.getAttribute('y')+i*7;
      row.append(el('rect',{class:'kernel-row-swatch',x:center-47,y:y-7,width:7,height:7,rx:1}));
      text(row,`${i?hiddenLabel:inputLabel}: ${i?w.shape[0]-inputDim:inputDim} rows`,center-35,y,'kernel-slice-label','start');
      label.replaceWith(row);
    }
  }
  const api={activation,embedding,exit,outputFromState,kernelRows};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ModelAtlasRecurrentParts=api;
})(globalThis);
