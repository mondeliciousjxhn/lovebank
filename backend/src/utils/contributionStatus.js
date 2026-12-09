// The one place that decides a contribution's status.
//   Paid            - the full expected amount has been received
//   Partial         - something was received, but less than expected
//   No Contribution - nothing received, and the cutoff has passed (or a moderator marked it)
//   Pending         - nothing received yet, and the cutoff has not passed
function deriveStatus({ expectedCents, paidCents, cutoffDate, today, markedNoContribution }) {
  if (paidCents > 0 && paidCents >= expectedCents) return 'paid';
  if (paidCents > 0) return 'partial';
  if (markedNoContribution || cutoffDate < today) return 'no_contribution';
  return 'pending';
}

module.exports = { deriveStatus };
