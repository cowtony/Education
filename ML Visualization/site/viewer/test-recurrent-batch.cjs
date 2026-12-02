const assert=require('node:assert/strict');
const {readModel}=require('./validate.cjs'),{recurrentBatch}=require('./model-components'),{validateModel}=require('./schema');
const path=require('node:path'),source=readModel(path.join(__dirname,'demos/rnn/model-architecture'));
const before=JSON.stringify(source);
for(const batch of [1,2]) {
  const model=recurrentBatch(source,batch);validateModel(model);
  assert.equal(model.groups[0].recurrentCell.batchSize,batch);
  assert.equal(model.groups[0].recurrentCell.tokenSequences.length,batch);
  assert.equal(model.groups[0].shape,`X [${batch},5,4] → h_5 [${batch},8]`);
  assert.equal(model.groups[1].children[1].shape,`[${batch},2]`);
  assert.deepEqual(model.parameters,source.parameters,'Changing batch does not resize trainable parameters');
  assert.deepEqual(model.groups[0].tensors.find(t=>t.role==='bias').shape,[1,8]);
}
assert.equal(JSON.stringify(source),before);
for(const batch of [0,3,'1',true])assert.throws(()=>recurrentBatch(source,batch));
console.log('PASS RNN batch 1/2: sentence selection, real activation shapes, unchanged parameters and immutable source');
