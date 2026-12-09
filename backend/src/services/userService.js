const AppError = require('../utils/AppError');
const { hashPassword } = require('../utils/password');
const userModel = require('../models/userModel');
const { logAudit } = require('./auditService');
const { withTransaction } = require('../utils/transaction');

const listAccounts = () => userModel.listUsers();

// Admin creates Admin or Moderator accounts. Member accounts are created
// together with the member profile (Phase 3).
async function createAccount({ username, password, role }, actor, ip) {
  const existing = await userModel.findByUsername(username);
  if (existing) {
    throw new AppError('That username is already taken.', 409, 'USERNAME_TAKEN');
  }
  const user = await userModel.createUser({
    username,
    passwordHash: await hashPassword(password),
    role,
  });
  await logAudit({
    userId: actor.id,
    action: 'create_user',
    module: 'users',
    recordId: user.id,
    newValues: { username: user.username, role: user.role },
    ip,
  });
  return user;
}

// Staff accounts only (Admin and Moderator). Member logins are managed from the member's page,
// so that the member profile and its login always stay in step.
async function lockStaffTarget(client, id, actor) {
  const target = await userModel.lockById(client, id);
  if (!target) throw new AppError('Account not found.', 404, 'NOT_FOUND');
  if (target.role === 'member') {
    throw new AppError("Manage member logins from the member's page.", 400, 'MEMBER_ACCOUNT');
  }
  if (String(target.id) === String(actor.id)) {
    throw new AppError('You cannot do this to your own account. Use "Change password" instead.', 400, 'OWN_ACCOUNT');
  }
  return target;
}

// Admin sets a temporary password. The user must change it at next login,
// and every session they have is ended.
async function resetStaffPassword(id, password, actor, ip) {
  const passwordHash = await hashPassword(password);
  return withTransaction(async (client) => {
    const target = await lockStaffTarget(client, id, actor);
    await userModel.resetPassword(target.id, passwordHash, client);
    await logAudit({
      userId: actor.id, action: 'reset_user_password', module: 'users', recordId: target.id,
      newValues: { username: target.username, must_change_password: true }, ip,
    }, client);
    return { id: target.id, username: target.username };
  });
}

async function setStaffStatus(id, status, actor, ip) {
  return withTransaction(async (client) => {
    // Lock admins first (same order every time), then the target.
    const activeAdmins = await userModel.lockActiveAdmins(client);
    const target = await lockStaffTarget(client, id, actor);
    if (target.status === status) {
      throw new AppError(`This account is already ${status}.`, 409, 'NO_CHANGE');
    }
    if (status === 'inactive' && target.role === 'admin'
      && activeAdmins.filter((a) => String(a) !== String(target.id)).length === 0) {
      throw new AppError('You cannot deactivate the last active Admin.', 409, 'LAST_ADMIN');
    }
    await userModel.setStatus(target.id, status, client); // also ends their sessions
    await logAudit({
      userId: actor.id, action: status === 'inactive' ? 'deactivate_user' : 'activate_user', module: 'users',
      recordId: target.id, oldValues: { status: target.status }, newValues: { status }, ip,
    }, client);
    return { id: target.id, username: target.username, status };
  });
}

module.exports = { listAccounts, createAccount, resetStaffPassword, setStaffStatus };
