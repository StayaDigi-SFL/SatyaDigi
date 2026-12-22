// Transactional mail is explicitly enabled only after a sender and public URL are configured.
function mailbox(value) {
  return typeof value==='string' && value.length<=254 &&
    /^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value) &&
    !/\.invalid$/i.test(value);
}
function configured() {
  const env=process.env;
  if (env.SD_MAIL_ENABLED!=='yes' || !env.POSTMARK_SERVER_TOKEN || !mailbox(env.SD_MAIL_FROM)) return false;
  return Boolean(require("./_origin").origin(env));
}
async function send(to,subject,text,href) {
  if(!configured() || !mailbox(to))return false;
  try {
    const url=new URL(href,require("./_origin").origin());
    if(url.origin!==new URL(require("./_origin").origin()).origin || url.username || url.password)return false;
    const response=await fetch('https://api.postmarkapp.com/email',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
      headers:{'Content-Type':'application/json','Accept':'application/json',
        'X-Postmark-Server-Token':process.env.POSTMARK_SERVER_TOKEN},
      body:JSON.stringify({From:process.env.SD_MAIL_FROM,To:to,Subject:subject,
        TextBody:text+'\n\n'+url.href+'\n\nSatyaDigi · info@satyadigi.com',
        TrackOpens:false,TrackLinks:'None'})
    });
    return response.ok && (await response.json()).ErrorCode===0;
  } catch { return false; }
}
function notify(event) {
  const updates={quote:'Your quotation is ready for review',deliver:'Your handover is ready to review',
    schedule:'Your renewal review has been scheduled',review:'Your renewal review is open'};
  if(!event || !Object.hasOwn(updates,event.action))return null;
  const subject=event.renewal?'Your renewal quotation is ready':updates[event.action];
  return send(event.email,subject+' · SatyaDigi',subject+'. Sign in and open Projects to view SD-'+event.id+'. No payment has been taken.','/client.html#work');
}
module.exports={configured,mailbox,send,notify};
