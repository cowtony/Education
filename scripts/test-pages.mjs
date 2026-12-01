import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import vm from 'node:vm';
import { output } from './build-pages.mjs';

test('The combined artifact keeps the video player at its existing URL',async()=>{
  const root=await readFile(join(output,'index.html'),'utf8');
  assert(root.includes('ML Infra')&&root.includes('href="./ml-visualization/"'));
  const child=await readFile(join(output,'ml-visualization/index.html'),'utf8');
  assert(child.includes('<title>ML Visualization</title>')&&child.includes('href="../"'));
  const rootFiles=await readdir(output);
  for(const name of rootFiles)assert(!['.git','README.md','scripts','ML Infra','ML Visualization'].includes(name));
  const manifest=JSON.parse(await readFile(join(output,'manifest.webmanifest'),'utf8'));
  assert.equal(manifest.scope,'./');
  const storage=await readFile(join(output,'lib/storage.mjs'),'utf8');
  assert(storage.includes('education.ml-infra.progress.v1'));
});

test('Video service worker leaves all diagram resources and other caches alone',async()=>{
  const scope='https://example.github.io/Education/';
  const handlers={},deleted=[];
  const code=await readFile(join(output,'sw.js'),'utf8');
  vm.runInNewContext(code,{
    URL,Set,Promise,
    self:{registration:{scope},clients:{claim:async()=>{}},addEventListener:(name,fn)=>{handlers[name]=fn;}},
    caches:{keys:async()=>['education-ml-infra:'+scope+':old','diagram-cache','education-ml-infra:https://example.github.io/elsewhere/:old'],
      delete:async key=>{deleted.push(key);},open:async()=>({match:async()=>undefined,addAll:async()=>{}})},
    fetch:async()=>({ok:true}),
  });
  const lessons=JSON.parse(await readFile(join(output,'ml-visualization/lessons.json'),'utf8'));
  const urls=[scope+'ml-visualization/',scope+'ml-visualization/index.html',scope+'ml-visualization/viewer/atlas.js',
    ...lessons.map(card=>scope+'ml-visualization/'+card.path.split('#')[0])];
  for(const url of urls){
    let intercepted=false;
    handlers.fetch({request:{method:'GET',url},respondWith:()=>{intercepted=true;}});
    assert.equal(intercepted,false,url);
  }
  let job;
  handlers.activate({waitUntil:p=>{job=p;}});await job;
  assert.deepEqual(deleted,['education-ml-infra:'+scope+':old']);
});
