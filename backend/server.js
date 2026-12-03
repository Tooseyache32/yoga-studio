const express = require("express");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const fs = require("fs");
const db = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "..")));
// Стартовые занятия ссылаются на images/uploads/<имя>, но их фото лежат в images/.
app.get("/images/uploads/:file", (req, res, next) => {
    const file = path.join(__dirname, "..", "images", path.basename(req.params.file));
    fs.access(file, (err) => (err ? next() : res.sendFile(file)));
});

const uploadDir = path.join(__dirname, "..", "images", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (req, file, callback) => callback(null, uploadDir),
    filename: (req, file, callback) => {
        const ext = path.extname(file.originalname).toLowerCase();
        callback(null, Date.now() + "-" + crypto.randomBytes(6).toString("hex") + ext);
    }
});

const uploadMedia = multer({
    storage, 
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (req, file, callback) => {
        const allowedImages = ["image/jpeg", "image/png", "image/webp", "image/gif"];
        const allowedAudio = ["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp3"];
        if (allowedImages.includes(file.mimetype) || allowedAudio.includes(file.mimetype)) {
            return callback(null, true);
        }
        callback(new Error("Можно загружать только картинки или аудио."));
    }
});

const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: { message: "Слишком много попыток. Попробуйте позже." }
});

function makeToken() { return crypto.randomBytes(32).toString("hex"); }
function hashToken(token) { return crypto.createHash("sha256").update(token).digest("hex"); }
function getToken(req) {
    const header = req.headers.authorization || "";
    return header.startsWith("Bearer ") ? header.slice(7) : "";
}

async function auth(req, res, next) {
    try {
        const token = getToken(req);
        if (!token) return res.status(401).json({ message: "Войдите в аккаунт." });
        const result = await db.query(
            `SELECT users.id, users.name, users.email, users.role
             FROM sessions JOIN users ON users.id = sessions.user_id
             WHERE sessions.token_hash = $1 AND sessions.expires_at > NOW()`,
            [hashToken(token)]
        );
        if (!result.rows.length) return res.status(401).json({ message: "Сессия завершена. Войдите снова." });
        req.user = result.rows[0];
        next();
    } catch (error) {
        res.status(500).json({ message: "Ошибка сервера." });
    }
}

function adminOnly(req, res, next) {
    if (req.user.role !== "admin") return res.status(403).json({ message: "Недостаточно прав." });
    next();
}

app.post("/api/register", loginLimit, async (req, res) => {
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        if (name.length < 2 || name.length > 60 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
            return res.status(400).json({ message: "Проверьте имя, почту и пароль (минимум 8 символов)." });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        await db.query("INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)", [name, email, passwordHash]);
        res.json({ message: "Регистрация прошла успешно. Теперь войдите." });
    } catch (error) {
        if (error.code === "23505") return res.status(409).json({ message: "Такая почта уже зарегистрирована." });
        res.status(500).json({ message: "Не удалось создать аккаунт." });
    }
});

app.post("/api/login", loginLimit, async (req, res) => {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const result = await db.query("SELECT id, name, email, password_hash, role FROM users WHERE email = $1", [email]);
        if (!result.rows.length || !(await bcrypt.compare(password, result.rows[0].password_hash))) {
            return res.status(401).json({ message: "Неверная почта или пароль." });
        }
        const user = result.rows[0];
        const token = makeToken();
        await db.query(
            "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '7 days')",
            [user.id, hashToken(token)]
        );
        res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    } catch (error) {
        res.status(500).json({ message: "Ошибка входа." });
    }
});

app.post("/api/logout", auth, async (req, res) => {
    await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(getToken(req))]);
    res.json({ message: "Вы вышли из аккаунта." });
});

app.get("/api/me", auth, (req, res) => res.json(req.user));

app.get("/api/classes", async (req, res) => {
    try {
        const result = await db.query(
            `SELECT c.id, c.title, c.description, c.level, c.duration_minutes,
                    c.image_name, i.name AS instructor, cat.name AS category
             FROM classes c
             JOIN instructors i ON i.id = c.instructor_id
             JOIN categories cat ON cat.id = c.category_id
             WHERE c.is_active = TRUE ORDER BY c.id`
        );
        res.json(result.rows);
    } catch (error) { res.status(500).json({ message: "Не удалось загрузить занятия." }); }
});

