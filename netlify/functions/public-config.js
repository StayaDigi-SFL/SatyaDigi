exports.handler = async () => ({
  statusCode: 200,
  headers: {
    'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=300',
  },
  body: JSON.stringify({
    googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  }),
});
