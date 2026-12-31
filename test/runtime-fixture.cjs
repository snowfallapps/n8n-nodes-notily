// Synthetic HTTPS fixture for real n8n runtime tests. Never shipped in the npm package.
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const log = path.join(root, 'requests.jsonl');
const server = https.createServer({
  cert: fs.readFileSync(path.join(root, 'cert.pem')),
  key: fs.readFileSync(path.join(root, 'key.pem')),
}, (req, res) => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    let body;
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined; }
    catch { res.writeHead(400, {'Content-Type':'application/json'}).end(JSON.stringify({code:'invalid_message'})); return; }
    const auth = req.headers.authorization === 'Bearer fixture-token';
    fs.appendFileSync(log, JSON.stringify({method:req.method,url:req.url,auth,key:req.headers['idempotency-key'],body})+'\n');
    const reply=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
    if (!auth) return reply(401,{code:'invalid_token'});
    if (req.method==='GET' && req.url==='/api/v1/attachments/limits') return reply(200,{max_bytes:10485760});
    if (req.method!=='POST'||req.url!=='/api/v1/messages') return reply(404,{code:'not_found'});
    if (!Array.isArray(body.to)||!body.to.length||(!body.title&&!body.content)) return reply(400,{code:'invalid_message'});
    const partial=body.title==='Partial receipt';
    const failed=body.title==='All failed';
    const id=failed?'cccccccccccccccccccccccccccccccc':partial?'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb':'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    return reply(failed?503:202,{
      id,
      status:partial||failed?'delivery_errors':'accepted',
      to:body.to.map((name,index)=>failed||(partial&&index===1)?{name,kind:'cli',status:'failed',code:'offline',encryption:'server_readable'}:{name,kind:'mobile',status:'accepted',delivery_state:'awaiting_recipient',encryption:'server_readable'}),
    });
  });
});
server.listen(443,'127.0.0.1',()=>{
  fs.writeFileSync(path.join(root,'ready'),'yes');
  fs.writeFileSync(path.join(root,'fixture.pid'),String(process.pid));
});
