// Password-gated proxy for the Railway /api/graph endpoint.
//
// The real Railway bearer token never leaves the server. The browser sends
// the site password as a bearer token; if it matches KG_SITE_PASSWORD, we
// forward the request to Railway with the real token.
//
// Env vars (set in Netlify):
//   KG_SITE_PASSWORD   — the password users type into the page
//   KG_API_URL         — the Railway API base, e.g. https://kg-visualiser-api-production.up.railway.app
//   KG_API_BEARER_TOKEN — the Railway service's bearer token

const { Buffer } = require('node:buffer');

function timingSafeEq(a, b) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return require('node:crypto').timingSafeEqual(ab, bb);
}

exports.handler = async (event) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: cors, body: JSON.stringify({ error: 'method_not_allowed' }) };
  }

  const sitePassword = process.env.KG_SITE_PASSWORD;
  const apiUrl = process.env.KG_API_URL;
  const apiToken = process.env.KG_API_BEARER_TOKEN;
  if (!sitePassword || !apiUrl || !apiToken) {
    return { statusCode: 500, headers: cors, body: JSON.stringify({ error: 'misconfigured' }) };
  }

  const auth = event.headers.authorization || event.headers.Authorization || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const supplied = match ? match[1] : '';
  if (!supplied || !timingSafeEq(supplied, sitePassword)) {
    return { statusCode: 401, headers: cors, body: JSON.stringify({ error: 'unauthorized' }) };
  }

  try {
    const res = await fetch(`${apiUrl.replace(/\/+$/, '')}/api/graph`, {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    const body = await res.text();
    return {
      statusCode: res.status,
      headers: { ...cors, 'Content-Type': res.headers.get('content-type') || 'application/json' },
      body,
    };
  } catch (err) {
    return { statusCode: 502, headers: cors, body: JSON.stringify({ error: 'upstream_failed', detail: err.message }) };
  }
};
