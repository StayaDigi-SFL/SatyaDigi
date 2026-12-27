// Limits on password and admin-key guessing. Each attempt is counted before the
// secret is checked, so parallel guesses cannot slip through, and a correct one
// is handed back so normal use is never limited.
const {rateIdentity,checkRateLimit,releaseRateLimit}=require('./_rate');
const {bounded}=require('./_scan-network');
const WAIT_MS=8000; // A sleeping database can take several seconds to answer.

const visitor=event=>rateIdentity(event.headers)||'unknown';

// buckets: [[key, limit], ...]. Throws if the counter cannot be reached.
async function reserve(buckets,minutes=15){
  const sql=require('./_db').getDb('DATABASE_URL');
  let allowed=true;
  for(const [key,limit] of buckets)
    if(!await bounded(checkRateLimit(sql,key,limit,minutes),WAIT_MS))allowed=false;
  return {allowed,release:async()=>{
    // A failed hand-back only costs the signed-in user one attempt.
    for(const [key] of buckets)await bounded(releaseRateLimit(sql,key),WAIT_MS).catch(()=>{});
  }};
}

const refuse=(statusCode,error)=>({statusCode,headers:{'Content-Type':'application/json',
  'Cache-Control':'no-store','Retry-After':statusCode===429?'900':'60'},
  body:JSON.stringify({success:false,error})});
const tooMany=()=>refuse(429,'Too many attempts. Please wait 15 minutes and try again.');
const unavailable=()=>refuse(503,'Sign-in is temporarily unavailable. Please try again shortly.');

// Wraps a handler that accepts x-admin-key. Requests without the header pass straight through.
function guardAdmin(handler,area='commercial'){
  return async(event,context)=>{
    if(event.httpMethod==='OPTIONS' || !(event.headers?.['x-admin-key']||event.headers?.['X-Admin-Key']))
      return handler(event,context);
    let attempt;
    try{attempt=await reserve([['admin:'+visitor(event),10]]);}
    catch{return unavailable();}
    if(!attempt.allowed)return tooMany();
    if(require('./_portal-auth').verifyAdminKey(event,area))await attempt.release();
    return handler(event,context);
  };
}

module.exports={guardAdmin,reserve,visitor,tooMany,unavailable};
