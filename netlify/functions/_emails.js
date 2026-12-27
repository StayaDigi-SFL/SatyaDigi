// Every email SatyaDigi sends. Each gives a subject, plain wording and one link on our own site.
// Never add findings, case details or anything the recipient typed: email is not private,
// and a contact form could otherwise be used to send someone else's words to any address.
const mail=require('./_mail');
const join=(...lines)=>lines.join('\n\n');

const updates={quote:'Your quotation is ready for review',deliver:'Your handover is ready to review',
  schedule:'Your renewal review has been scheduled',review:'Your renewal review is open'};

const templates={
  welcome:()=>({subject:'Welcome to SatyaDigi',path:'/client.html',text:join(
    'Hello,',
    'Your SatyaDigi workspace is ready. You can see your scan reports, follow any project with us and change your settings in one place.',
    'We keep your email address, the profile details you add and the reports you open. The privacy page explains how to ask for a copy or deletion: https://satyadigi.com/privacy',
    'If you did not sign in, reply to info@satyadigi.com and we will look into it.',
    'Open your workspace:')}),
  signInLink:({link})=>({subject:'Your SatyaDigi sign-in link',path:link,text:join(
    'Use this link to sign in. It works once and expires in 30 minutes.',
    'If you did not ask for it, ignore this email. Nobody can sign in without the link.')}),
  portalInvite:({link})=>({subject:'Your SatyaDigi portal invitation',path:link,text:join(
    'You have been invited to the SatyaDigi client portal.',
    'Set your password with this private link within 72 hours. Please do not forward it.',
    'If you were not expecting an invitation, ignore this email.')}),
  reportReady:({scanId})=>({subject:'Your website report is ready',path:'/grow/scan?scanId='+encodeURIComponent(scanId),text:join(
    'Your full website and email security report is saved to your account.',
    'Sign in with this email address to read it:')}),
  enquiryReceived:({ref})=>({subject:'We received your message',path:'/contact',text:join(
    'Thank you for getting in touch. Your reference is '+ref+'.',
    'We will read your message and reply to this address. Please do not send passwords or evidence files by email.',
    'If you did not contact us, you can ignore this.',
    'To send us something else:')}),
  enquiryAlert:({ref,area})=>({subject:'New enquiry '+ref,path:'/sd-ops-8f4k2m/'+(area==='Forensics'?'dsa.html':''),text:join(
    'A new enquiry has arrived. Reference: '+ref+'. Area: '+area+'.',
    'The details are in the admin panel, not in this email:')}),
  projectUpdate:({action,renewal,id})=>{
    const subject=renewal?'Your renewal quotation is ready':updates[action];
    return {subject:subject+' · SatyaDigi',path:'/client.html#work',text:join(
      subject+'.','Sign in and open Projects to view SD-'+id+'. No payment has been taken.')};
  },
  monitorReady:({domain})=>({subject:'Monthly check ready for '+domain,path:'/client.html#scans',text:join(
    'This month\u2019s check of '+domain+' is ready.',
    'Sign in to see what changed. You can turn these emails off under Profile.')}),

  // Written and reviewed here, sent once the feature behind each one exists (brief 30).
  monthlyDigest:()=>({subject:'Your monthly SatyaDigi summary',path:'/client.html#dashboard',text:join(
    'Your scans and projects for the month are summarised in your workspace.',
    'You chose to receive this. Turn it off any time under Profile.')}),
  securityAlert:({domain})=>({subject:'A setting changed on '+domain,path:'/client.html#scans',text:join(
    'A public website or email setting for '+domain+' has changed since the last check.',
    'This does not by itself mean something is wrong. Sign in to review it.')}),
  exportReady:()=>({subject:'Your data export is ready',path:'/client.html#profile',text:join(
    'The copy of your data that you asked for is ready. Sign in to download it.',
    'If you did not ask for this, reply to info@satyadigi.com straight away.')}),
  deletionRequested:({date})=>({subject:'Your account is due to be deleted',path:'/client.html#profile',text:join(
    'We received a request to delete your account. It will happen on '+date+'.',
    'To keep your account, sign in before then and cancel the request.')}),
  deletionCompleted:()=>({subject:'Your account has been deleted',path:'/privacy',text:join(
    'Your account, saved reports and sign-in links have been deleted.',
    'We keep only records that law requires, such as invoices. The privacy page explains more:')}),
  deletionAlert:({ref})=>({subject:'Account deletion requested · '+ref,path:'/sd-ops-8f4k2m/',text:
    'A user has asked for account deletion. Reference: '+ref+'.'})
};

function compose(name,data={}){
  if(!Object.hasOwn(templates,name))throw Error('Unknown email');
  return templates[name](data);
}
// Returns false, never throws: an email must not undo the action that caused it.
async function deliver(to,name,data){
  try{
    const {subject,text,path}=compose(name,data);
    return await mail.send(to,subject,text,path);
  }catch{return false;}
}
const alertAddress=()=>process.env.SD_ALERT_TO||'info@satyadigi.com';

module.exports={compose,deliver,alertAddress,names:Object.keys(templates),projectActions:Object.keys(updates)};
