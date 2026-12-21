const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const settingsModel = require('../models/settingsModel');
const { logAudit } = require('./auditService');
const decemberService = require('./decemberService');
const { ensureGenerated } = require('./contributionGenerationService');

const HEAD_VALUE = 'head_value';
const MODERATOR_FLAG = 'moderator_can_edit_head_value';

async function getContributionSettings(user) {
  const [headValue, flag, december, history] = await Promise.all([
    settingsModel.getValue(HEAD_VALUE),
    settingsModel.getValue(MODERATOR_FLAG),
    decemberService.getDecember(),
    settingsModel.listHistory([HEAD_VALUE, MODERATOR_FLAG, 'december_month']),
  ]);
  const moderatorCanEdit = flag === 'true';
  return {
    headValue: Number(headValue).toFixed(2),
    moderatorCanEditHeadValue: moderatorCanEdit,
    canEditHeadValue: user.role === 'admin' || (user.role === 'moderator' && moderatorCanEdit),
    canChangePermission: user.role === 'admin',
    december,
    canEditDecember: user.role === 'admin',
    history,
  };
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

// Admin always. A Moderator only when the Admin has allowed it.
async function changeHeadValue(value, reason, actor, ip) {
  if (actor.role !== 'admin') {
    const flag = await settingsModel.getValue(MODERATOR_FLAG);
    if (flag !== 'true') {
      throw new AppError('Only an Admin can change the value per Head.', 403, 'FORBIDDEN');
    }
  }
  const newValue = Number(value).toFixed(2);
  await withTransaction(async (client) => {
    const old = await settingsModel.getValue(HEAD_VALUE, client);
    if (Number(old).toFixed(2) === newValue) {
      throw new AppError('That is already the current value per Head.', 400, 'NO_CHANGE');
    }
    await settingsModel.setValue(client, { key: HEAD_VALUE, value: newValue, changedBy: actor.id });
    await logAudit(
      {
        userId: actor.id,
        action: 'change_head_value',
        module: 'settings',
        oldValues: { head_value: old },
        newValues: { head_value: newValue },
        reason: reason ? String(reason).trim() : null,
        ip,
      },
      client
    );
  });
  return getContributionSettings(actor);
}

async function setModeratorPermission(enabled, actor, ip) {
  await withTransaction(async (client) => {
    const old = await settingsModel.getValue(MODERATOR_FLAG, client);
    const next = enabled ? 'true' : 'false';
    if (old === next) return;
    await settingsModel.setValue(client, { key: MODERATOR_FLAG, value: next, changedBy: actor.id });
    await logAudit(
      {
        userId: actor.id,
        action: 'change_moderator_head_value_permission',
        module: 'settings',
        oldValues: { moderator_can_edit_head_value: old },
        newValues: { moderator_can_edit_head_value: next },
        ip,
      },
      client
    );
  });
  return getContributionSettings(actor);
}

async function setDecemberMonth(month, actor, ip) {
  await ensureGenerated(); // cutoffs that opened today keep the dates they opened with
  await decemberService.changeDecemberMonth(month, actor, ip);
  await ensureGenerated();
  return getContributionSettings(actor);
}

module.exports = { getContributionSettings, changeHeadValue, setModeratorPermission, setDecemberMonth };

// ---------------------------------------------------------------------------------------
// Loan settings (Phase 5). Everyone on staff can read them; only an Admin can change them.
// Changes apply to new loans only. Each loan keeps the rate it was given.
// ---------------------------------------------------------------------------------------
const LOAN_KEYS = {
  default_interest_rate: 'default_interest_rate',
  default_interest_method: 'default_interest_method',
  max_active_loans_per_member: 'max_active_loans_per_member',
  loan_approval_required: 'loan_approval_required',
};

async function getLoanSettings(user) {
  const [rate, method, maxActive, approval, history] = await Promise.all([
    settingsModel.getValue(LOAN_KEYS.default_interest_rate),
    settingsModel.getValue(LOAN_KEYS.default_interest_method),
    settingsModel.getValue(LOAN_KEYS.max_active_loans_per_member),
    settingsModel.getValue(LOAN_KEYS.loan_approval_required),
    settingsModel.listHistory(Object.values(LOAN_KEYS)),
  ]);
  return {
    defaultInterestRate: rate,
    defaultInterestMethod: method,
    maxActiveLoansPerMember: parseInt(maxActive, 10) || 3,
    loanApprovalRequired: approval === 'true',
    canEdit: user.role === 'admin',
    history,
  };
}

// Normalises a rate such as "3.50" to "3.5" so "no change" is detected correctly.
const normaliseRate = (value) => String(Number(value));

async function updateLoanSettings(data, actor, ip) {
  await withTransaction(async (client) => {
    const changes = [];
    const wanted = {
      [LOAN_KEYS.default_interest_rate]:
        data.default_interest_rate !== undefined ? normaliseRate(data.default_interest_rate) : undefined,
      [LOAN_KEYS.default_interest_method]: data.default_interest_method,
      [LOAN_KEYS.max_active_loans_per_member]:
        data.max_active_loans_per_member !== undefined ? String(Number(data.max_active_loans_per_member)) : undefined,
      [LOAN_KEYS.loan_approval_required]:
        data.loan_approval_required !== undefined ? String(data.loan_approval_required === true) : undefined,
    };
    for (const [key, value] of Object.entries(wanted)) {
      if (value === undefined) continue;
      const old = await settingsModel.getValue(key, client);
      const same = key === LOAN_KEYS.default_interest_rate ? normaliseRate(old) === value : old === value;
      if (same) continue;
      await settingsModel.setValue(client, { key, value, changedBy: actor.id });
      changes.push({ key, old, value });
    }
    if (changes.length === 0) {
      throw new AppError('Nothing changed.', 400, 'NO_CHANGE');
    }
    await logAudit(
      {
        userId: actor.id,
        action: 'change_loan_settings',
        module: 'settings',
        oldValues: Object.fromEntries(changes.map((c) => [c.key, c.old])),
        newValues: Object.fromEntries(changes.map((c) => [c.key, c.value])),
        reason: data.reason ? String(data.reason).trim() : null,
        ip,
      },
      client
    );
  });
  return getLoanSettings(actor);
}

module.exports.getLoanSettings = getLoanSettings;
module.exports.updateLoanSettings = updateLoanSettings;
