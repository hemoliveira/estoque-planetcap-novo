const { neon } = require("@neondatabase/serverless");

let _sql = null;

function getSql() {
  if (!_sql) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL não configurada. Adicione em functions/.env");
    }
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql;
}

// Proxy que inicializa o cliente só na primeira chamada real
const sql = new Proxy(function () {}, {
  apply(_, thisArg, args) {
    return getSql()(...args);
  },
  get(_, prop) {
    return getSql()[prop];
  }
});

module.exports = { sql };
