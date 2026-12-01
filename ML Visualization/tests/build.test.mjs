import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, cp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audit, build, dist, root } from '../scripts/build.mjs';

test('Public bundle is self-contained, has only lessons and supports the project prefix', async()=>{
  const checked = await audit();
  assert.equal(checked.catalog.length,12);
  await build();
  const cards=JSON.parse(await readFile(join(dist,'lessons.json'),'utf8'));
  assert.equal(cards.length,13);
  for(const card of cards){
    await readFile(join(dist,card.path.split('#')[0]));
    await readFile(join(dist,card.image));
    assert(new URL(card.path,'https://example.github.io/Education/ml-visualization/').pathname.startsWith('/Education/ml-visualization/'));
  }
  for(const path of checked.files.filter(p=>p.endsWith('.html'))){
    const html=await readFile(join(root,path),'utf8');
    assert(!/(?:src|href)="\/(?!\/)/.test(html),'No site-root absolute assets');
    if(path.includes('/demos/')&&!path.includes('transformer-encoder'))assert(html.includes('public-home.js'));
    for(const [,url] of html.matchAll(/(?:src|href)="([^"]+)"/g)){
      if(/^(?:https?:|#)/.test(url)||url==='../')continue;
      const resolved=new URL(url,new URL(path.slice(5),'https://example.github.io/Education/ml-visualization/'));
      assert(resolved.pathname.startsWith('/Education/ml-visualization/'),'Asset escapes the diagram subsite');
      const resource=decodeURIComponent(resolved.pathname.slice('/Education/ml-visualization/'.length));
      await readFile(join(dist,resource.endsWith('/')||!resource?resource+'index.html':resource));
    }
  }
});

test('Unknown files, changed snapshot bytes and private snapshots fail closed', async()=>{
  const dir=await mkdtemp(join(tmpdir(),'public-lessons-'));
  try{
    await cp(join(root,'site'),join(dir,'site'),{recursive:true});
    await cp(join(root,'export-manifest.json'),join(dir,'export-manifest.json'));
    await writeFile(join(dir,'site','unknown.json'),'{}');
    await assert.rejects(audit(dir),/Unreviewed/);
    await rm(join(dir,'site','unknown.json'));
    await writeFile(join(dir,'site','viewer','catalog.js'),'window.changed=true');
    await assert.rejects(audit(dir),/hash changed/);
    await cp(join(root,'site','viewer','catalog.js'),join(dir,'site','viewer','catalog.js'));
    await writeFile(join(dir,'site','gallery.js'),'window.data={"sourceSnapshot":{}}');
    await assert.rejects(audit(dir),/Sensitive content/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
