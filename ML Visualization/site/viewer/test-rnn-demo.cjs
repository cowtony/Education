const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
for (const script of ['build_diagram.py', 'test-source-contract.py', 'test-lstm-source.py', 'test-network-source.py']) {
  const file = path.join(__dirname, 'demos/rnn', script);
  const result = spawnSync(process.env.PYTHON || 'python3',
    [file, ...(script === 'build_diagram.py' ? ['--check'] : [])],
    {cwd: __dirname, stdio: 'inherit'});
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'RNN source/diagram verification failed');
}
