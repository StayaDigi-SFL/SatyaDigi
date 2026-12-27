// Read-only. No requests or secret values. --config includes release environment requirements.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const {parse}=require('parse5');
const config=process.argv.includes('--config');
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(f=>f&&fs.existsSync(f));
let errors=0, pages=0;
function check(ok,label){
  console.log(ok?'PASS':'HOLD',label);
  if(!ok)errors++;
}
const read=f=>fs.readFileSync(f,'utf8');
for(const f of files.filter(f=>/\.html$/i.test(f)&&!/^(mockups|Clients|Website|Posts|Documentation )\//.test(f))){
  pages++;
  function visit(n){
    if(n.nodeName==='script'&&!n.attrs.some(a=>a.name==='src'||a.name==='type'&&!['application/javascript','text/javascript',''].includes(a.value))){
      try {new vm.Script(n.childNodes.map(c=>c.value).join(''),{filename:f});}
      catch(e){check(false,f+' '+e.message);}
    }
    for(const c of n.childNodes||[])visit(c);
  }
  visit(parse(read(f)));
}
console.log('HTML pages checked for inline classic script syntax:',pages);
check(!files.some(f=>/\.~lock\.|prospect.*\.csv$/i.test(f)),'No prospect exports or office locks in release files');
check(!execFileSync('git',['log','HEAD','-1','--format=%H','--','*prospect*.csv*'],{encoding:'utf8'}).trim(),'No prospect CSV in current branch history');
const toml=read('netlify.toml');
for(const dir of ['docs','database','mockups','scripts']){
  check(read('.netlifyignore').split(/\r?\n/).includes(dir+'/')&&toml.includes('from = "/'+dir+'/*"'),'Static exclusion and redirect for '+dir);
}
check(/\[functions\."monthly-monitor"\]\s+schedule = "0 4 \* \* \*"/.test(toml),'Daily monitoring schedule declared');
if(config){
  const env=process.env;
  for(const name of ['DATABASE_URL','DSA_DATABASE_URL','CLIENT_PORTAL_JWT_SECRET','ADMIN_PASSWORD','COMMERCIAL_ADMIN_PASSWORD'])
    check(Boolean(env[name]),name+' present');
  check(require('../netlify/functions/_db').separated(env),'Distinct commercial and restricted databases and roles');
  check(env.ADMIN_PASSWORD && env.COMMERCIAL_ADMIN_PASSWORD && env.ADMIN_PASSWORD!==env.COMMERCIAL_ADMIN_PASSWORD,'Separate administration keys');
  check(require('../netlify/functions/_mail').configured(),'Transactional mail configuration');
  check(!!env.GOOGLE_CLIENT_ID,'Google sign-in configuration');
  if(env.VERCEL || env.VERCEL_URL)check(Boolean(env.CRON_SECRET?.trim()),'Vercel cron authentication');
  check(env.SD_MONTHLY_ENABLED==='yes','Monthly monitoring enabled');
  console.log('Presence checks only. Validate actual services separately.');
}else console.log('Local files only. --config also checks environment settings.');
if(errors)process.exitCode=1;
