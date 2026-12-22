exports.handler = async () => ({
  statusCode: 200,
  headers: {
    'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=300',
  },
  body: JSON.stringify({
    emailAccess: require('./_mail').configured() && Boolean(process.env.CLIENT_PORTAL_JWT_SECRET),
    googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  }),
});
