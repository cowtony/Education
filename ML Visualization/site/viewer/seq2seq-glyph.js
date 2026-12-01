/* Fixed-context Seq2Seq: the final encoder state initializes, rather than attends. */
(function(root){
  function plan(f,mode='teacher') {
    if(!['teacher','generation'].includes(mode))throw new Error('Unknown decoder input mode');
    const decoder=f.targets.map((_,i)=>({id:`decoder.${i+1}`,time:i+1,x:1040+i*220,y:320}));
    const encoder=f.source.map((_,i)=>({id:`encoder.${i+1}`,time:i+1,x:180+i*200,y:320}));
    const decoderInputs=mode==='teacher'?['<BOS>',...f.targets.slice(0,-1)]:decoder.map((_,i)=>i?`ŷ_${i}`:'<BOS>');
    return {width:1800,height:650,decoder,encoder,decoderInputs,mode,
      head:{x:820,y:90,width:960,height:60},
      frames:{encoder:{x:20,y:210,width:670,height:220},decoder:{x:820,y:210,width:960,height:220}},
      embeddings:{source:{x:20,y:480,width:670,height:128},target:{x:820,y:480,width:960,height:128}}};
  }
  function draw(parent,f,mode) {
    const p=plan(f,mode),{el,text}=root.ModelAtlasLessonSVG;
    const g=el('g',{class:'seq-diagram','data-mode':mode});parent.replaceChildren(g);
    const frames=el('g'),routes=el('g'),content=el('g');g.append(frames,routes,content);
    function path(from,to,points,kind='state') {
      let d=`M${points[0].x},${points[0].y}`;
      for(let i=1;i<points.length;i+=3)d+='C'+points.slice(i,i+3).map(q=>`${q.x},${q.y}`).join(' ');
      const e=el('path',{class:'seq-route '+kind,'data-from':from,'data-to':to,d,fill:'none',style:'fill:none'});routes.append(e);
      const end=points.at(-1),control=points.at(-2),angle=Math.atan2(end.y-control.y,end.x-control.x)*180/Math.PI;
      routes.append(el('path',{class:'seq-arrow '+kind,d:'M-7,-3L0,0L-7,3Z',transform:`translate(${end.x},${end.y}) rotate(${angle})`}));
      return e;
    }
    const point=(x,y)=>({x,y});
    function up(from,to,x,y,endY){return path(from,to,[point(x,y),point(x,y-25),point(x,endY+25),point(x,endY)]);}
    for(const [name,frame]of Object.entries(p.frames)) {
      frames.append(el('rect',{...frame,rx:10,class:'seq-frame','data-section':name}));
      text(content,name==='encoder'?'Encoder LSTM':'Decoder LSTM',frame.x+20,frame.y+27,'seq-title','start');
      text(content,`W_${name==='encoder'?'enc':'dec'} [${f.inputDim+f.hiddenDim},${4*f.hiddenDim}] + b [${4*f.hiddenDim}]`,frame.x+20,frame.y+50,'seq-shape','start');
      text(content,'Reused across time',frame.x+20,frame.y+70,'seq-note','start');
    }
    for(const[name,frame]of Object.entries(p.embeddings)) {
      frames.append(el('rect',{...frame,rx:9,class:'seq-embedding-frame'}));
      text(content,name==='source'?'Source':'Target',frame.x+20,frame.y+24,'seq-label','start');
      text(content,'Embedding Layer',frame.x+20,frame.y+44,'seq-label','start');
    }
    frames.append(el('rect',{...p.head,rx:8,class:'seq-parameter'}));
    text(content,'Shared vocabulary head',p.head.x+20,p.head.y+22,'seq-label','start');
    text(content,`W [${f.hiddenDim},${f.vocabulary.length}] + b [${f.vocabulary.length}] → Softmax`,p.head.x+20,p.head.y+42,'seq-shape','start');
    function step(s,prefix) {
      const card=el('g',{class:'seq-step','data-step':s.id,transform:`translate(${s.x-72},${s.y})`});
      card.append(el('rect',{width:144,height:72,rx:8}));
      text(card,`LSTM · t = ${s.time}`,72,21,'seq-label');
      text(card,`h_${prefix}${s.time}, c_${prefix}${s.time}`,72,43,'seq-label');
      text(card,`[${f.batchSize},${f.hiddenDim}] each`,72,61,'seq-shape');content.append(card);
    }
    function token(id,value,x,y,frame,target) {
      const item=el('g',{class:'seq-tensor','data-input':id,'data-token':value,transform:`translate(${x-27},${y})`});
      root.ModelAtlasTensorGlyph.renderCells(item,[f.batchSize,f.inputDim],{width:54,height:12,maxCell:12,gap:2,displayShape:[f.batchSize,f.inputDim]});
      text(item,value,27,33,'seq-word');text(item,`[${f.batchSize},${f.inputDim}]`,27,52,'seq-shape');content.append(item);
      up(id,target.id,x,y-3,target.y+75);
    }
    for(const [prefix,steps,frame,key]of [['E',p.encoder,p.frames.encoder,'source'],['D',p.decoder,p.frames.decoder,'target']]) {
      steps.forEach((s,i)=>{
        step(s,prefix);
        const value=prefix==='E'?f.source[i]:p.decoderInputs[i];
        const y=p.embeddings[key].y+58;
        token(`${prefix}.input.${s.time}`,value,s.x,y,frame,s);
        if(i){const previous=steps[i-1];path(previous.id,s.id,[point(previous.x+75,previous.y+36),point(previous.x+110,previous.y+36),point(s.x-110,s.y+36),point(s.x-75,s.y+36)]);text(content,'h, c',previous.x+94,s.y+24,'seq-note');}
      });
    }
    const initial=p.encoder[0],last=p.encoder.at(-1),first=p.decoder[0];
    text(content,'h_0 = c_0 = 0',initial.x-118,initial.y+24,'seq-shape');
    path('encoder.zeros',initial.id,[point(initial.x-150,initial.y+36),point(initial.x-125,initial.y+36),point(initial.x-100,initial.y+36),point(initial.x-75,initial.y+36)]);
    const bridgeX=(last.x+first.x)/2,y=last.y+36;
    path(last.id,first.id,[point(last.x+75,y),point(last.x+150,y),point(first.x-150,y),point(first.x-75,y)],'context');
    text(content,'Final (h, c) → initial (h, c)',bridgeX,y-17,'seq-label');
    text(content,'Fixed-size context',bridgeX,y+26,'seq-note');
    for(const[sIndex,s]of p.decoder.entries()) {
      up(s.id,`prob.${s.time}`,s.x,s.y-3,70).setAttribute('data-from-state','h');
      text(content,`h_D${s.time}`,s.x+12,180,'seq-shape','start');
      const output=el('g',{class:'seq-output','data-output':s.time,transform:`translate(${s.x-70},22)`});
      output.append(el('rect',{width:140,height:46,rx:8}));
      text(output,`p_${s.time} [1,${f.vocabulary.length}]`,70,20,'seq-label');
      text(output,mode==='teacher'?`Label: ${f.targets[sIndex]}`:`Choose ŷ_${s.time}`,70,37,'seq-note');content.append(output);
      if(mode==='generation'&&sIndex<p.decoder.length-1) {
        const next=p.decoder[sIndex+1],x=(s.x+next.x)/2;
        path(`prob.${s.time}`,`D.input.${next.time}`,[point(s.x+73,45),point(x,45),point(x,65),point(x,90),
          point(x,444),point(x,455),point(x,470),point(x,510),point(next.x,510),point(next.x,535)],'feedback');
      }
    }
    text(content,mode==='teacher'?'Decoder input: previous gold token (shifted right)':'Decoder input: previous chosen token; stop if EOS is chosen',p.frames.decoder.x+p.frames.decoder.width/2,635,'seq-note');
    return p;
  }
  const api={plan,draw};if(typeof module==='object'&&module.exports)module.exports=api;else root.ModelAtlasSeq2Seq=api;
})(globalThis);
