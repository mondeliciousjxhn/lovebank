const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const { hashPassword } = require('../utils/password');
const userModel = require('../models/userModel');
const memberModel = require('../models/memberModel');
const settingsModel = require('../models/settingsModel');
const { logAudit } = require('./auditService');
const { ensureGenerated } = require('./contributionGenerationService');
const { recompute } = require('./contributionService');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const { cycleYearOf, HEADS_DEADLINE } = require('../utils/dates');
const { dateLabel } = require('../utils/labels');

// Empty text from a form becomes NULL in the database.
const blankToNull = (value) => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
};

// The fields we store in audit logs (never passwords or hashes).
const auditSnapshot = (m) => ({
  member_number: m.member_number,
  username: m.username,
  first_name: m.first_name,
  middle_name: m.middle_name,
  last_name: m.last_name,
  contact_number: m.contact_number,
  email: m.email,
  address: m.address,
  number_of_heads: m.number_of_heads,
  status: m.status,
});

// Expected contribution = Heads x fixed value per Head. Calculated in whole centavos.
async function buildContribution(member) {
  const headValue = (await settingsModel.getValue('head_value')) || '0';
  const cents = Math.round(parseFloat(headValue) * 100);
  const perCutoffCents = member.number_of_heads * cents;
  const toPesos = (c) => (c / 100).toFixed(2);
  return {
    headValue: toPesos(cents),
    heads: member.number_of_heads,
    perCutoff: toPesos(perCutoffCents),
    monthly: toPesos(perCutoffCents * 2),
  };
}

// Creates the member's cutoff records right away. A failure here must not undo the registration.
async function generateContributionsQuietly() {
  try {
    await ensureGenerated();
  } catch (err) {
    console.error('Contribution generation failed:', err.message);
  }
}

async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listMembers(filters) {
  const page = Math.max(parseInt(filters.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(filters.limit, 10) || 10, 1), 100);
  const q = (filters.q || '').toString().trim().slice(0, 100);
  const status = ['active', 'inactive'].includes(filters.status) ? filters.status : null;

  const { rows, total } = await memberModel.list({
    q,
    status,
    sort: filters.sort,
    order: filters.order,
    page,
    limit,
  });

  return {
    members: rows,
    pagination: { page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) },
  };
}

async function getMemberDetail(id) {
  const member = await memberModel.findById(id);
  if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
  const [contribution, headHistory, headsLocked] = await Promise.all([
    buildContribution(member),
    memberModel.listHeadHistory(id),
    headsLockReason(),
  ]);
  return { member, contribution, headHistory, heads_locked: headsLocked };
}

async function registerMember(data, actor, ip) {
  if (await userModel.findByUsername(data.username)) {
    throw new AppError('That username is already taken.', 409, 'USERNAME_TAKEN');
  }
  const passwordHash = await hashPassword(data.password);

  const registered = await withTransaction(async (client) => {
    const user = await userModel.createUser(
      { username: data.username, passwordHash, role: 'member' },
      client
    );
    const memberId = await memberModel.create(client, {
      userId: user.id,
      first_name: data.first_name,
      middle_name: blankToNull(data.middle_name),
      last_name: data.last_name,
      contact_number: blankToNull(data.contact_number),
      email: blankToNull(data.email),
      address: blankToNull(data.address),
      number_of_heads: data.number_of_heads,
      registeredBy: actor.id,
    });
    await memberModel.insertHeadHistory(client, {
      memberId,
      oldHeads: null,
      newHeads: data.number_of_heads,
      changedBy: actor.id,
      reason: 'Initial registration',
    });
    const member = await memberModel.findById(memberId, client);
    await logAudit(
      {
        userId: actor.id,
        action: 'register_member',
        module: 'members',
        recordId: memberId,
        newValues: auditSnapshot(member),
        ip,
      },
      client
    );
    return member;
  });
  await generateContributionsQuietly();
  return registered;
}

// Shared by staff editing a member and a member editing their own profile.
async function applyProfileUpdate(member, changes, actor, ip, client) {
  const fields = {};
  const oldValues = {};
  const newValues = {};
  Object.entries(changes).forEach(([key, rawValue]) => {
    const value = ['first_name', 'last_name'].includes(key)
      ? String(rawValue).trim()
      : blankToNull(rawValue);
    if ((member[key] ?? null) !== value) {
      fields[key] = value;
      oldValues[key] = member[key] ?? null;
      newValues[key] = value;
    }
  });
  if (Object.keys(fields).length === 0) return member;

  await memberModel.update(member.id, fields, client);
  await logAudit(
    {
      userId: actor.id,
      action: 'update_member',
      module: 'members',
      recordId: member.id,
      oldValues,
      newValues,
      ip,
    },
    client
  );
  return memberModel.findById(member.id, client);
}

async function updateMember(id, changes, actor, ip) {
  return withTransaction(async (client) => {
    const member = await memberModel.findById(id, client, { lock: true });
    if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
    return applyProfileUpdate(member, changes, actor, ip, client);
  });
}

const firstCycleYear = async (client) => Number(await settingsModel.getValue('cycle_start_year', client)) || 2027;

// Phase 22: Heads can change until 30 January of a cycle, then not until the cycle is closed.
// Returns the reason, or null when a change is allowed (also before the first cycle, after
// the cycle is closed, and from 16 December).
async function headsLockReason(client = pool) {
  const today = await getToday(client);
  const year = Number(today.slice(0, 4));
  if (year < await firstCycleYear(client) || today.slice(5) <= HEADS_DEADLINE || today.slice(5) > '12-15') return null;
  const closed = await client.query('SELECT 1 FROM cycles WHERE cycle_year = $1', [year]);
  if (closed.rows.length) return null;
  return `Heads for the ${year} cycle could be changed until 30 January. They can be changed again after the cycle is closed (from 16 December).`;
}

