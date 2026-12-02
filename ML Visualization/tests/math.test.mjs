import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { root } from '../scripts/build.mjs';

const viewer=join(root,'site/viewer');
const suites=readdirSync(viewer).filter(name=>name.startsWith('test-')&&name.endsWith('.cjs')&&!name.endsWith('-browser.cjs')).sort();
for(const suite of suites)test('Concept math: '+suite,()=>{
  const result=spawnSync(process.execPath,[join(viewer,suite)],{cwd:viewer,encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
  assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
});
