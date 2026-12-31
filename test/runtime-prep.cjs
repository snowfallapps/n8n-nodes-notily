const fs=require('node:fs');
const path=require('node:path');
const root=process.argv[2];
const template=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/send-notification.json'),'utf8'));
const cases=[
  {id:'notilySmokeAccepted',title:'Hello from n8n',endpoints:'My Phone',topics:'',key:'event-fixture-1',credential:'good'},
  {id:'notilySmokePartial',title:'Partial receipt',endpoints:'My Phone\nMy CLI',topics:'Operations',key:'event-fixture-2',credential:'good'},
  {id:'notilySmokeAllFailed',title:'All failed',endpoints:'My CLI',topics:'',key:'event-fixture-3',credential:'good'},
  {id:'notilySmokeAuthFailed',title:'Invalid credential',endpoints:'My Phone',topics:'',key:'',credential:'bad'},
];
const creds=[
  {id:'notilyFixtureGood',name:'Notily fixture good',type:'notilyApi',data:{apiToken:'fixture-token'}},
  {id:'notilyFixtureBad',name:'Notily fixture bad',type:'notilyApi',data:{apiToken:'fixture-invalid-token'}},
];
fs.writeFileSync(path.join(root,'credentials.json'),JSON.stringify(creds));
const workflows=cases.map(c=>{
  const workflow=JSON.parse(JSON.stringify(template));
  workflow.id=c.id;
  workflow.name=c.id;
  const node=workflow.nodes.find(n=>n.type==='n8n-nodes-notily.notily');
  node.parameters={...node.parameters,title:c.title,endpoints:c.endpoints,topics:c.topics,additionalFields:c.key?{idempotencyKey:c.key}:{}};
  node.credentials={notilyApi:{id:c.credential==='good'?'notilyFixtureGood':'notilyFixtureBad',name:c.credential==='good'?'Notily fixture good':'Notily fixture bad'}};
  return workflow;
});
fs.writeFileSync(path.join(root,'workflows.json'),JSON.stringify(workflows));
