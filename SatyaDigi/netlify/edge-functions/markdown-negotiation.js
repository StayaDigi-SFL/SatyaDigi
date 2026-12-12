export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  // Skip admin, client portal, functions, and static non-HTML assets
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
    const mdRes = await fetch(`${url.origin}/llms-full.txt`);
    if (mdRes.ok) {
      const mdBody = await mdRes.text();
      return new Response(mdBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Vary': 'Accept',
          'Link': '</llms.txt>; rel="describedby"; type="text/plain"',
          'Cache-Control': 'public, max-age=300',
        },
      });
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
