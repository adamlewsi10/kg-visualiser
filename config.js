// Runtime config.
//
// Default: same-origin Netlify Function proxy. The function at
// /.netlify/functions/graph validates the site password and forwards
// to the real Railway API using a bearer token that is kept server-side
// (set in Netlify env vars, never reaches the browser).
//
// When PASSWORD_GATE is true the page prompts for the password on load
// and sends it as a bearer token to the proxy.
//
// For local dev against the Railway API directly, set:
//   API_PATH: '/api/graph'
//   API_BASE_URL: 'http://localhost:8123'
//   PASSWORD_GATE: false
//   ACCESS_TOKEN: '<the railway bearer token>'
window.KG_CONFIG = {
  API_BASE_URL: '',
  API_PATH: '/.netlify/functions/graph',
  PASSWORD_GATE: true,
  ACCESS_TOKEN: '',
};
