// Writes dist/_headers when the site is built, so Netlify sends security headers with every page.
// The Content-Security-Policy only allows this site's own files and the LoveBank API (VITE_API_URL),
// so even if a harmful script were ever slipped into the page, it could not send data anywhere else.
import fs from 'node:fs';
import path from 'node:path';

export function buildHeaders(apiUrl) {
  const apiOrigin = new URL(apiUrl).origin;
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
  return [
    '/*',
    `  Content-Security-Policy: ${csp}`,
    '  X-Frame-Options: DENY',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
    '  Strict-Transport-Security: max-age=31536000',
    '',
    '/index.html',
    '  Cache-Control: no-cache',
    '',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}

// Checks the API address. On Netlify (NETLIFY=true) a missing or non-https address stops the build,
// because the site would otherwise try to reach "localhost" on every visitor's computer.
export function checkApiUrl(apiUrl, onNetlify) {
  if (!onNetlify) return null;
  if (!apiUrl) return 'VITE_API_URL is not set. In Netlify: Site configuration -> Environment variables -> add VITE_API_URL = https://<your-render-app>.onrender.com/api';
  let url;
  try { url = new URL(apiUrl); } catch { return `VITE_API_URL "${apiUrl}" is not a valid address.`; }
  if (url.protocol !== 'https:') return `VITE_API_URL "${apiUrl}" must start with https://`;
  if (!url.pathname.replace(/\/$/, '').endsWith('/api')) return `VITE_API_URL "${apiUrl}" must end with /api`;
  return null;
}

export default function netlifyHeaders() {
  let outDir = 'dist';
  let apiUrl;
  return {
    name: 'lovebank-netlify-headers',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      apiUrl = config.env.VITE_API_URL;
      const problem = checkApiUrl(apiUrl, process.env.NETLIFY === 'true');
      if (problem) throw new Error(problem);
    },
    closeBundle() {
      fs.writeFileSync(path.join(outDir, '_headers'), buildHeaders(apiUrl || 'http://localhost:5000/api'));
    },
  };
}
