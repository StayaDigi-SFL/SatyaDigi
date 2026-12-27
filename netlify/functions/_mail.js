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
const escape=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function page(text,href) {
  return '<div style="background:#f7f0e4;padding:24px;font:16px/1.6 Arial,sans-serif;color:#1d2530">'+
    '<div style="max-width:520px;margin:auto;background:#fff;border-radius:12px;padding:28px">'+
    '<p style="font:600 22px Georgia,serif;margin:0 0 18px">SatyaDigi</p>'+
    text.split('\n\n').map(line=>'<p style="margin:0 0 14px">'+escape(line)+'</p>').join('')+
    '<p style="margin:22px 0"><a href="'+escape(href)+'" style="background:#0c1119;color:#dfbf89;padding:12px 22px;border-radius:30px;text-decoration:none">Open SatyaDigi</a></p>'+
    '<p style="font-size:12px;color:#6b7280;margin:0;word-break:break-all">'+escape(href)+'<br>SatyaDigi · info@satyadigi.com</p></div></div>';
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
        HtmlBody:page(text,url.href),
        TrackOpens:false,TrackLinks:'None'})
    });
    return response.ok && (await response.json()).ErrorCode===0;
  } catch { return false; }
}
function notify(event) {
  const emails=require('./_emails'); // Loaded late: _emails itself sends through this file.
  if(!event || !emails.projectActions.includes(event.action))return null;
  return emails.deliver(event.email,'projectUpdate',event);
}
module.exports={configured,mailbox,send,notify};
