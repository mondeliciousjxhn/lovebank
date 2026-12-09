// Checks the LIVE LoveBank after a deploy. It only READS: it never logs in and never changes data.
//   npm run smoke:live -- https://<your-site>.netlify.app https://<your-api>.onrender.com
// The first check can take up to a minute if the Render server was asleep.
const [siteArg, apiArg, flag] = process.argv.slice(2);
const allowHttp = flag === '--allow-http'; // only for testing on this computer

let failed = 0;
const ok = (name, detail = '') => console.log(`  OK    ${name}${detail ? ` (${detail})` : ''}`);
const bad = (name, detail) => { failed += 1; console.log(`  FAIL  ${name}: ${detail}`); };
const check = (cond, name, okDetail, failDetail) => (cond ? ok(name, okDetail) : bad(name, failDetail));

function origin(arg, label) {
  if (!arg) throw new Error('Usage: npm run smoke:live -- https://<your-site>.netlify.app https://<your-api>.onrender.com');
  const url = new URL(arg);
  if (url.protocol !== 'https:' && !allowHttp) throw new Error(`${label} must start with https://`);
  return url.origin;
}

async function get(url, options = {}) {
  const started = Date.now();
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(120000), ...options });
  return { res, ms: Date.now() - started, text: await res.text() };
}

async function main() {
  const site = origin(siteArg, 'The website address');
  const api = origin(apiArg, 'The API address');
  console.log(`Website: ${site}\nAPI:     ${api}/api\n`);

  console.log('API (Render)');
  const health = await get(`${api}/api/health`);
  check(health.res.status === 200, 'API is running', `${(health.ms / 1000).toFixed(1)} s${health.ms > 10000 ? ', it was asleep' : ''}`, `status ${health.res.status}`);
  const db = await get(`${api}/api/health/db`);
  check(db.res.status === 200, 'API can reach the database', db.res.status === 200 ? JSON.parse(db.text).database : '', `status ${db.res.status}: ${db.text.slice(0, 200)}`);
  check(db.res.headers.get('cache-control') === 'no-store', 'API answers are not cached', 'no-store', `cache-control is "${db.res.headers.get('cache-control')}"`);
  check(Boolean(health.res.headers.get('strict-transport-security')) || allowHttp, 'API forces HTTPS (HSTS)', '', 'missing Strict-Transport-Security');
  const preflight = (from) => get(`${api}/api/auth/login`, {
    method: 'OPTIONS',
    headers: { Origin: from, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  });
  const allowed = await preflight(site);
  check(allowed.res.headers.get('access-control-allow-origin') === site, 'API accepts requests from the website',
    site, `FRONTEND_URL on Render does not match ${site} (got "${allowed.res.headers.get('access-control-allow-origin')}")`);
  const other = await preflight('https://not-lovebank.example');
  check(!other.res.headers.get('access-control-allow-origin'), 'API refuses other websites', '', 'another website was allowed: check FRONTEND_URL');
  const unauth = await get(`${api}/api/members`);
  check(unauth.res.status === 401, 'Data needs a login', '401', `status ${unauth.res.status}`);

  console.log('\nWebsite (Netlify)');
  const home = await get(`${site}/`);
  check(home.res.status === 200 && home.text.includes('<div id="root">'), 'Website loads', '', `status ${home.res.status}`);
  const deep = await get(`${site}/reports`);
  check(deep.res.status === 200 && deep.text.includes('<div id="root">'), 'Page links work after reload (/reports)', '', `status ${deep.res.status}: is public/_redirects deployed?`);
  const csp = home.res.headers.get('content-security-policy') || '';
  check(csp.includes(`connect-src 'self' ${api}`), 'Security policy allows only this API', '', csp ? `connect-src does not name ${api}: was VITE_API_URL right when the site was built?` : 'no Content-Security-Policy header: is _headers in the published folder?');
  check(home.res.headers.get('x-frame-options') === 'DENY', 'Website cannot be framed by other sites', '', 'missing X-Frame-Options: DENY');
  const script = (home.text.match(/<script[^>]+src="([^"]+)"/) || [])[1];
  if (!script) bad('Website code found', 'no <script src> in the page');
  else {
    const js = await get(new URL(script, site).href);
    check(js.text.includes(`${api}/api`), 'Website talks to this API', `${api}/api`, `the built code does not contain ${api}/api: set VITE_API_URL on Netlify and redeploy`);
    check(!js.text.includes('localhost:5000'), 'Website does not point at localhost', '', 'the built code still points at localhost:5000');
  }

  console.log(failed ? `\n${failed} check(s) FAILED. See the messages above.` : '\nAll checks passed. Now sign in on the website and follow the go-live checklist.');
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(`\nSmoke test stopped: ${err.cause?.code || ''} ${err.message}`);
  process.exitCode = 1;
});
