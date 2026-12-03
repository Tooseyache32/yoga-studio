// Файловое хранилище на случай, когда PostgreSQL недоступен (например, на бесплатном хостинге).
// Поддерживает только те запросы, которые использует backend/server.js.
// Если задан DATABASE_URL, используется нормальный PostgreSQL из database.js.

const fs = require("fs");
const path = require("path");
const db = require("./database");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");

const TABLES = {
    users: ["id", "name", "email", "password_hash", "role", "created_at"],
    sessions: ["id", "user_id", "token_hash", "expires_at"],
    instructors: ["id", "name", "about"],
    categories: ["id", "name"],
    classes: ["id", "title", "description", "instructor_id", "category_id", "level", "duration_minutes", "image_name", "audio_name", "is_active"],
    schedule: ["id", "class_id", "starts_at", "places_total"],
    bookings: ["id", "user_id", "schedule_id", "status", "created_at"],
    progress: ["id", "user_id", "minutes", "note", "practiced_at"],
    mood_entries: ["id", "user_id", "mood", "note", "mood_date"]
};

let state = null;

function seedState() {
    const state = {};
    for (const name of Object.keys(TABLES)) state[name] = [];
    state.instructors = [
        { id: 1, name: "Анна Миронова", about: "Мягкая йога и дыхательные практики" },
        { id: 2, name: "Мария Белова", about: "Растяжка, баланс и осознанное движение" },
        { id: 3, name: "Екатерина Лебедева", about: "Медитация и расслабление" }
    ];
    state.categories = [
        { id: 1, name: "Йога" },
        { id: 2, name: "Медитация" },
        { id: 3, name: "Растяжка" }
    ];
    state.classes = [
        { id: 1, title: "Утренняя нежность", description: "Мягко пробуждаем тело и настраиваемся на день.", instructor_id: 1, category_id: 1, level: "Начальный", duration_minutes: 25, image_name: "uploads/yoga.jpg", audio_name: null, is_active: true },
        { id: 2, title: "Баланс внутри", description: "Практика устойчивости, дыхания и концентрации.", instructor_id: 2, category_id: 1, level: "Средний", duration_minutes: 40, image_name: "uploads/balance.jpg", audio_name: null, is_active: true },
        { id: 3, title: "Тихий вечер", description: "Спокойная медитация для завершения дня.", instructor_id: 3, category_id: 2, level: "Для всех", duration_minutes: 15, image_name: "uploads/meditation.jpg", audio_name: null, is_active: true },
        { id: 4, title: "Лёгкая растяжка", description: "Бережно снимаем напряжение и возвращаем подвижность.", instructor_id: 2, category_id: 3, level: "Начальный", duration_minutes: 30, image_name: "uploads/stretch.jpg", audio_name: null, is_active: true }
    ];
    const soon = (days) => new Date(Date.now() + days * 86400000).toISOString();
    state.schedule = [
        { id: 1, class_id: 1, starts_at: soon(1), places_total: 12 },
        { id: 2, class_id: 2, starts_at: soon(2), places_total: 10 },
        { id: 3, class_id: 3, starts_at: soon(3), places_total: 15 },
        { id: 4, class_id: 4, starts_at: soon(4), places_total: 12 }
    ];
    return state;
}

function load() {
    if (state) return state;
    const file = path.join(DATA_DIR, "db.json");
    try {
        state = JSON.parse(fs.readFileSync(file, "utf8"));
        for (const name of Object.keys(TABLES)) if (!Array.isArray(state[name])) state[name] = [];
    } catch (error) {
        state = seedState();
        save();
    }
    return state;
}

function save() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const file = path.join(DATA_DIR, "db.json");
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, file);
}

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const now = () => new Date().toISOString();
const stableId = (id) => (typeof id === "number" && Number.isFinite(id) ? id : Number(id));

function insert(table, row) {
    const s = load();
    const cols = TABLES[table];
    const id = s[table].reduce((max, r) => Math.max(max, r.id), 0) + 1;
    const created = {};
    for (const col of cols) created[col] = undefined;
    created.id = id;
    if (cols.includes("role")) created.role = "user";
    if (cols.includes("is_active")) created.is_active = true;
    if (cols.includes("status")) created.status = "active";
    if (cols.includes("created_at")) created.created_at = now();
    Object.assign(created, row);
    s[table].push(created);
    save();
    return created;
}

function lastInsertId(table) {
    return load()[table].reduce((max, r) => Math.max(max, r.id), 0);
}

function del(table, predicate) {
    const s = load();
    s[table] = s[table].filter((row) => !predicate(row));
    save();
}

function find(table, predicate) {
    return load()[table].find(predicate);
}

function all(table, predicate = () => true) {
    return load()[table].filter(predicate);
}

function joinClass(row) {
    const s = load();
    const instructor = s.instructors.find((x) => x.id === stableId(row.instructor_id));
    const category = s.categories.find((x) => x.id === stableId(row.category_id));
    return { ...row, instructor: instructor ? instructor.name : null, category: category ? category.name : null };
}

