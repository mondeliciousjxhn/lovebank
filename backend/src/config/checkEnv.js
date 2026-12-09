// Checks the settings before the server starts. In production a wrong setting stops the server
// with a clear message (Render shows it in the Logs tab), instead of running unsafely.
function productionProblems(env) {
  const problems = [];
  const secret = env.JWT_SECRET || '';
  if (secret.length < 32) problems.push('JWT_SECRET must be at least 32 characters (use a new random value, not the one from your computer).');
  if (/change|secret|example|password|lovebank/i.test(secret)) problems.push('JWT_SECRET looks like a placeholder. Generate a new random value.');
  if (!env.DATABASE_URL) problems.push('DATABASE_URL is missing (Supabase "Session pooler" connection string).');
  else if (/localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) problems.push('DATABASE_URL points at localhost. Use the Supabase connection string.');
  else if (env.DATABASE_URL.includes('[YOUR-PASSWORD]')) problems.push('DATABASE_URL still contains [YOUR-PASSWORD]. Put your database password in it.');
  if (env.DB_SSL === 'false') problems.push('DB_SSL=false is not allowed in production. Set DB_SSL=true.');

  const origins = (env.FRONTEND_URL || '').split(',').map((u) => u.trim()).filter(Boolean);
  if (origins.length === 0) problems.push('FRONTEND_URL is missing. Set it to your Netlify address, e.g. https://lovebank.netlify.app');
  for (const origin of origins) {
    let url;
    try { url = new URL(origin); } catch { problems.push(`FRONTEND_URL "${origin}" is not a valid address.`); continue; }
    if (url.protocol !== 'https:') problems.push(`FRONTEND_URL "${origin}" must start with https://`);
    if (/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) problems.push(`FRONTEND_URL "${origin}" is a local address.`);
    if (url.pathname !== '/' || origin.endsWith('/')) problems.push(`FRONTEND_URL "${origin}" must be only the address, with no "/" or path at the end.`);
  }

  const rounds = Number(env.BCRYPT_ROUNDS || 12);
  if (!Number.isInteger(rounds) || rounds < 10 || rounds > 14) problems.push('BCRYPT_ROUNDS must be a whole number from 10 to 14 (12 is recommended).');
  return problems;
}

function checkEnv(env = process.env) {
  if (env.NODE_ENV !== 'production') return;
  const problems = productionProblems(env);
  if (problems.length) {
    console.error('LoveBank will not start because of these settings (Render -> your service -> Environment):');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
}

module.exports = { checkEnv, productionProblems };
