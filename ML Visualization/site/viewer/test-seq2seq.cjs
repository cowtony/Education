const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const{spawnSync}=require('node:child_process'),{plan}=require('./seq2seq-glyph');
const directory=path.join(__dirname,'demos/seq2seq'),sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(directory,'example-data.js'),'utf8'),sandbox);
const f=JSON.parse(JSON.stringify(sandbox.window.SEQ2SEQ_EXAMPLE));
const teacher=plan(f,'teacher'),generation=plan(f,'generation');
assert.deepEqual(teacher.decoderInputs,['<BOS>','le','chat','dort']);
assert.deepEqual(generation.decoderInputs,['<BOS>','ŷ_1','ŷ_2','ŷ_3']);
assert.equal(teacher.encoder.length,3);assert.equal(teacher.decoder.length,4);
assert(teacher.frames.encoder.x+teacher.frames.encoder.width<teacher.frames.decoder.x,'Encoder is left of decoder');
assert.equal(teacher.frames.encoder.y,teacher.frames.decoder.y);
assert(teacher.embeddings.target.y>teacher.frames.decoder.y+teacher.frames.decoder.height);
assert(teacher.embeddings.source.y>teacher.frames.encoder.y+teacher.frames.encoder.height);
assert.throws(()=>plan(f,'unknown'));
for(const script of ['source.py','test-source.py']) {
 const r=spawnSync('python3',['-B',path.join(directory,script),...(script==='source.py'?['--check']:[])],{stdio:'inherit'});assert.equal(r.status,0);
}
console.log('PASS Seq2Seq fixed context, shifted labels, generation feedback, source dimensions and independent parameters');
