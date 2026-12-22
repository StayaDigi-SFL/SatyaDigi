const fs=require('fs'),path=require('path'),{chromium}=require('playwright-core'),QR=require('qrcode')
const root=path.resolve(__dirname,'../../..'),dir=path.resolve(__dirname,'..')
process.chdir(dir)
const read=f=>fs.readFileSync(path.join(root,f),'utf8')
const offers=JSON.parse(read('assets/report-prices.js').split('=')[1].trim().slice(0,-1))
const base='https://satyadigi.com',scan='/grow/scan',contact='/contact',caseURL=contact+'?service=forensics'
const qr={},catalog=[]
const paths=['M3 20V4M3 20H22M6 15L12 9L16 12L22 5M17 5H22V10','M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6ZM8 12L11 15L16 9','M17 17L22 22M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10','M4 4H20V20H4ZM4 9H20M8 14L11 17L16 12']
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="${paths[n%4]}"/></svg>`
const item=(title,copy,n=3)=>`<div class="item">${icon(n)}<div><h3>${title}</h3><p>${copy}</p></div></div>`
const rows=(...list)=>list.map(([t,p,n],i)=>item(t,p,n??i)).join('')
const intro=(label,title,copy='')=>`<small>${label}</small><h1>${title}</h1>${copy?`<p class="lead">${copy}</p>`:''}`
const hero=(art,...args)=>`<div class="hero"><div>${intro(...args)}</div><img alt="" src="media/${art}.png"></div>`
const action=(title,copy,url=contact)=>`<div class="action"><div><h3>${title}</h3><p>${copy}</p><a href="${base+url}">satyadigi.com${url.split('?')[0]} ↗</a></div><a href="${base+url}"><img alt="Open ${title}" src="media/${qr[url]}.png"></a></div>`
const shot=(key,link)=>`<a href="${base+link}"><img class="shot" alt="SatyaDigi ${key} website preview" src="media/${key}.jpg"></a>`
const metrics=(...list)=>'<div class="metrics">'+list.map(([value,name])=>`<div><b>${value}</b>${name}</div>`).join('')+'</div>'
const desc=['Mobile website, enquiry forms, business listings and search setup.','Make service pages easier for search engines and AI tools to interpret.','Campaign setup, conversion tracking and ongoing optimisation.','Resolve one agreed fault and repeat the test that exposed it.','Maintenance, backup checks, link reviews and form tests.','Site care, search visibility, ad management and account reviews.','Access, sessions and two-factor authentication for up to three accounts.','Review SPF, DKIM and DMARC with your email provider.','Check staff accounts, administrator rights and shared access.','Monthly reviews, staff guidance and a written report. Three-month minimum.']
let currency='USD',region=''
function price(i){const o=Object.values(offers)[i];return `<div class="price"><div><h3>${o.title}</h3><p>${desc[i]}</p></div><b>${[6,8,9].includes(i)?'':'From '}${o[currency]}<span>${o.unit}</span></b></div>`}
const rates=(...ns)=>ns.map(price).join('')
const terms='<p class="note">Taxes and advertising spend are extra. Your quote sets the scope, third-party costs, support hours and response times.</p>'
const ask=()=>action('Request a written quote','Tell us your goal, the website involved and your preferred timeline.')
const start=()=>action('Check your domain','Get a snapshot of your public website and email records.',scan)
const grow=()=>intro('01   /   Grow   ·   '+region,'Build a site that <em>earns enquiries.</em>')+rates(0,1,2,3,4,5)+terms
const secure=()=>intro('02   /   Secure   ·   '+region,'Protect accounts <em>and email.</em>','Start with a focused review or agree on recurring checks for your team.')+rates(6,7,8,9)+terms+ask()
const columns=(...args)=>'<div class="cols">'+rows(...args)+'</div>'
async function make(id,title,pages,style='',print=false){
 const deck=style==='deck',file=id+'-'+title.replaceAll(' ','-')
 const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SatyaDigi · ${title}</title><link rel="stylesheet" href="source/style.css"><style>@page{size:${deck?'1280px 720px':'A4'};margin:0}</style><body data-id="${id}" class="${style}">`+pages.map((page,i)=>`<article><header><a href="${base}"><b>Satya<i>Digi</i></b></a><span>${title} &nbsp; / &nbsp; 1.1</span></header><main>${page}</main><footer><a href="${base+contact}">Contact SatyaDigi ↗</a><a href="mailto:info@satyadigi.com">info@satyadigi.com</a><span>SatyaDigi Forensics Limited</span>${i+1} / ${pages.length}</footer></article>`).join('')+'</body></html>'
 fs.writeFileSync(file+'.html',html)
 await page.goto(require('url').pathToFileURL(path.resolve(file+'.html')).href)
 await page.emulateMedia({media:'print'})
 const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll('article')).map(a=>Math.max(a.scrollHeight-a.clientHeight,a.scrollWidth-a.clientWidth)))
 if(overflow.some(Boolean)) throw Error('Page overflow '+file+' '+overflow)
 await page.setViewportSize({width:375,height:812});await page.emulateMedia({media:'screen'});if(await page.evaluate(()=>document.documentElement.scrollWidth>375))throw Error('Mobile overflow '+file);await page.emulateMedia({media:'print'});await page.setViewportSize({width:1360,height:800})
 for(const light of print?[false,true]:[false]){
  if(light)await page.locator('body').evaluate(b=>b.classList.add('light'))
  await page.pdf({path:file+(light?'-Print':'')+'.pdf',printBackground:true,preferCSSPageSize:true,tagged:true})
 }
 catalog.push({file,title,print,count:pages.length})
}
let page
async function build(){
 const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN})
 try{
 page=await browser.newPage({viewport:{width:1360,height:800},deviceScaleFactor:1.25,reducedMotion:'reduce'})
 fs.mkdirSync('media',{recursive:true})
 for(const [i,u] of [contact,scan,caseURL,'/plans','/client.html','/methodology'].entries()){
 qr[u]='qr'+i;await QR.toFile('media/qr'+i+'.png',base+u,{width:480,margin:4,errorCorrectionLevel:'M'})
 }
 await page.route('**/*',r=>{
 const u=new URL(r.request().url())
 if(u.protocol==='file:')return r.continue()
 if(u.origin!==base||u.pathname.includes('.netlify'))return r.abort()
 let name=u.pathname==='/'?'index.html':u.pathname.slice(1)
 if(!path.extname(name))name+='.html'
 const f=path.join(root,name)
 return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.abort()
 })
 for(const [key,url] of [['home','/'],['scanner',scan],['plans','/plans']]){
 await page.goto(base+url);await page.waitForTimeout(450)
 const consent=page.getByText('Essential Only',{exact:true});if(await consent.isVisible())await consent.click();await page.waitForTimeout(350)
 await page.screenshot({path:'media/'+key+'.jpg',quality:92})
 }
 await page.setContent('<canvas style="width:810px;height:810px"></canvas>')
 await page.addScriptTag({content:read('assets/gold-art.js').replace('export function','function')})
 for(const [i,name] of ['globe','shield','print'].entries()){
 const data=await page.evaluate(n=>{const c=document.querySelector('canvas');createArtwork(c.getContext('2d'))(n,.3);const ctx=c.getContext('2d'),data=ctx.getImageData(0,0,c.width,c.height);for(let i=3;i<data.data.length;i+=4)data.data[i]=Math.min(255,data.data[i]*1.65);ctx.putImageData(data,0,0);return c.toDataURL()},i)
 fs.writeFileSync('media/'+name+'.png',Buffer.from(data.split(',')[1],'base64'))
 }
 await documents()
 fs.writeFileSync('index.html',`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>SatyaDigi · Sales library</title><style>body{background:#0b1422;color:#faf6ed;font:17px/1.6 Arial;margin:6% auto;padding:0 5%;max-width:940px}h1{font:48px Georgia}div{border-top:1px solid #445162;padding:16px 0;display:flex;gap:20px;flex-wrap:wrap}b{margin-right:auto}a{color:#eac58a}</style><h1>SatyaDigi / Sales library</h1><p>Local review · Edition 1.1. Choose one pricing region. Keep the playbook internal and complete the scope template before sending it.</p>`+catalog.map(o=>`<div><b>${o.title} · ${o.count}p</b><a href="${o.file}.html">Responsive</a><a href="${o.file}.pdf">PDF</a>${o.print?`<a href="${o.file}-Print.pdf">Light print</a>`:''}</div>`).join(''))
 }finally{await browser.close()}
}
build().catch(e=>{console.error(e);process.exitCode=1})
async function documents(){
for(currency of ['USD','INR']){
 region=currency==='USD'?'Global · USD':'India · INR'
 const name=t=>t+(currency==='USD'?' Int':' IND')
 await make('00',name('Brochure'),[
 hero('globe','Worldwide consultancy','Grow online.<br><em>Stay secure.</em>','One team for your website, search visibility and account protection.')+
 rows(['Grow','Launch a website, improve how customers find it or get help with a technical problem.'],['Secure','Review who can access your accounts and how your email domain is protected.'],['Investigate · separate practice','For Indian forensic matters, request a confidential quote. Case intake and evidence stay separate from commercial work.'])+start(),
 grow(),secure(),
 intro('03   /   Domain assessment','A <em>public scan</em> explained','Method 3.1 covers 31 checks across four categories. Public checks cannot see private accounts or measure rankings.')+
 shot('scanner',scan)+rows(['Read the findings','See which checks passed, what needs review and which results could not be verified.'],['Choose your next step','Ask us to confirm the issue, agree a scope and repeat the relevant checks after the change.'])+start(),
 hero('shield','Meet the founder','Prince Sharma','Founder and lead digital forensics examiner at SatyaDigi Forensics Limited.')+
 rows(['Your first conversation','Tell us what is getting in the way, who owns the accounts and what success would look like.'],['Your written scope','Agree on deliverables, fees, access, responsibilities and how we will check the work.'],['Your handover','Review the results, outstanding risks and access list. Choose ongoing support only if you need it.'])+ask()
 ],'tight',true)
 await make('01',name('Service overview'),[
 hero('globe',region,'Where should<br>you <em>start?</em>','Pick the outcome that matters most to your business.')+
 rates(0,1,3,6)+terms+action('Compare all ten plans','See monthly care, campaign management and business security options.','/plans')
 ],'tight',true)
 await make('09',name('Compare plans'),[grow(),secure()],'tight',true)
 await make('10',name('Technical support'),[
 intro(region,'One fix or <em>ongoing care?</em>','Fix a broken form once or schedule recurring checks.')+
 rates(3,4,5)+rows(['What to send','Share the affected URL, what you expected, what happened and when it began. Remove private data from screenshots.'],['What we agree first','Agree on access, hours, response times and a rollback plan. Emergency cover requires a separate agreement.'],['What you receive','A record of the change, the test result and any follow-up. Additional work needs approval.'])+terms+ask()
 ],'tight',true)
}

await make('02','Discovery deck',[
 hero('globe','SatyaDigi Forensics Limited','Grow online.<br><em>Stay secure.</em>','Website growth and digital protection for businesses worldwide.'),
 intro('Discovery','Where do enquiries <em>get lost?</em>')+columns(['Discovery','Can customers find the right service when they search?'],['Trust','Does your website make it clear who you are and how to reach you?'],['Delivery','Does the enquiry reach someone who can act on it?']),
 hero('globe','01   /   Grow','From search<br>to <em>enquiry.</em>','Build a clear website, improve search visibility and test the path from a landing page to a real conversation.'),
 hero('shield','02   /   Secure','Who holds<br>the <em>keys?</em>','Review the people with access to your accounts, recovery options and the services that send mail for your business.'),
 `<div class="split"><div>${intro('Live walkthrough','Start with a <em>domain.</em>','A public scan identifies signals worth investigating. Missing evidence can leave a score incomplete.')}</div>${shot('scanner',scan)}</div>`,
 intro('Example engagement','A shop misses <em>order emails.</em>')+columns(['Reproduce','With permission, submit a test order and trace the confirmation.'],['Correct','Agree on a change with the owner and keep a way to roll it back.'],['Verify','Repeat the test, confirm receipt and record any remaining uncertainty.']),
 intro('Working together','Choose a <em>scope.</em>')+columns(['One task','Resolve a specific technical fault and repeat the original test.'],['Project','Launch a website or review business account access against agreed deliverables.'],['Monthly care','Choose ongoing website maintenance or recurring security reviews.']),
 intro('Delivery','What you <em>take away.</em>')+columns(['Written scope','Fees, responsibilities and acceptance criteria agreed before work starts.'],['Change record','What changed, which checks we ran and what remains open.'],['Handover','Account control stays with your organisation. We review temporary access together.']),
 hero('print','Separate practice   /   India','A confidential <em>case?</em>','Digital forensics and electronic evidence enquiries follow a separate intake process. Please keep case material out of sales calls.'),
 intro('Next step','What should we <em>check first?</em>','Share your website and the outcome you need. We will suggest a suitable scope and quote in USD globally or INR in India.')+start()
],'deck')
const form=(heading,fields)=>intro('Working template   /   Complete before sending',heading)+fields.map(([title,text])=>item(title,`<span contenteditable="true">[${text}]</span>`)).join('')
await make('03','Proposal and scope',[
 form('Proposal for <em>your review</em>',[
 ['Parties and reference','Client legal name, SatyaDigi contracting entity, contacts, proposal ID, date and expiry'],
 ['Outcome and scope','Business goal, named sites or accounts, authorised activities and limits'],
 ['Deliverables and acceptance','Each deliverable, responsible person, evidence, acceptance test and review deadline'],
 ['Schedule and dependencies','Start, milestones, completion date, client inputs and effect of delays'],
 ['Fees and billing','Choose USD or INR. Enter one-time fees, recurring fees, billing cycle, taxes, third-party costs and total due'],
 ['Payment and renewal','Invoice dates, due dates, minimum term, renewal, cancellation and any handover charges']
 ])+'<p class="note">This commercial template excludes investigations and evidence handling. Use the separate confidential intake for those services.</p>',
 form('Delivery <em>and approval</em>',[
 ['Access and confidentiality','Authorised contacts, secure sharing method, permitted data, retention, deletion and access removal'],
 ['Exclusions and changes','List exclusions. Record the fee and timeline impact of any change and obtain written approval before starting it'],
 ['Ownership and handover','Specify client assets, third-party licences, deliverable rights, transfer dates and documentation'],
 ['Support after delivery','Support period, hours, contact route, response targets and what counts as additional work'],
 ['Commercial terms','Identify applicable agreement and version, termination, dispute process and exceptions agreed by both parties'],
 ['Approval','Client and SatyaDigi authorised names, titles, signatures or written acceptance references and dates']
 ])+'<p class="note">Approval covers only the agreed scope. Search rankings, AI citations and inbox placement cannot be promised.</p>'
],'tight',true)
const cases=[
 ['Storefront','A mobile shopper can’t find a product.','Compare the search terms a customer uses with the product title, category and on-page description.','Improve category navigation and product details. Check that the purchase button stays visible on a narrow screen.','Ask a tester to find the product from the homepage, select an option and reach checkout. Record the path and any obstacle.'],
 ['Service business','An enquiry appears to vanish.','Send an authorised test message. Compare the form confirmation with what arrives at the shared inbox.','Review the destination mailbox and sender settings. Agree on one change at a time with the owner.','Repeat the test on mobile and desktop. Ask the recipient to confirm delivery and record the test time.']]
await make('04','Case examples',cases.map(([industry,title,a,b,c],i)=>
 hero(i?'shield':'globe',industry+'   /   Illustrative case',title)+rows(['What to check',a],['Possible work',b],['How to verify',c])+'<p class="note">Illustrative scenario. No client endorsement or measured improvement is implied.</p>'+ask()))
await make('05','Sample assessment',[
 intro('Illustration   /   Method 3.1   /   example.org','Domain assessment <em>78 / 100</em>','These illustrative scores follow the worked example in our methodology. They are not live findings for example.org.')+
 metrics(['80','Website SEO · 30%'],['60','AI readiness · 15%'],['70','Web security · 25%'],['90','Email security · 30%'])+
 rows(['How to read the result','The weighted total is 77.5, rounded to 78. If an essential check is unavailable, the affected category and overall score show Incomplete.'],
 ['SEO · Review','Example observation: the homepage points to another page as its canonical URL. Confirm the intended destination before changing it.'],
 ['AI readiness · Review','Example observation: the initial HTML lacks a clearly identified business entity. Check the page content and business details together.'],
 ['Scope limits','The scan samples public signals. It cannot certify security, predict inbox delivery or count AI citations. The examples illustrate how to read findings.'])+
 action('Read the scoring method','See the weights, exclusions and requirements for complete results.','/methodology')
],'tight',true)
await make('06','Client welcome',[
 intro('Commercial engagements','Your first <em>30 days.</em>','Use this example schedule for a monthly engagement. Your approved proposal sets the actual milestones.')+
 rows(['Kickoff · Confirm ownership','Name your approver, day-to-day contact and escalation contact. Confirm the signed scope, priorities and reporting channel.'],
 ['Week 1 · Grant limited access','Invite the assigned specialist using named accounts and the least access required. Keep recovery control. Never email passwords or verification codes.'],
 ['Week 2 · Review the baseline','Confirm the issue, available evidence and a test plan. Agree on a change window and rollback process before work begins.'],
 ['Weeks 3–4 · Check delivery','Review completed work, tests, open risks and decisions. Remove temporary permissions when no longer needed.'])+
 action('Open the client portal','Use the email address agreed at kickoff. Ask your project contact if access is missing.','/client.html')
],'',true)
await make('07','Email playbook',[
 intro('Internal only   /   Commercial enquiries','Write to the <em>right person.</em>','Use an independently sourced enquiry or authorised referral. Record the contact source, permission, purpose and any opt-out. Check applicable outreach rules before sending.')+
 rows(['01   /   Reply to an enquiry','Subject — Your website priorities. “Thanks for asking about [service]. What would you like a visitor to do on [site]? I’ve attached our [regional] overview. Would a short scope be useful?”'],
 ['02   /   Following a requested review','Subject — Your requested assessment. “We observed [specific evidence] on [date]. We could not confirm [unknown]. Would you like us to scope [next test]?” Share the authorised report privately.'],
 ['03   /   After a discovery call','Subject — Scope for [project]. “I’ve included the agreed deliverables, fees and exclusions. Please review [decision] by [date] and confirm any corrections before approval.” Attach the completed proposal.'],
 ['04   /   After approval','Subject — Getting started. “Please confirm your project contact and preferred kickoff time. We’ll arrange limited access through an approved channel.” Send the welcome packet.'])+
 '<p class="note">Use a named sender and monitored reply address. Never attach another customer’s findings or send an illustrative assessment as a real result.</p>',
 intro('Internal only   /   Follow-up','When to <em>stop.</em>')+
 rows(['Before contacting anyone','Do not import Google Places listings, infer addresses or contact placeholder accounts. A scan alone is not permission to send marketing.'],
 ['At an agreed follow-up date','“You asked me to follow up about [topic]. Is this still useful? If you’d prefer no further messages, just reply and I’ll close the enquiry.”'],
 ['No reply or opt-out','Close the sequence after the agreed follow-up. Record an opt-out immediately and suppress further promotional outreach.'],
 ['Confidential matters','Direct the person to the separate investigations intake. Keep evidence and case details out of commercial messages and CRM notes.'],
 ['Before sending','Check names, authorisation, attachments, regional rates and report ownership. Remove placeholders. Log only what is necessary.'])
],'tight')
await make('08','Portfolio',[
 intro('Our own platform   /   SatyaDigi','From a question <em>to a scan.</em>','A visitor can start with a domain directly on the homepage. The gold globe introduces the site’s three service areas.')+shot('home','/')+rows(['Design decision','Put the domain field before the services list so the visitor can begin without navigating the menu.'],['Try the experience','Open the homepage preview above, then follow the domain assessment flow.']),
 intro('Our own platform   /   SatyaDigi','Choose the <em>right plan.</em>','Compare projects, one-time tasks and recurring care in USD or INR.')+shot('plans','/plans')+item('Why it matters','A broken form might need one fix. Monthly checks suit a team that wants ongoing support.')+action('Explore the service menu','Open the current plans and select your pricing region.','/plans')
])
await make('11','Questions',[
 intro('Before you decide','Common <em>questions.</em>')+
 rows(['Who controls our accounts?','Keep ownership of your domain, billing and recovery details. Invite named specialists and agree when to remove access.'],
 ['What is included in a quote?','We list deliverables, timing, exclusions and fees. Confirm taxes, hosting, licences and ad spend before approval.'],
 ['How quickly can work start?','We confirm availability after reviewing the scope and access requirements. A response target and a resolution date are different commitments.'],
 ['Can you guarantee rankings or email delivery?','No. We report observed changes, what we tested and any uncertainty. External platforms make their own decisions.'],
 ['Can we start with one issue?','Yes. Request one-time technical support for a specific problem. Monthly support is optional.'],
 ['Where should we send sensitive material?','Use the separate investigations intake. Wait for secure transfer instructions before providing evidence.'])+ask()
],'tight',true)
await make('12','Confidential enquiries',[
 hero('print','Investigate   /   India','Discuss a case <em>privately.</em>','For legal teams, organisations and individuals seeking an independent digital evidence review.')+
 rows(['Scope','Digital forensics, cyber investigations and electronic evidence support. Tell us the general type of matter and any deadline.'],
 ['Before sharing material','We check for conflicts, confirm authority and agree on scope and fees in writing. Wait for a secure intake channel before sending files or sensitive details.'],
 ['Separate handling','Case enquiries follow a separate workflow. Do not use the public scanner or commercial portal to submit evidence.'])+
 action('Request a confidential quote','Fees depend on the material, scope and reporting requirements.',caseURL)
],'tight',true)
await make('13','Verification example',[
 intro('Illustrative follow-up   /   Method 3.1','What <em>changed?</em>','Example only. Both observations use the same domain, scope and assessment method. These are fictional test results.')+
 rows(['Before · Contact form','The test browser displayed a success message, but the designated recipient could not confirm receipt.'],
 ['Work agreed','The site owner approved a correction to the destination mailbox and an end-to-end retest.'],
 ['After · Confirmed for this test','The designated recipient confirmed receipt of a fresh test submission. Inbox placement for other recipients remains unknown.'],
 ['Still open · Email checks','A required DNS lookup was unavailable. The email and overall scores remain incomplete. No improvement is claimed for those scores.'],
 ['Next review','Repeat the missing lookup and record the test time. Start a new baseline if the assessment method changes.'])+
 '<p class="note">A form delivery test is separate from the public domain score. It requires permission and recipient confirmation.</p>'
],'tight',true)
await make('14','Monthly report',[
 intro('Illustrative report   /   Month 01','Your monthly <em>review.</em>','Example for a website support retainer. These entries demonstrate reporting format and do not describe a client.')+
 metrics(['3','Tasks agreed'],['2','Tasks verified'],['1','Waiting on owner'],['0','New tasks approved'])+
 rows(['Completed · Enquiry routing','A test submission reached the designated mailbox. The recipient confirmed the test reference.'],
 ['Completed · Service navigation','The corrected service link opened the intended page on both mobile and desktop during the retest.'],
 ['Pending · Backup review','The hosting owner needs to confirm access to backup history. Recovery readiness remains unverified.'],
 ['Decision for next month','Owner to approve a suitable test environment. SatyaDigi will then propose a restore test and confirm whether it fits the current scope.'])+
 '<p class="note">A client report should include the reporting period, owner, source references, authorised work and outstanding decisions.</p>'
],'tight',true)
await make('15','Partner introduction',[
 hero('globe','Agency and referral partners','Work with <em>SatyaDigi.</em>','Bring in a specialist for a defined website, search or account security project.')+
 rows(['Agree on the relationship','Define who communicates with the customer, who invoices and how approvals work. Record any referral fee or delivery arrangement before an introduction.'],
 ['Ask before introducing','Obtain permission to share contact details. Start with the business goal and preferred contact route. Leave private documents out of the first email.'],
 ['Define the handover','Agree on deliverables, acceptance tests, access removal and who provides ongoing support. Refer forensic matters separately.'])+
 action('Discuss a partnership','Tell us what your team delivers and where you need specialist help.')
],'tight',true)
}
