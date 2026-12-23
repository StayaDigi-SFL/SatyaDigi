function stripTags(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function htmlToMarkdown(html, canonicalUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i);
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const source = mainMatch ? mainMatch[1] : html;

  let md = '';
  if (titleMatch) md += `<!-- Source: ${canonicalUrl} -->\n`;

  const blocks = source.matchAll(/<(h1|h2|h3|p|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/gi);
  const seen = new Set();
  for (const m of blocks) {
    const tag = m[1].toLowerCase();
    const text = stripTags(m[2]);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    if (tag === 'h1') md += `# ${text}\n\n`;
    else if (tag === 'h2') md += `\n## ${text}\n\n`;
    else if (tag === 'h3' || tag === 'summary') md += `### ${text}\n\n`;
    else if (tag === 'li') md += `- ${text}\n`;
    else md += `${text}\n\n`;
  }

  const links = new Map();
  for (const m of source.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label=stripTags(m[2]).split('↗')[0].trim();
    if(!label||!/^https:\/\/|^\/[^/]/.test(m[1]))continue;
    links.set(new URL(m[1].replace(/&amp;/g,'&'),canonicalUrl).href,label);
  }
  if(links.size)md+='\n## Related pages\n'+[...links].map(([url,label])=>'- ['+label+']('+url+')').join('\n')+'\n';
  if (!md.trim() && descMatch) {
    md = `# ${stripTags(titleMatch?.[1] || 'SatyaDigi Forensics')}\n\n${stripTags(descMatch[1])}\n`;
  }
  return md.trim() + `\n\n---\nCanonical: ${canonicalUrl}\nContact: info@satyadigi.com\n`;
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  if (
    path.startsWith('/.netlify/') ||
    path.startsWith('/sd-ops-8f4k2m') ||
    path.startsWith('/client') ||
    /\.(css|js|png|jpg|jpeg|webp|svg|ico|json|xml|txt)$/i.test(path)
  ) {
    return context.next();
  }

  const accept = (request.headers.get('accept') || '').toLowerCase();
  if (accept.includes('text/markdown')) {
    // For homepage SPA, serve curated llms-full.txt; for dedicated pages, convert their HTML <main>
    if (path === '/' || path === '/index.html') {
      const mdRes = await fetch(`${url.origin}/llms-full.txt`);
      if (mdRes.ok) {
        return new Response(await mdRes.text(), {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Vary': 'Accept',
            'Link': '</llms.txt>; rel="describedby"; type="text/plain"',
            'Cache-Control': 'public, max-age=300',
          },
        });
      }
    } else {
      const pageRes = await context.next();
      if (pageRes.ok && (pageRes.headers.get('content-type') || '').includes('text/html')) {
        const html = await pageRes.text();
        const markdown = htmlToMarkdown(html, `${url.origin}${path}`);
        return new Response(markdown, {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Vary': 'Accept',
            'Link': '</llms.txt>; rel="describedby"; type="text/plain"',
            'Cache-Control': 'public, max-age=300',
          },
        });
      }
      return pageRes;
    }
  }

  const response = await context.next();
  const headers = new Headers(response.headers);
  const existingVary = headers.get('Vary');
  if (!existingVary) {
    headers.set('Vary', 'Accept');
  } else if (!existingVary.toLowerCase().includes('accept')) {
    headers.set('Vary', `${existingVary}, Accept`);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
