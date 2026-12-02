// Если задан DATABASE_URL, работаем с PostgreSQL (локально или на хостинге).
// Если переменной нет (например, бесплатный хостинг без БД), используем файловое хранилище.
const usePostgres = Boolean(process.env.DATABASE_URL);

let db;

if (usePostgres) {
    const { Pool } = require("pg");
    db = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false }
    });
} else {
    const memoryStore = require("./memory-store");
    console.log("DATABASE_URL не задан — используется файловое хранилище backend/data/db.json");
    db = {
        query: (sql, params) => memoryStore.run(sql, params || [])
    };
}

module.exports = db;
