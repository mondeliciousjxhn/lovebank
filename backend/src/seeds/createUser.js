const { pool } = require('../config/db');
const { hashPassword } = require('../utils/password');
const userModel = require('../models/userModel');
const { logAudit } = require('../services/auditService');

async function main() {
  const [username, password, role] = process.argv.slice(2);

  if (!username || !password || !['admin', 'moderator'].includes(role)) {
    console.log('Usage: npm run seed:user -- <username> <password> <admin|moderator>');
    process.exitCode = 1;
    return;
  }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    console.log('Password must be at least 8 characters with at least one letter and one number.');
    process.exitCode = 1;
    return;
  }
  if (await userModel.findByUsername(username)) {
    console.log(`Username "${username}" already exists.`);
    process.exitCode = 1;
    return;
  }

  const user = await userModel.createUser({
    username,
    passwordHash: await hashPassword(password),
    role,
  });
  await logAudit({
    action: 'seed_user',
    module: 'users',
    recordId: user.id,
    newValues: { username: user.username, role: user.role },
  });
  console.log(`Created ${role} "${user.username}" (id ${user.id}). The password must be changed at first login.`);
}

main()
  .catch((err) => {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
