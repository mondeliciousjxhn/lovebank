const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const { withTransaction } = require('../utils/transaction');
const { readPaging, withPagination } = require('../utils/queryReaders');
const cashModel = require('../models/cashModel');
const cashEntryModel = require('../models/cashEntryModel');
const { logAudit } = require('./auditService');

// Cash balance from the ledger, plus the net amount per ledger type.
async function getSummary() {
  const [balance, totals] = await Promise.all([cashModel.balance(), cashEntryModel.ledgerTotals()]);
  const byType = {
    contribution_in: '0.00',
    loan_release_out: '0.00',
    loan_repayment_in: '0.00',
    manual_in: '0.00',
    manual_out: '0.00',
  };
  totals.forEach((t) => {
    byType[t.transaction_type] = fromCents(Math.abs(toCents(t.net)));
  });
  return { balance: fromCents(toCents(balance)), byType };
}

async function listEntries(query) {
  const paging = readPaging(query, 15);
  const { rows, total } = await cashEntryModel.list(paging);
  return { entries: rows, pagination: withPagination(total, paging) };
}

// Admin: opening balance, other income (in) or expenses (out). Cash out may not exceed the balance.
async function createEntry(data, actor, ip) {
  const id = await withTransaction(async (client) => {
    const today = await getToday(client);
    if (data.entry_date > today) {
      throw new AppError('The date cannot be in the future.', 400, 'FUTURE_DATE');
    }
    const amountCents = toCents(data.amount);
    const amount = fromCents(amountCents);
    if (data.direction === 'out') {
      await cashModel.lockForCashOut(client);
      const cashCents = toCents(await cashModel.balance(client));
      if (amountCents > cashCents) {
        throw new AppError(
          `Not enough cash. The cash balance is ${formatPeso(fromCents(cashCents))}.`,
          409,
          'INSUFFICIENT_CASH'
        );
      }
    }
    const reason = String(data.reason).trim();
    const entryId = await cashEntryModel.insert(client, {
      direction: data.direction, amount, entryDate: data.entry_date, reason, recordedBy: actor.id,
    });
    await cashModel.insert(client, {
      type: data.direction === 'in' ? 'manual_in' : 'manual_out',
      direction: data.direction,
      amount,
      date: data.entry_date,
      sourceTable: 'manual_cash_entries',
      sourceId: entryId,
      description: reason,
      recordedBy: actor.id,
    });
    await logAudit(
      {
        userId: actor.id,
        action: data.direction === 'in' ? 'manual_cash_in' : 'manual_cash_out',
        module: 'cash',
        recordId: entryId,
        newValues: { direction: data.direction, amount, entry_date: data.entry_date },
        reason,
        ip,
      },
      client
    );
    return entryId;
  });
  return { entry: await cashEntryModel.findById(id), summary: await getSummary() };
}

async function voidEntry(entryId, reason, actor, ip) {
  await withTransaction(async (client) => {
    const entry = await cashEntryModel.lockById(client, entryId);
    if (!entry) throw new AppError('Cash entry not found.', 404, 'NOT_FOUND');
    if (entry.is_void) throw new AppError('This entry has already been voided.', 409, 'ALREADY_VOID');
    const today = await getToday(client);
    await cashEntryModel.markVoid(client, entryId, { voidedBy: actor.id, reason });
    const original = await cashModel.findOriginal(client, 'manual_cash_entries', entryId);
    if (original) {
      await cashModel.insert(client, {
        type: original.transaction_type,
        direction: original.direction === 'in' ? 'out' : 'in',
        amount: original.amount,
        date: today,
        sourceTable: 'manual_cash_entries',
        sourceId: entryId,
        reversesId: original.id,
        description: `Void: ${reason}`,
        recordedBy: actor.id,
      });
    }
    await logAudit(
      {
        userId: actor.id,
        action: 'void_manual_cash_entry',
        module: 'cash',
        recordId: entryId,
        oldValues: { direction: entry.direction, amount: entry.amount, entry_date: entry.entry_date },
        newValues: { is_void: true },
        reason,
        ip,
      },
      client
    );
  });
  return { entry: await cashEntryModel.findById(entryId), summary: await getSummary() };
}

module.exports = { getSummary, listEntries, createEntry, voidEntry };
