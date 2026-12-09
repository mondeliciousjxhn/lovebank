const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');
const { withTransaction } = require('../utils/transaction');
const { textOrEmpty, readPaging, withPagination } = require('../utils/queryReaders');
const applicationModel = require('../models/loanApplicationModel');
const loanModel = require('../models/loanModel');
const memberModel = require('../models/memberModel');
const loanService = require('./loanService');
const { logAudit } = require('./auditService');

// ---- reading ----

async function list(query, forcedMemberId = null) {
  const paging = readPaging(query);
  const filters = {
    memberId: forcedMemberId,
    status: applicationModel.STATUSES.includes(query.status) ? query.status : null,
    q: forcedMemberId ? '' : textOrEmpty(query.q),
  };
  const [{ rows, total }, waiting] = await Promise.all([
    applicationModel.list(filters, paging),
    forcedMemberId ? Promise.resolve(undefined) : applicationModel.countSubmitted(),
  ]);
  const result = { applications: rows, pagination: withPagination(total, paging) };
  if (waiting !== undefined) result.waiting = waiting;
  return result;
}

async function getOne(id) {
  const application = await applicationModel.findById(id);
  if (!application) throw new AppError('Application not found.', 404, 'NOT_FOUND');
  return { application };
}

// ---- a member's own applications (member id always comes from the login token) ----

async function submit(user, data, ip) {
  const id = await withTransaction(async (client) => {
    const member = await memberModel.findByUserId(user.id, client, { lock: true });
    if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
    if (member.status !== 'active') {
      throw new AppError('Only active members can apply for a loan.', 403, 'MEMBER_INACTIVE');
    }
    if (await applicationModel.hasOpen(client, member.id)) {
      throw new AppError(
        'You already have an application waiting for review. Withdraw it first if you want to change it.',
        409,
        'OPEN_APPLICATION_EXISTS'
      );
    }
    const { maxActive } = await loanService.getLoanDefaults(client);
    const unpaid = await loanModel.countUnpaidForMember(client, member.id);
    if (unpaid >= maxActive) {
      throw new AppError(
        `You already have ${unpaid} unpaid loan(s). The limit is ${maxActive}.`,
        409,
        'LOAN_LIMIT'
      );
    }
    const amountCents = toCents(data.amount);
    const termMonths = Number(data.term_months);
    loanService.assertTermFits(amountCents, termMonths);
    const purpose = String(data.purpose).trim();

    let applicationId;
    try {
      applicationId = await applicationModel.insert(client, {
        memberId: member.id, amount: fromCents(amountCents), termMonths, purpose,
      });
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError('You already have an application waiting for review.', 409, 'OPEN_APPLICATION_EXISTS');
      }
      throw err;
    }
    await logAudit(
      {
        userId: user.id,
        action: 'submit_loan_application',
        module: 'loan_applications',
        recordId: applicationId,
        newValues: {
          member_number: member.member_number,
          requested_amount: fromCents(amountCents),
          term_months: termMonths,
          purpose,
        },
        ip,
      },
      client
    );
    return applicationId;
  });
  return getOne(id);
}

async function withdraw(user, applicationId, ip) {
  await withTransaction(async (client) => {
    const member = await memberModel.findByUserId(user.id, client);
    if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
    const application = await applicationModel.lockById(client, applicationId);
    // Someone else's application looks exactly like a missing one.
    if (!application || String(application.member_id) !== String(member.id)) {
      throw new AppError('Application not found.', 404, 'NOT_FOUND');
    }
    if (application.status !== 'submitted') {
      throw new AppError('Only an application that is still waiting can be withdrawn.', 409, 'NOT_SUBMITTED');
    }
    await applicationModel.setWithdrawn(client, applicationId);
    await logAudit(
      {
        userId: user.id,
        action: 'withdraw_loan_application',
        module: 'loan_applications',
        recordId: applicationId,
        oldValues: { status: 'submitted' },
        newValues: { status: 'withdrawn' },
        ip,
      },
      client
    );
  });
  return getOne(applicationId);
}

// ---- staff review ----

async function lockSubmitted(client, applicationId) {
  const application = await applicationModel.lockById(client, applicationId);
  if (!application) throw new AppError('Application not found.', 404, 'NOT_FOUND');
  if (application.status !== 'submitted') {
    throw new AppError(`This application was already ${application.status}.`, 409, 'NOT_SUBMITTED');
  }
  return application;
}

// Approving creates a Pending loan (and releases it at once if "release now" is ticked).
// Everything happens in one transaction: if the release fails (e.g. not enough cash),
// nothing is saved and the application stays waiting.
async function approve(applicationId, data, actor, ip) {
  const result = await withTransaction(async (client) => {
    const application = await lockSubmitted(client, applicationId);
    const loanData = {
      member_id: application.member_id,
      principal: data.principal || application.requested_amount,
      term_months: data.term_months || application.term_months,
      interest_method: data.interest_method,
      interest_rate: data.interest_rate,
      loan_date: data.loan_date,
      remarks: data.remarks || `From application #${applicationId}: ${application.purpose}`.slice(0, 500),
    };
    const loanId = await loanService.createLoanTx(client, loanData, actor, ip, { applicationId });
    // With approval on, approving the application is also the approval of the loan.
    if (await loanService.approvalRequired(client)) {
      await loanService.approveTx(client, loanId, null, actor, ip, { fromApplication: applicationId });
    }
    const note = data.note ? String(data.note).trim() : null;
    await applicationModel.setReviewed(client, applicationId, {
      status: 'approved', reviewedBy: actor.id, note, loanId,
    });
    await logAudit(
      {
        userId: actor.id,
        action: 'approve_loan_application',
        module: 'loan_applications',
        recordId: applicationId,
        oldValues: {
          status: 'submitted',
          requested_amount: application.requested_amount,
          term_months: application.term_months,
        },
        newValues: {
          status: 'approved',
          loan_id: loanId,
          principal: fromCents(toCents(loanData.principal)),
          term_months: Number(loanData.term_months),
        },
        reason: note,
        ip,
      },
      client
    );
    if (data.release_now === true) {
      await loanService.releaseTx(client, loanId, data.release_date || loanData.loan_date, actor, ip);
    }
    return { loanId };
  });
  const { application } = await getOne(applicationId);
  return { application, loanId: result.loanId };
}

async function reject(applicationId, note, actor, ip) {
  await withTransaction(async (client) => {
    await lockSubmitted(client, applicationId);
    const reason = String(note).trim();
    await applicationModel.setReviewed(client, applicationId, {
      status: 'rejected', reviewedBy: actor.id, note: reason,
    });
    await logAudit(
      {
        userId: actor.id,
        action: 'reject_loan_application',
        module: 'loan_applications',
        recordId: applicationId,
        oldValues: { status: 'submitted' },
        newValues: { status: 'rejected' },
        reason,
        ip,
      },
      client
    );
  });
  return getOne(applicationId);
}

module.exports = { list, getOne, submit, withdraw, approve, reject };
