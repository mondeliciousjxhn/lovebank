// Escape the special LIKE characters so searching for "%" or "_" matches literally.
const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

// Builds a "WHERE ..." clause with numbered parameters ($1, $2, ...).
function createFilter() {
  const conditions = [];
  const params = [];
  return {
    add(sqlWithQuestionMark, value) {
      params.push(value);
      conditions.push(sqlWithQuestionMark.replace(/\?/g, `$${params.length}`));
    },
    params,
    where() {
      return conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    },
  };
}

module.exports = { escapeLike, createFilter };
