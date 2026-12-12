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

test('Reference fixture checks tolerate 1-ULP float drift and reject real mismatches', () => {
  const probe = [
    'import importlib.util, json',
    'from pathlib import Path',
    `base = Path(${JSON.stringify(join(viewer, 'demos'))})`,
    "for name in ['attention', 'self-attention', 'multihead-attention', 'transformer-encoder', 'transformer', 'backprop']:",
    "    spec = importlib.util.spec_from_file_location('ref_' + name.replace('-', '_'), base / name / 'reference.py')",
    '    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
    "    actual = (base / name / 'example-data.js').read_text()",
    "    expected = ('// Generated and finite-difference checked by reference.py. Teaching data only.\\nwindow.BACKPROP_EXAMPLE = ' + json.dumps(mod.make(), indent=2) + ';\\n' if name == 'backprop' else mod.build())",
    '    assert mod.matches(actual, expected), name',
    "    marker = 'window.BACKPROP_EXAMPLE = ' if name == 'backprop' else 'window.ATTENTION_EXAMPLE = '",
    '    head, body = expected.split(marker, 1)',
    '    data = json.loads(body[:-2])',
    '    def bump(obj, delta):',
    '        if isinstance(obj, float): return obj + delta, True',
    '        if isinstance(obj, list):',
    '            out, done = [], False',
    '            for item in obj:',
    '                if not done: item, done = bump(item, delta)',
    '                out.append(item)',
    '            return out, done',
    '        if isinstance(obj, dict):',
    '            out, done = {}, False',
    '            for k, v in obj.items():',
    "                if not done and k != 'finiteDifferenceMaxError': v, done = bump(v, delta)",
    '                out[k] = v',
    '            return out, done',
    '        return obj, False',
    '    tiny, ok = bump(data, 1e-15); assert ok',
    "    assert mod.matches(head + marker + json.dumps(tiny, indent=2) + ';\\n', expected), name + ' tiny'",
    '    big, ok = bump(data, 1e-6); assert ok',
    "    assert not mod.matches(head + marker + json.dumps(big, indent=2) + ';\\n', expected), name + ' big'",
    "    assert not mod.matches('// altered\\n' + marker + body, expected), name + ' header'",
    "    if 'sourceSha256' in data:",
    "        bad_hash = {**data, 'sourceSha256': '0' * 64}",
    "        assert not mod.matches(head + marker + json.dumps(bad_hash, indent=2) + ';\\n', expected), name + ' hash'",
    "    if 'finiteDifferenceMaxError' in data:",
    "        bad_err = {**data, 'finiteDifferenceMaxError': 1e-7}",
    "        assert not mod.matches(head + marker + json.dumps(bad_err, indent=2) + ';\\n', expected), name + ' fd'",
  ].join('\n');
  const result = spawnSync(process.env.PYTHON || 'python3', ['-B', '-c', probe], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(result.status, 0, result.stdout + '\n' + result.stderr);
});