// Gives the member's cutoffs that already exist in the current (or a later) open cycle the new
// Heads, so the whole cycle and its dividend use one number. Payments are never touched.
async function applyHeadsToCycle(client, memberId, newHeads, actor) {
  const today = await getToday(client);
  const cycleYear = Math.max(cycleYearOf(today), await firstCycleYear(client));
  const { rows } = await client.query(
    `SELECT c.id, c.head_value_snapshot, c.actual_amount, p.cutoff_date
       FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.year >= $2
        AND NOT EXISTS (SELECT 1 FROM cycles cy WHERE cy.cycle_year = p.year)
      ORDER BY p.cutoff_date
        FOR UPDATE OF c`,
    [memberId, cycleYear]
  );
  const newCents = (c) => newHeads * toCents(c.head_value_snapshot);
  const overpaid = rows.filter((c) => toCents(c.actual_amount) > newCents(c));
  if (overpaid.length) {
    const list = overpaid.slice(0, 5)
      .map((c) => `${dateLabel(c.cutoff_date)} (${formatPeso(c.actual_amount)} paid, new amount ${formatPeso(fromCents(newCents(c)))})`).join('; ');
    const more = overpaid.length > 5 ? `; and ${overpaid.length - 5} more` : '';
    throw new AppError(
      `This member already paid more than ${newHeads} Head(s) would need for: ${list}${more}. Void those payments first, change the Heads, then record the payments again.`,
      409,
      'HEADS_OVERPAID'
    );
  }
  for (const c of rows) {
    await client.query(
      `UPDATE contributions SET number_of_heads_snapshot = $1::int, expected_amount = $1::int * head_value_snapshot
        WHERE id = $2`,
      [newHeads, c.id]
    );
    await recompute(client, c.id, actor.id, today);
  }
  return rows.length;
}

async function changeHeads(id, newHeads, reason, actor, ip) {
  return withTransaction(async (client) => {
    // The generation lock: no cutoff or advance is created with the old Heads meanwhile.
    await client.query('SELECT pg_advisory_xact_lock(412001)');
    // The cycle lock, shared: a cycle cannot be closed halfway through this change.
    await client.query('SELECT pg_advisory_xact_lock_shared(412003)');
    const locked = await headsLockReason(client);
    if (locked) throw new AppError(locked, 409, 'HEADS_LOCKED');
    const member = await memberModel.findById(id, client, { lock: true });
    if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
    if (member.number_of_heads === newHeads) {
      throw new AppError('The member already has that number of Heads.', 400, 'NO_CHANGE');
    }
    const cutoffsUpdated = await applyHeadsToCycle(client, id, newHeads, actor);
    await memberModel.updateHeads(id, newHeads, client);
    await memberModel.insertHeadHistory(client, {
      memberId: id,
      oldHeads: member.number_of_heads,
      newHeads,
      changedBy: actor.id,
      reason: blankToNull(reason),
    });
    await logAudit(
      {
        userId: actor.id,
        action: 'change_heads',
        module: 'members',
        recordId: id,
        oldValues: { number_of_heads: member.number_of_heads },
        newValues: { number_of_heads: newHeads, cutoffs_updated: cutoffsUpdated },
        reason: blankToNull(reason),
        ip,
      },
      client
    );
    return memberModel.findById(id, client);
  });
}

async function setStatus(id, status, actor, ip) {
  const updated = await withTransaction(async (client) => {
    const member = await memberModel.findById(id, client, { lock: true });
    if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
    if (member.status === status) {
      throw new AppError(`The member is already ${status}.`, 400, 'NO_CHANGE');
    }
    await memberModel.updateStatus(id, status, client);
    await userModel.setStatus(member.user_id, status, client); // login follows the member status
    if (status === 'active') {
      await memberModel.resetContributionStart(id, client); // do not bill the inactive months
    }
    await logAudit(
      {
        userId: actor.id,
        action: status === 'active' ? 'activate_member' : 'deactivate_member',
        module: 'members',
        recordId: id,
        oldValues: { status: member.status },
        newValues: { status },
        ip,
      },
      client
    );
    return memberModel.findById(id, client);
  });
  if (status === 'active') await generateContributionsQuietly();
  return updated;
}

async function resetPassword(id, password, actor, ip) {
  const member = await memberModel.findById(id);
  if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
  const passwordHash = await hashPassword(password);
  await withTransaction(async (client) => {
    await userModel.resetPassword(member.user_id, passwordHash, client);
    await logAudit(
      {
        userId: actor.id,
        action: 'reset_member_password',
        module: 'members',
        recordId: id,
        newValues: { username: member.username },
        ip,
      },
      client
    );
  });
}

// ---- A member viewing or editing their OWN profile (id always comes from the login token) ----

async function getOwnProfile(userId) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  const contribution = await buildContribution(member);
  return { member, contribution };
}

async function updateOwnProfile(userId, changes, ip) {
  return withTransaction(async (client) => {
    const member = await memberModel.findByUserId(userId, client, { lock: true });
    if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
    // Members may only change these three fields.
    const allowed = {};
    ['contact_number', 'email', 'address'].forEach((key) => {
      if (changes[key] !== undefined) allowed[key] = changes[key];
    });
    return applyProfileUpdate(member, allowed, { id: userId }, ip, client);
  });
}

module.exports = {
  listMembers,
  getMemberDetail,
  registerMember,
  updateMember,
  changeHeads,
  setStatus,
  resetPassword,
  getOwnProfile,
  updateOwnProfile,
};