app.get("/api/schedule", async (req, res) => {
    try {
        const result = await db.query(
            `SELECT s.id, s.starts_at, s.places_total, c.title, c.duration_minutes,
                    i.name AS instructor,
                    (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id = s.id AND b.status = 'active') AS booked
             FROM schedule s JOIN classes c ON c.id = s.class_id
             JOIN instructors i ON i.id = c.instructor_id
             WHERE s.starts_at >= NOW() ORDER BY s.starts_at LIMIT 50`
        );
        res.json(result.rows);
    } catch (error) { res.status(500).json({ message: "Не удалось загрузить расписание." }); }
});

app.post("/api/bookings", auth, async (req, res) => {
    try {
        const scheduleId = Number(req.body.schedule_id);
        if (!Number.isInteger(scheduleId) || scheduleId < 1) return res.status(400).json({ message: "Выберите занятие." });
        const slot = await db.query(
            `SELECT s.id, s.places_total,
             (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id=s.id AND b.status='active') AS booked
             FROM schedule s WHERE s.id=$1 AND s.starts_at > NOW()`, [scheduleId]
        );
        if (!slot.rows.length) return res.status(404).json({ message: "Занятие не найдено." });
        if (Number(slot.rows[0].booked) >= slot.rows[0].places_total) return res.status(409).json({ message: "Свободных мест больше нет." });
        await db.query(
            "INSERT INTO bookings (user_id, schedule_id) VALUES ($1, $2) ON CONFLICT (user_id, schedule_id) DO UPDATE SET status='active'",
            [req.user.id, scheduleId]
        );
        res.json({ message: "Вы записаны на занятие!" });
    } catch (error) { res.status(500).json({ message: "Не удалось записаться." }); }
});

app.get("/api/my-bookings", auth, async (req, res) => {
    const result = await db.query(
        `SELECT b.id, b.status, s.starts_at, c.title, i.name AS instructor
         FROM bookings b JOIN schedule s ON s.id=b.schedule_id
         JOIN classes c ON c.id=s.class_id JOIN instructors i ON i.id=c.instructor_id
         WHERE b.user_id=$1 ORDER BY s.starts_at`, [req.user.id]
    );
    res.json(result.rows);
});

app.post("/api/progress", auth, async (req, res) => {
    try {
        const minutes = Number(req.body.minutes);
        const note = String(req.body.note || "").trim().slice(0, 250);

        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
            return res.status(400).json({ message: "Укажите минуты от 1 до 600." });
        }

        await db.query(
            "INSERT INTO progress (user_id, minutes, note) VALUES ($1, $2, $3)", 
            [req.user.id, minutes, note]
        );
        res.json({ message: "Практика добавлена в ваш прогресс." });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Ошибка сервера." });
    }
});

