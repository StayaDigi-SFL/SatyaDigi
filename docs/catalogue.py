"""Run python3 docs/catalogue.py after editing offers. Output is static HTML."""
from pathlib import Path
from html import escape
import re

ROOT = Path(__file__).resolve().parents[1]
# Key, title, scope, USD, INR, billing basis. India audit rates match the DSA intake.
grow = [
 ('launch','Website development','Mobile-friendly pages, enquiry forms, basic search setup and backups.',499,39999,'per site'),
 ('seo','SEO & AI visibility','SEO services that help customers find your business on Google, including local searches and AI assistant answers.',149,11999,'per month'),
 ('ads','Performance marketing','PPC and Google Ads management: campaign setup, conversion tracking and ongoing optimisation.',199,15999,'per month'),
 ('fix','One-time technical support','One-off website support: fix a broken contact form, redirect or email delivery issue, then retest it.',49,3999,'per task'),
 ('maintenance','Monthly technical support','Monthly website maintenance: updates, backup checks, broken links and contact form testing.',79,6399,'per month'),
 ('care','Grow + Protect','A monthly plan for website care, SEO, ad management and account security reviews.',199,15999,'per month'),
]
secure = [
 ('audit','Digital security audit','A small business cyber security check of access, active sessions and two-factor authentication for up to three accounts.',149,11999,'one time'),
 ('email','Email & domain security','Business email security: harden SPF, DKIM, DMARC and BIMI for Google Workspace or Microsoft 365 to reduce spoofing and support delivery.',99,7999,'per domain'),
 ('business','Business audit','A security audit of staff accounts, administrator privileges and shared access.',399,34999,'one time'),
 ('managed','Managed cyber hygiene','Ongoing cyber security support: monthly account reviews, staff guidance and a written health report. Three-month minimum.',149,9999,'per month'),
]
cases = [
 ('forensics','Digital forensics','Device imaging, examination and recovery.'),
 ('cyber','Cyber investigations','Fraud, impersonation and corporate incidents.'),
 ('evidence','Electronic evidence','Review and documentation for Indian legal proceedings.'),
]
groups = {'grow':grow, 'secure':secure, 'investigate':cases}
def rate(n,india):
    return ('₹' if india else '$')+format(n,',')
def listing(group, directory=False):
    case=group=='investigate'
    out=['<section class="sd-list" data-group="'+group+'">']
    if case:
        out.append('<p class="sd-note">Confidential quotes only. Fees depend on the devices, records, deadlines and reporting required. We confirm scope and fees before work begins.</p>')
    else:
        out.append('<label class="sd-region">Pricing region <select aria-label="Pricing region"><option value="USD">Global · USD</option><option value="INR">India · INR</option></select></label>')
    for key,title,scope,*prices in groups[group]:
        anchor='' if directory else ' id="'+key+'"'
        out.append(f'<article{anchor}><div><h3>{escape(title)}</h3><p>{scope}</p></div>')
        if prices:
            usd,inr,unit=prices
            prefix='' if key in ('audit','business','managed') else 'From '
            out.append(f'<div class="sd-rate">{prefix}<span data-usd="{rate(usd,False)}" data-inr="{rate(inr,True)}">{rate(usd,False)}</span><small>{unit}</small></div>')
        action='Request a confidential quote' if case else 'Enquire'
        out.append(f'<a href="/contact?service={key}">{action} ↗</a></article>')
    if not case:
        note='Taxes and ad spend are extra. Support hours and response times are agreed in your quote.' if group=='grow' else 'Taxes are extra. For India, see the <a href="/dsa#pricing">detailed audit plans and intake</a>.'
        out.append('<p class="sd-note">'+note+'</p>')
    if directory: out.append(f'<a class="sd-more" href="/{group}">Explore {group.title()} →</a>')
    return '\n'.join(out+['</section>'])

def replace(path,marker,content):
    p=ROOT/path
    s=p.read_text()
    start,end=f'<!-- {marker} -->',f'<!-- /{marker} -->'
    a,b=s.index(start)+len(start),s.index(end)
    p.write_text(s[:a]+'\n'+content+'\n'+s[b:])

for group in groups:
    replace(group+'.html','catalogue',listing(group))
replace('plans.html','catalogue','\n'.join(listing(g,True) for g in groups))
replace('contact.html','choices','\n'.join(f'<option data-key="{row[0]}">{group.title()} — {escape(row[1])}</option>' for group,rows in groups.items() for row in rows))
p=ROOT/'dsa.html'
s=p.read_text()
for cls in ('plan-price-num','psc-price'):
    amounts=iter([r[4] for r in secure if r[0]!='email'])
    s,count=re.subn(f'(<div class="{cls}">)(?:&#8377;|₹)[0-9,]+',lambda m:m[1]+rate(next(amounts),True),s)
    assert count==3
p.write_text(s)

# Keep navigation in the HTML so core links work before scripts load.
nav = (ROOT/'docs/navigation.html').read_text().strip()
for folder in ('', 'grow', 'services', 'guides'):
    for page in (ROOT/folder).glob('*.html'):
        original = page.read_text()
        updated = re.sub('<nav class="sd-nav".*?</nav>', nav, original, flags=re.S)
        if updated != original:
            page.write_text(updated)

# Small read-only price index for assessment recommendations.
import json
offers={key:dict(group=group,title=title,unit=unit,USD=rate(usd,False),INR=rate(inr,True))
        for group in ('grow','secure') for key,title,scope,usd,inr,unit in groups[group]}
(ROOT/'assets/report-prices.js').write_text('window.sdOffers='+json.dumps(offers,indent=2,ensure_ascii=False)+';\n')
