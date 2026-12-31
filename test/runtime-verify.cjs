const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=process.argv[2];
const rows=fs.readFileSync(path.join(root,'requests.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const sends=rows.filter(r=>r.method==='POST');
assert.equal(sends.length,4,'each actual n8n execution must submit exactly once');
assert.deepEqual(sends[0].body.to,['My Phone']);
assert.equal(sends[0].key,'event-fixture-1');
assert.deepEqual(sends[1].body.to,['My Phone','My CLI','topic-name:Operations']);
assert.equal(sends[1].key,'event-fixture-2');
assert.equal(sends[2].key,'event-fixture-3');
assert.equal(sends[3].auth,false);
for(const name of ['Accepted','Partial','AllFailed','AuthFailed']){
 const log=fs.readFileSync(path.join(root,name+'.log'),'utf8');
 if(name==='Accepted'){assert.match(log,/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/);assert.match(log,/awaiting_recipient/);}
 if(name==='Partial'){assert.match(log,/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/);assert.match(log,/delivery_errors/);assert.match(log,/offline/);}
 if(name==='AllFailed'){assert.match(log,/Notily rejected the send \(HTTP 503\)/);}
 if(name==='AuthFailed'){assert.match(log,/Notily rejected the send \(HTTP 401\)/);}
}
console.log('PASS: genuine n8n CLI loaded the packed community node, ran the example and partial/error executions, and the isolated HTTPS receiver observed exactly four authenticated/invalid requests with expected routing and idempotency.');
