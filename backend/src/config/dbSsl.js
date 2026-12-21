// SSL for the hosted database: only a server with a certificate signed by Supabase's own
// authority, and issued for the address we asked for, is trusted.
const fs = require('fs');
const path = require('path');
const { X509Certificate } = require('crypto');

const CA_FILE = path.join(__dirname, '..', '..', 'certs', 'supabase-ca.crt');

// Never falls back to an unchecked connection: without a usable certificate it stops here.
function sslConfig(caFile = CA_FILE) {
  let ca;
  try {
    ca = fs.readFileSync(caFile, 'utf8');
    new X509Certificate(ca);
  } catch (err) {
    throw new Error(`The database certificate ${caFile} is missing or not valid (${err.message}). See docs/DEPLOYMENT.md, "Database certificate".`);
  }
  return { ca, rejectUnauthorized: true };
}

// pg lets SSL options in the address (such as sslmode=require) replace the ones above, so drop them.
function withoutSslOptions(url) {
  const [address, search] = url.split(/\?(.*)/s);
  if (!search) return address;
  const kept = search.split('&').filter((p) => !/^(ssl|uselibpqcompat)/i.test(decodeURIComponent(p)));
  return kept.length ? `${address}?${kept.join('&')}` : address;
}

module.exports = { sslConfig, withoutSslOptions };
