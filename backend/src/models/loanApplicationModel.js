const { pool } = require('../config/db');
const { escapeLike, createFilter } = require('../utils/sql');

const run = (client) => client || pool;

const SELECT_FIELDS = `
  a.id, a.member_id, a.requested_amount, a.term_months, a.purpose, a.status,
  a.reviewed_at, a.review_note, a.loan_id, a.created_at, a.updated_at,
  ru.username AS reviewed_by_username,
  l.loan_reference, l.status AS loan_status,
  m.member_number, m.first_name, m.middle_name, m.last_name, m.status AS member_status
`;

const FROM = `
  FROM loan_applications a
  JOIN members m ON m.id = a.member_id
  LEFT JOIN users ru ON ru.id = a.reviewed_by
  LEFT JOIN loans l ON l.id = a.loan_id
`;

const STATUSES = ['submitted', 'approved', 'rejected', 'withdrawn'];

function applicationFilter(f) {
  const filter = createFilter();
  if (f.memberId) filter.add('a.member_id = ?', f.memberId);
  if (f.status) filter.add('a.status = ?', f.status);
  let where = filter.where();
  if (f.q) {
    filter.params.push(`%${escapeLike(f.q)}%`);
    const n = filter.params.length;
    const cond = `(m.member_number ILIKE $${n}
      OR CONCAT_WS(' ', m.first_name, m.middle_name, m.last_name) ILIKE $${n}
      OR CONCAT_WS(' ', m.last_name, m.first_name) ILIKE $${n})`;
    where = where ? `${where} AND ${cond}` : `WHERE ${cond}`;
  }
  return { where, params: filter.params };
}

async function list(filters, { page, limit }) {
  const { where, params } = applicationFilter(filters);
  const count = await pool.query(`SELECT COUNT(*)::int AS total ${FROM} ${where}`, params);
  const dataParams = [...params, limit, (page - 1) * limit];
  const { rows } = await pool.query(
    `SELECT ${SELECT_FIELDS} ${FROM} ${where}
     ORDER BY (a.status = 'submitted') DESC, a.created_at DESC, a.id DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );
  return { rows, total: count.rows[0].total };
}

async function countSubmitted() {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM loan_applications WHERE status = 'submitted'"
  );
  return rows[0].n;
}

async function findById(id, client) {
  const { rows } = await run(client).query(`SELECT ${SELECT_FIELDS} ${FROM} WHERE a.id = $1`, [id]);
  return rows[0] || null;
}

async function lockById(client, id) {
  const { rows } = await client.query('SELECT * FROM loan_applications WHERE id = $1 FOR UPDATE', [id]);
  return rows[0] || null;
}

async function insert(client, a) {
  const { rows } = await client.query(
    `INSERT INTO loan_applications (member_id, requested_amount, term_months, purpose)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [a.memberId, a.amount, a.termMonths, a.purpose]
  );
  return rows[0].id;
}

async function hasOpen(client, memberId) {
  const { rows } = await client.query(
    "SELECT 1 FROM loan_applications WHERE member_id = $1 AND status = 'submitted' LIMIT 1",
    [memberId]
  );
  return rows.length > 0;
}

async function setReviewed(client, id, { status, reviewedBy, note, loanId = null }) {
  await client.query(
    `UPDATE loan_applications
        SET status = $1, reviewed_by = $2, reviewed_at = NOW(), review_note = $3, loan_id = $4
      WHERE id = $5`,
    [status, reviewedBy, note, loanId, id]
  );
}

async function setWithdrawn(client, id) {
  await client.query("UPDATE loan_applications SET status = 'withdrawn' WHERE id = $1", [id]);
}

module.exports = {
  STATUSES,
  list,
  countSubmitted,
  findById,
  lockById,
  insert,
  hasOpen,
  setReviewed,
  setWithdrawn,
};