app.get("/api/progress", auth, async (req, res) => {
    try {
        const result = await db.query(
            "SELECT minutes, note, practiced_at FROM progress WHERE user_id=$1 ORDER BY practiced_at DESC LIMIT 30",
            [req.user.id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Ошибка сервера." });
    }
});

// Отдельная таблица для ежедневных отметок настроения. Старые таблицы не изменяются.
app.post("/api/mood", auth, async (req, res) => {
    try {
        const mood = Number(req.body.mood);
        const note = String(req.body.note || "").trim().slice(0, 150);
        if (!Number.isInteger(mood) || mood < 1 || mood > 5) {
            return res.status(400).json({ message: "Выберите настроение от 1 до 5." });
        }
        await db.query(
            `INSERT INTO mood_entries (user_id, mood, note, mood_date)
             VALUES ($1, $2, $3, CURRENT_DATE)
             ON CONFLICT (user_id, mood_date) DO UPDATE SET mood=EXCLUDED.mood, note=EXCLUDED.note`,
            [req.user.id, mood, note]
        );
        res.json({ message: "Настроение за сегодня сохранено." });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Не удалось сохранить настроение." });
    }
});

app.get("/api/mood", auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT mood, note, mood_date FROM mood_entries
             WHERE user_id=$1 ORDER BY mood_date DESC LIMIT 30`, [req.user.id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Не удалось загрузить историю настроения." });
    }
});

app.get("/api/admin/users", auth, adminOnly, async (req, res) => {
    const result = await db.query("SELECT id, name, email, role, created_at FROM users ORDER BY id");
    res.json(result.rows);
});

app.get("/api/admin/bookings", auth, adminOnly, async (req, res) => {
    const result = await db.query(
        `SELECT b.id, u.name, u.email, c.title, s.starts_at, b.status
         FROM bookings b JOIN users u ON u.id=b.user_id
         JOIN schedule s ON s.id=b.schedule_id JOIN classes c ON c.id=s.class_id
         ORDER BY s.starts_at DESC`
    );
    res.json(result.rows);
});

app.post("/api/admin/classes", auth, adminOnly, uploadMedia.fields([{ name: "photo", maxCount: 1 }, { name: "audio", maxCount: 1 }]), async (req, res) => {
    try {
        const title = String(req.body.title || "").trim().slice(0, 100);
        const description = String(req.body.description || "").trim().slice(0, 500);
        const instructor = Number(req.body.instructor_id);
        const category = Number(req.body.category_id);
        const level = String(req.body.level || "Начальный");
        const duration = Number(req.body.duration_minutes || 30);
        
        const photoFile = req.files && req.files["photo"] ? req.files["photo"][0] : null;
        const audioFile = req.files && req.files["audio"] ? req.files["audio"][0] : null;

        if (!title || !Number.isInteger(instructor) || !Number.isInteger(category) || !Number.isInteger(duration) || duration < 5 || duration > 180) {
            if (photoFile) fs.unlink(photoFile.path, () => {});
            if (audioFile) fs.unlink(audioFile.path, () => {});
            return res.status(400).json({ message: "Проверьте название, тренера, категорию и длительность занятия." });
        }

        await db.query(
            "INSERT INTO classes (title, description, instructor_id, category_id, level, duration_minutes, image_name, audio_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
            [
                title, description, instructor, category, level, duration, 
                photoFile ? "uploads/" + photoFile.filename : null,
                audioFile ? "uploads/" + audioFile.filename : null
            ]
        );
        res.json({ message: "Занятие и медиафайлы успешно добавлены." });
    } catch (error) {
        if (req.files && req.files["photo"]) fs.unlink(req.files["photo"][0].path, () => {});
        if (req.files && req.files["audio"]) fs.unlink(req.files["audio"][0].path, () => {});
        console.error(error);
        res.status(500).json({ message: "Не удалось добавить занятие." });
    }
});

app.delete("/api/admin/classes/:id", auth, adminOnly, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "Некорректный номер занятия." });
        
        const result = await db.query("DELETE FROM classes WHERE id=$1 RETURNING image_name", [id]);
        
        if (!result.rows.length) return res.status(404).json({ message: "Занятие не найдено." });
        
        if (result.rows[0].image_name) {
            const filePath = path.join(uploadDir, path.basename(result.rows[0].image_name));
            fs.unlink(filePath, () => {});
        }
        
        res.json({ message: "Занятие удалено." });
    } catch (error) { 
        console.error(error); 
        res.status(500).json({ message: "Не удалось удалить занятие." }); 
    }
});

app.get("/api/admin/classes", auth, adminOnly, async (req, res) => {
    const result = await db.query("SELECT id, title FROM classes WHERE is_active=TRUE ORDER BY title");
    res.json(result.rows);
});

app.get("/api/admin/schedule", auth, adminOnly, async (req, res) => {
    const result = await db.query(
        `SELECT s.id, s.class_id, s.starts_at, s.places_total, c.title,
         (SELECT COUNT(*) FROM bookings b WHERE b.schedule_id=s.id AND b.status='active') AS booked
         FROM schedule s JOIN classes c ON c.id=s.class_id ORDER BY s.starts_at DESC LIMIT 200`
    );
    res.json(result.rows);
});

app.post("/api/admin/schedule", auth, adminOnly, async (req, res) => {
    try {
        const classId = Number(req.body.class_id);
        const startsAt = String(req.body.starts_at || "");
        const places = Number(req.body.places_total);
        const date = new Date(startsAt);
        
        if (!Number.isInteger(classId) || classId < 1 || !startsAt || Number.isNaN(date.getTime()) || !Number.isInteger(places) || places < 1 || places > 100) {
            return res.status(400).json({ message: "Проверьте занятие, дату, время и количество мест." });
        }
        
        await db.query("INSERT INTO schedule (class_id, starts_at, places_total) VALUES ($1,$2,$3)", [classId, date, places]);
        res.json({ message: "Занятие добавлено в расписание." });
    } catch (error) { 
        console.error(error); 
        res.status(500).json({ message: "Не удалось добавить запись расписания." }); 
    }
});

app.put("/api/admin/schedule/:id", auth, adminOnly, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const classId = Number(req.body.class_id);
        const startsAt = String(req.body.starts_at || "");
        const places = Number(req.body.places_total);
        const date = new Date(startsAt);
        
        if (!Number.isInteger(id) || id < 1 || !Number.isInteger(classId) || classId < 1 || Number.isNaN(date.getTime()) || !Number.isInteger(places) || places < 1 || places > 100) {
            return res.status(400).json({ message: "Проверьте данные расписания." });
        }
        
        const result = await db.query("UPDATE schedule SET class_id=$1, starts_at=$2, places_total=$3 WHERE id=$4 RETURNING id", [classId, date, places, id]);
        
        if (!result.rows.length) return res.status(404).json({ message: "Запись расписания не найдена." });
        res.json({ message: "Расписание обновлено." });
    } catch (error) { 
        console.error(error); 
        res.status(500).json({ message: "Не удалось изменить расписание." }); 
    }
});

app.delete("/api/admin/schedule/:id", auth, adminOnly, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "Некорректный номер записи." });
        
        const result = await db.query("DELETE FROM schedule WHERE id=$1 RETURNING id", [id]);
        
        if (!result.rows.length) return res.status(404).json({ message: "Запись не найдена." });
        res.json({ message: "Запись расписания удалена." });
    } catch (error) { 
        console.error(error); 
        res.status(500).json({ message: "Не удалось удалить запись." }); 
    }
});

app.get("/api/admin/meta", auth, adminOnly, async (req, res) => {
    const [instructors, categories] = await Promise.all([
        db.query("SELECT id, name FROM instructors ORDER BY name"),
        db.query("SELECT id, name FROM categories ORDER BY name")
    ]);
    res.json({ instructors: instructors.rows, categories: categories.rows });
});

app.use((req, res) => {
    if (req.path.startsWith("/api/")) return res.status(404).json({ message: "Страница не найдена." });
    res.status(404).sendFile(path.join(__dirname, "..", "404.html"));
});

app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ message: "Файл слишком большой." });
    }
    if (error.message && error.message.startsWith("Можно загружать")) {
        return res.status(400).json({ message: error.message });
    }
    console.error(error);
    res.status(500).send("<h1>500</h1><p>Что-то пошло не так. Попробуйте позже.</p><a href='/'>На главную</a>");
});

// Создаёт администратора из ADMIN_EMAIL / ADMIN_PASSWORD (ADMIN_NAME необязательно).
// Если пользователь с такой почтой уже есть, ему выдаётся роль admin; пароль не меняется.
async function ensureAdmin() {
    const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD || "");
    if (!email || !password) return;
    if (password.length < 8) {
        console.warn("ADMIN_PASSWORD короче 8 символов — администратор не создан.");
        return;
    }
    const existing = await db.query("SELECT id, name, email, password_hash, role FROM users WHERE email = $1", [email]);
    if (existing.rows.length) {
        if (existing.rows[0].role !== "admin") await db.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
    } else {
        const hash = await bcrypt.hash(password, 12);
        await db.query("INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')",
            [process.env.ADMIN_NAME || "Администратор", email, hash]);
    }
    console.log("Администратор готов:", email);
}

async function startServer() {
    try {
        await db.query(`CREATE TABLE IF NOT EXISTS mood_entries (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            mood SMALLINT NOT NULL CHECK (mood BETWEEN 1 AND 5),
            note VARCHAR(150),
            mood_date DATE NOT NULL DEFAULT CURRENT_DATE,
            UNIQUE(user_id, mood_date)
        )`);
        await ensureAdmin();
        app.listen(PORT, () => console.log(`Сайт запущен: http://localhost:${PORT}`));
    } catch (error) {
        console.error("Не удалось подготовить таблицу настроения:", error);
        process.exit(1);
    }
}

startServer();