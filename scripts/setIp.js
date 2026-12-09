// Local testing helper: put this computer's network address (IP) into the two local .env files,
// so the app can be opened from other devices on the same network.
//
//   npm run set-ip              -> finds this PC's address by itself
//   npm run set-ip -- 10.1.2.3  -> uses the address you give
//
// It changes exactly two lines and shows them before and after:
//   backend/.env   FRONTEND_URL  = http://<IP>:5173,http://localhost:5173  (other addresses you added are kept)
//   frontend/.env  VITE_API_URL  = http://<IP>:<backend PORT>/api
// It never creates the .env files and never touches the live (production) settings.
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BACKEND_ENV = path.join(ROOT, 'backend', '.env');
const FRONTEND_ENV = path.join(ROOT, 'frontend', '.env');
const WEBSITE_PORT = 5173; // fixed in frontend/vite.config.js

const VIRTUAL = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|tailscale|zerotier|vpn/i;
const isIPv4 = (s) => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s) && s.split('.').every((n) => Number(n) <= 255);
const isPrivate = (ip) => /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

function stop(message) {
  console.error(`\nset-ip: ${message}\n`);
  process.exit(1);
}

// All usable IPv4 addresses of this computer, real network cards first.
function findAddresses() {
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      const family = typeof a.family === 'string' ? a.family : `IPv${a.family}`;
      if (family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      found.push({ name, address: a.address, virtual: VIRTUAL.test(name) });
    }
  }
  return found.sort((x, y) => Number(x.virtual) - Number(y.virtual));
}

function readEnv(file, label) {
  if (!fs.existsSync(file)) {
    stop(`${label} does not exist. Copy ${label}.example to ${label} first, fill it in, then run this again.`);
  }
  return fs.readFileSync(file, 'utf8');
}

const getValue = (text, key) => {
  const m = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return m ? m[1].trim() : undefined;
};

// Replace (or add) one KEY=value line, keeping the file's line endings.
function setValue(text, key, value) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}=${value}`);
  return `${text.replace(/\s*$/, '')}${eol}${key}=${value}${eol}`;
}

// --- 1. Which address? ---
const given = process.argv[2];
let ip;
if (given) {
  if (!isIPv4(given)) stop(`"${given}" is not an IPv4 address such as 192.168.1.20.`);
  if (given.startsWith('127.')) stop('127.x.x.x is this computer only; other devices cannot use it. Leave it out to use localhost.');
  ip = given;
} else {
  const found = findAddresses();
  if (found.length === 0) stop('no network address found. Is this computer connected to a network?');
  ip = found[0].address;
  console.log('Network addresses of this computer:');
  found.forEach((f) => console.log(`  ${f.address === ip ? '->' : '  '} ${f.address.padEnd(15)} ${f.name}${f.virtual ? ' (virtual)' : ''}`));
  if (found.length > 1) console.log('  Not the right one? Run: npm run set-ip -- <address>');
}
if (!isPrivate(ip)) {
  console.log(`\nNote: ${ip} is not a private (home/office) address. Use this only if you know why.`);
}

// --- 2. Read both files and check they are local (development) settings ---
const backendText = readEnv(BACKEND_ENV, 'backend/.env');
const frontendText = readEnv(FRONTEND_ENV, 'frontend/.env');
if (getValue(backendText, 'NODE_ENV') === 'production') {
  stop('backend/.env says NODE_ENV=production. This helper is only for local testing.');
}
const apiPort = getValue(backendText, 'PORT') || '5000';

// --- 3. New values ---
// Keep any addresses you added yourself; replace the old local ones (localhost or another private IP on 5173).
const oldOrigins = (getValue(backendText, 'FRONTEND_URL') || '').split(',').map((s) => s.trim()).filter(Boolean);
const isOldLocal = (origin) => {
  try {
    const u = new URL(origin);
    return u.port === String(WEBSITE_PORT) && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || (isIPv4(u.hostname) && isPrivate(u.hostname)));
  } catch {
    return false;
  }
};
const origins = [`http://${ip}:${WEBSITE_PORT}`, `http://localhost:${WEBSITE_PORT}`, ...oldOrigins.filter((o) => !isOldLocal(o))];
const newFrontendUrl = [...new Set(origins)].join(',');
const newApiUrl = `http://${ip}:${apiPort}/api`;

// --- 4. Write and report ---
const changes = [
  ['backend/.env', BACKEND_ENV, backendText, 'FRONTEND_URL', newFrontendUrl],
  ['frontend/.env', FRONTEND_ENV, frontendText, 'VITE_API_URL', newApiUrl],
];
console.log('');
let changed = 0;
for (const [label, file, text, key, value] of changes) {
  const before = getValue(text, key);
  if (before === value) {
    console.log(`${label}: ${key} already correct (${value})`);
    continue;
  }
  fs.writeFileSync(file, setValue(text, key, value));
  changed += 1;
  console.log(`${label}: ${key}`);
  console.log(`   before: ${before === undefined ? '(not set)' : before}`);
  console.log(`   after:  ${value}`);
}

console.log(`\nWebsite for other devices: http://${ip}:${WEBSITE_PORT}`);
console.log(`On this computer you can still use: http://localhost:${WEBSITE_PORT}`);
if (changed) console.log('\nRestart the app (Ctrl+C, then npm run dev) so the new settings are used.');