function bookedCount(scheduleId) {
    return all("bookings", (b) => b.schedule_id === stableId(scheduleId) && b.status === "active").length;
}

const name = (sql) => sql.replace(/\s+/g, " ").trim();

// Возвращает строки результата в формате pg ({ rows }).
async function run(sql, params = []) {
    const q = name(sql);
    const p = params;

    if (q === "CREATE TABLE IF NOT EXISTS mood_entries ( id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, mood SMALLINT NOT NULL CHECK (mood BETWEEN 1 AND 5), note VARCHAR(150), mood_date DATE NOT NULL DEFAULT CURRENT_DATE, UNIQUE(user_id, mood_date) )") {
        load();
        return { rows: [] };
    }

    if (q.startsWith("INSERT INTO users (name, email, password_hash, role)")) {
        insert("users", { name: p[0], email: p[1], password_hash: p[2], role: "admin" });
        return { rows: [] };
    }
    if (q.startsWith("UPDATE users SET role = 'admin' WHERE email")) {
        all("users", (u) => u.email === p[0]).forEach((u) => { u.role = "admin"; });
        save();
        return { rows: [] };
    }
    if (q.startsWith("INSERT INTO users")) {
        insert("users", { name: p[0], email: p[1], password_hash: p[2], role: "user" });
        return { rows: [] };
    }
    if (q.startsWith("SELECT id, name, email, password_hash, role FROM users WHERE email")) {
        return { rows: clone(all("users", (u) => u.email === p[0]).slice(0, 1)) };
    }
    if (q.startsWith("INSERT INTO sessions")) {
        insert("sessions", { user_id: stableId(p[0]), token_hash: p[1], expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
        return { rows: [] };
    }
    if (q.startsWith("DELETE FROM sessions WHERE token_hash")) {
        del("sessions", (row) => row.token_hash === p[0]);
        return { rows: [] };
    }
    if (q.includes("FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash")) {
        const s = load();
        const session = s.sessions.find((row) => row.token_hash === p[0] && new Date(row.expires_at) > new Date());
        if (!session) return { rows: [] };
        const user = s.users.find((u) => u.id === session.user_id);
        if (!user) return { rows: [] };
        return { rows: [{ id: user.id, name: user.name, email: user.email, role: user.role }] };
    }
    if (q.startsWith("SELECT c.id, c.title, c.description, c.level, c.duration_minutes, c.image_name, i.name AS instructor, cat.name AS category FROM classes")) {
        return { rows: clone(all("classes", (c) => c.is_active !== false).map(joinClass)) };
    }
    if (q.startsWith("SELECT s.id, s.starts_at, s.places_total, c.title, c.duration_minutes")) {
        const s = load();
        const rows = s.schedule
            .filter((row) => new Date(row.starts_at) >= new Date())
            .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
            .slice(0, 50)
            .map((row) => {
                const cls = s.classes.find((c) => c.id === stableId(row.class_id));
                const instructor = cls ? s.instructors.find((i) => i.id === stableId(cls.instructor_id)) : null;
                return { id: row.id, starts_at: row.starts_at, places_total: row.places_total, title: cls ? cls.title : null, duration_minutes: cls ? cls.duration_minutes : null, instructor: instructor ? instructor.name : null, booked: bookedCount(row.id) };
            });
        return { rows: clone(rows) };
    }
    if (q.startsWith("INSERT INTO bookings")) {
        const existing = find("bookings", (b) => b.user_id === stableId(p[0]) && b.schedule_id === stableId(p[1]));
        if (existing) {
            existing.status = "active";
        } else {
            insert("bookings", { user_id: stableId(p[0]), schedule_id: stableId(p[1]), status: "active" });
        }
        return { rows: [] };
    }
    if (q.startsWith("SELECT b.id, b.status, s.starts_at, c.title, i.name AS instructor FROM bookings")) {
        const s = load();
        const rows = s.bookings
            .filter((b) => b.user_id === stableId(p[0]))
            .map((b) => {
                const sc = s.schedule.find((x) => x.id === b.schedule_id);
                const cls = sc ? s.classes.find((c) => c.id === stableId(sc.class_id)) : null;
                const instructor = cls ? s.instructors.find((i) => i.id === stableId(cls.instructor_id)) : null;
                return sc && cls ? { id: b.id, status: b.status, starts_at: sc.starts_at, title: cls.title, instructor: instructor ? instructor.name : null } : null;
            })
            .filter(Boolean)
            .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
        return { rows: clone(rows) };
    }
    if (q.includes("SELECT s.id, s.places_total, (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id=s.id AND b.status='active') AS booked FROM schedule s WHERE s.id=$1")) {
        const row = find("schedule", (x) => x.id === stableId(p[0]) && new Date(x.starts_at) > new Date());
        if (!row) return { rows: [] };
        return { rows: [{ id: row.id, places_total: row.places_total, booked: bookedCount(row.id) }] };
    }
    if (q.startsWith("INSERT INTO progress")) {
        insert("progress", { user_id: stableId(p[0]), minutes: Number(p[1]), note: p[2] });
        return { rows: [] };
    }
    if (q.startsWith("SELECT minutes, note, practiced_at FROM progress")) {
        const rows = all("progress", (b) => b.user_id === stableId(p[0])).sort((a, b) => new Date(b.practiced_at) - new Date(a.practiced_at));
        return { rows: clone(rows) };
    }
    if (q.startsWith("INSERT INTO mood_entries")) {
        const s = load();
        const existing = s.mood_entries.find((m) => m.user_id === stableId(p[0]) && m.mood_date === p[3]);
        if (existing) {
            existing.mood = Number(p[1]);
            existing.note = p[2];
            save();
        } else {
            insert("mood_entries", { user_id: stableId(p[0]), mood: Number(p[1]), note: p[2], mood_date: p[3] });
        }
        return { rows: [] };
    }
    if (q.startsWith("SELECT mood, note, mood_date FROM mood_entries")) {
        const rows = all("mood_entries", (m) => m.user_id === stableId(p[0])).sort((a, b) => String(b.mood_date).localeCompare(String(a.mood_date)));
        return { rows: clone(rows) };
    }
    if (q.startsWith("SELECT id, name, email, role, created_at FROM users")) {
        return { rows: clone(load().users) };
    }
    if (q.startsWith("SELECT b.id, u.name, u.email, c.title, s.starts_at, b.status FROM bookings")) {
        const s = load();
        const rows = s.bookings.map((b) => {
            const u = s.users.find((x) => x.id === b.user_id);
            const sc = s.schedule.find((x) => x.id === b.schedule_id);
            const cls = sc ? s.classes.find((c) => c.id === stableId(sc.class_id)) : null;
            if (!u || !sc || !cls) return null;
            return { id: b.id, name: u.name, email: u.email, title: cls.title, starts_at: sc.starts_at, status: b.status };
        }).filter(Boolean).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
        return { rows: clone(rows) };
    }
    if (q.startsWith("INSERT INTO classes")) {
        const row = insert("classes", {
            title: p[0], description: p[1], instructor_id: stableId(p[2]), category_id: stableId(p[3]),
            level: p[4], duration_minutes: Number(p[5]), image_name: p[6], audio_name: p[7], is_active: true
        });
        return { rows: [{ id: row.id }] };
    }
    if (q.startsWith("DELETE FROM classes WHERE id")) {
        const id = stableId(p[0]);
        const s = load();
        const cls = s.classes.find((c) => c.id === id);
        if (!cls) return { rows: [] };
        const scheduleIds = s.schedule.filter((x) => x.class_id === id).map((x) => x.id);
        s.bookings = s.bookings.filter((b) => !scheduleIds.includes(b.schedule_id));
        s.schedule = s.schedule.filter((x) => x.class_id !== id);
        s.classes = s.classes.filter((c) => c.id !== id);
        save();
        return { rows: [{ image_name: cls.image_name, audio_name: cls.audio_name }] };
    }
    if (q.startsWith("SELECT id, title FROM classes")) {
        return { rows: clone(load().classes.map((c) => ({ id: c.id, title: c.title }))) };
    }
    if (q.startsWith("SELECT s.id, s.class_id, s.starts_at, s.places_total")) {
        const s = load();
        const rows = s.schedule.map((row) => {
            const cls = s.classes.find((c) => c.id === stableId(row.class_id));
            return { id: row.id, class_id: row.class_id, starts_at: row.starts_at, places_total: row.places_total, title: cls ? cls.title : null, booked: bookedCount(row.id) };
        }).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
        return { rows: clone(rows) };
    }
    if (q.startsWith("INSERT INTO schedule")) {
        insert("schedule", { class_id: stableId(p[0]), starts_at: typeof p[1] === "string" ? p[1] : new Date(p[1]).toISOString(), places_total: Number(p[2]) });
        return { rows: [] };
    }
    if (q.startsWith("UPDATE schedule SET")) {
        const row = find("schedule", (x) => x.id === stableId(p[3]));
        if (!row) return { rows: [] };
        row.class_id = stableId(p[0]);
        row.starts_at = typeof p[1] === "string" ? p[1] : new Date(p[1]).toISOString();
        row.places_total = Number(p[2]);
        save();
        return { rows: [{ id: row.id }] };
    }
    if (q.startsWith("DELETE FROM schedule WHERE id")) {
        const id = stableId(p[0]);
        const s = load();
        if (!s.schedule.some((x) => x.id === id)) return { rows: [] };
        s.bookings = s.bookings.filter((b) => b.schedule_id !== id);
        s.schedule = s.schedule.filter((x) => x.id !== id);
        save();
        return { rows: [{ id }] };
    }
    if (q.startsWith("SELECT id, name FROM instructors")) {
        return { rows: clone(load().instructors.map((i) => ({ id: i.id, name: i.name }))) };
    }
    if (q.startsWith("SELECT id, name FROM categories")) {
        return { rows: clone(load().categories.map((c) => ({ id: c.id, name: c.name }))) };
    }

    throw new Error("Запрос не поддерживается файловым хранилищем: " + q);
}

module.exports = { run };
