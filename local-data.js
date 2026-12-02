// Локальный слой данных для статического хостинга (Surge).
// Works без сервера: данные лежат в localStorage, фото занятий — в images/uploads.
(function () {
    const STORAGE_KEY = "yogaLocalData";
    const today = () => new Date().toISOString().slice(0, 10);
    const soon = (days) => new Date(Date.now() + days * 86400000).toISOString();

    function freshData() {
        return {
            users: [{ id: 1, name: "Администратор", email: "admin@example.com", password: "admin12345", role: "admin", created_at: new Date().toISOString() }],
            instructors: [
                { id: 1, name: "Анна Миронова" },
                { id: 2, name: "Мария Белова" },
                { id: 3, name: "Екатерина Лебедева" }
            ],
            categories: [{ id: 1, name: "Йога" }, { id: 2, name: "Медитация" }, { id: 3, name: "Растяжка" }],
            classes: [
                { id: 1, title: "Утренняя нежность", description: "Мягко пробуждаем тело и настраиваемся на день.", instructor_id: 1, category_id: 1, level: "Начальный", duration_minutes: 25, image_name: "uploads/yoga.jpg", is_active: true },
                { id: 2, title: "Баланс внутри", description: "Практика устойчивости, дыхания и концентрации.", instructor_id: 2, category_id: 1, level: "Средний", duration_minutes: 40, image_name: "uploads/balance.jpg", is_active: true },
                { id: 3, title: "Тихий вечер", description: "Спокойная медитация для завершения дня.", instructor_id: 3, category_id: 2, level: "Для всех", duration_minutes: 15, image_name: "uploads/meditation.jpg", is_active: true },
                { id: 4, title: "Лёгкая растяжка", description: "Бережно снимаем напряжение и возвращаем подвижность.", instructor_id: 2, category_id: 3, level: "Начальный", duration_minutes: 30, image_name: "uploads/stretch.jpg", is_active: true }
            ],
            schedule: [
                { id: 1, class_id: 1, starts_at: soon(1), places_total: 12 },
                { id: 2, class_id: 2, starts_at: soon(2), places_total: 10 },
                { id: 3, class_id: 3, starts_at: soon(3), places_total: 15 },
                { id: 4, class_id: 4, starts_at: soon(4), places_total: 12 }
            ],
            bookings: [],
            progress: [],
            mood_entries: [],
            sessions: []
        };
    }

    function load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const data = JSON.parse(raw);
                const base = freshData();
                for (const key of Object.keys(base)) if (!Array.isArray(data[key])) data[key] = base[key];
                return data;
            }
        } catch (e) {}
        const data = freshData();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return data;
    }

    function save(data) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
    }

    const nextId = (rows) => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    const nameOf = (data, table, id) => (data[table].find((x) => x.id === Number(id)) || {}).name || "";
    const bookedCount = (data, sid) => data.bookings.filter((b) => b.schedule_id === sid && b.status === "active").length;
    const currentUser = (data) => {
        const t = localStorage.getItem("yogaToken");
        if (!t) return null;
        const s = data.sessions.find((x) => x.token === t && new Date(x.expires_at) > new Date());
        return s ? data.users.find((u) => u.id === s.user_id) : null;
    };

    function localRequest(url, options = {}) {
        const data = load();
        const method = (options.method || "GET").toUpperCase();
        const body = options.body && typeof options.body === "string" ? JSON.parse(options.body) : {};
        const user = currentUser(data);
        const auth = () => { if (!user) throw new Error("Войдите в аккаунт."); return user; };
        const admin = () => { const u = auth(); if (u.role !== "admin") throw new Error("Недостаточно прав."); return u; };

        if (url === "/register" && method === "POST") {
            const name = String(body.name || "").trim();
            const email = String(body.email || "").trim().toLowerCase();
            const password = String(body.password || "");
            if (name.length < 2 || name.length > 60 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) throw new Error("Проверьте имя, почту и пароль (минимум 8 символов).");
            if (data.users.some((u) => u.email === email)) throw new Error("Такая почта уже зарегистрирована.");
            data.users.push({ id: nextId(data.users), name, email, password, role: "user", created_at: new Date().toISOString() });
            save(data);
            return { message: "Регистрация прошла успешно. Теперь войдите." };
        }
        if (url === "/login" && method === "POST") {
            const email = String(body.email || "").trim().toLowerCase();
            const password = String(body.password || "");
            const found = data.users.find((u) => u.email === email && u.password === password);
            if (!found) throw new Error("Неверная почта или пароль.");
            const t = "local-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
            data.sessions.push({ token: t, user_id: found.id, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
            save(data);
            return { token: t, user: { id: found.id, name: found.name, email: found.email, role: found.role } };
        }
        if (url === "/logout" && method === "POST") {
            data.sessions = data.sessions.filter((s) => s.token !== localStorage.getItem("yogaToken"));
            save(data);
            return { message: "Вы вышли из аккаунта." };
        }
        if (url === "/me") { const u = auth(); return { id: u.id, name: u.name, email: u.email, role: u.role }; }

        if (url === "/classes") {
            return data.classes.filter((c) => c.is_active !== false).map((c) => ({ ...c, instructor: nameOf(data, "instructors", c.instructor_id), category: nameOf(data, "categories", c.category_id) }));
        }
        if (url === "/schedule") {
            const mine = {}; data.bookings.forEach((b) => { if (user && b.user_id === user.id && b.status === "active") mine[b.schedule_id] = true; });
            return data.schedule.filter((s) => new Date(s.starts_at) >= new Date()).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)).slice(0, 50).map((s) => {
                const c = data.classes.find((x) => x.id === s.class_id) || {};
                return { id: s.id, starts_at: s.starts_at, places_total: s.places_total, title: c.title, duration_minutes: c.duration_minutes, instructor: nameOf(data, "instructors", c.instructor_id), booked: bookedCount(data, s.id), my_booking: mine[s.id] || null };
            });
        }
        if (url === "/my-bookings") {
            const u = auth();
            return data.bookings.filter((b) => b.user_id === u.id && b.status === "active").map((b) => {
                const s = data.schedule.find((x) => x.id === b.schedule_id); if (!s) return null;
                const c = data.classes.find((x) => x.id === s.class_id) || {};
                return { id: b.id, status: b.status, starts_at: s.starts_at, title: c.title, instructor: nameOf(data, "instructors", c.instructor_id) };
            }).filter(Boolean).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
        }
        if (url === "/bookings" && method === "POST") {
            const u = auth(); const sid = Number(body.schedule_id);
            const slot = data.schedule.find((s) => s.id === sid && new Date(s.starts_at) > new Date());
            if (!slot) throw new Error("Занятие не найдено.");
            if (bookedCount(data, sid) >= slot.places_total) throw new Error("Свободных мест больше нет.");
            const ex = data.bookings.find((b) => b.user_id === u.id && b.schedule_id === sid);
            if (ex) ex.status = "active"; else data.bookings.push({ id: nextId(data.bookings), user_id: u.id, schedule_id: sid, status: "active", created_at: new Date().toISOString() });
            save(data);
            return { message: "Вы записаны на занятие!" };
        }
        if (url === "/progress" && method === "POST") {
            const u = auth(); const minutes = Number(body.minutes);
            if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new Error("Укажите минуты от 1 до 600.");
            data.progress.push({ id: nextId(data.progress), user_id: u.id, minutes, note: String(body.note || "").slice(0, 250), practiced_at: new Date().toISOString() });
            save(data);
            return { message: "Практика добавлена в ваш прогресс." };
        }
        if (url === "/progress") {
            const u = auth();
            return data.progress.filter((p) => p.user_id === u.id).sort((a, b) => new Date(b.practiced_at) - new Date(a.practiced_at)).slice(0, 30).map((p) => ({ minutes: p.minutes, note: p.note, practiced_at: p.practiced_at }));
        }
        if (url === "/mood" && method === "POST") {
            const u = auth(); const mood = Number(body.mood); const note = String(body.note || "").slice(0, 150);
            if (!Number.isInteger(mood) || mood < 1 || mood > 5) throw new Error("Выберите настроение от 1 до 5.");
            const ex = data.mood_entries.find((m) => m.user_id === u.id && m.mood_date === today());
            if (ex) { ex.mood = mood; ex.note = note; } else data.mood_entries.push({ id: nextId(data.mood_entries), user_id: u.id, mood, note, mood_date: today() });
            save(data);
            return { message: "Настроение за сегодня сохранено." };
        }
        if (url === "/mood") {
            const u = auth();
            return data.mood_entries.filter((m) => m.user_id === u.id).sort((a, b) => String(b.mood_date).localeCompare(String(a.mood_date))).slice(0, 30).map((m) => ({ mood: m.mood, note: m.note, mood_date: m.mood_date }));
        }
        if (url === "/admin/users") { admin(); return data.users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, created_at: u.created_at })); }
        if (url === "/admin/bookings") {
            admin();
            return data.bookings.map((b) => {
                const u = data.users.find((x) => x.id === b.user_id) || {};
                const s = data.schedule.find((x) => x.id === b.schedule_id); const c = s && data.classes.find((x) => x.id === s.class_id) || {};
                return { id: b.id, name: u.name, email: u.email, title: c.title, starts_at: s && s.starts_at, status: b.status };
            }).sort((a, b) => new Date(b.starts_at || 0) - new Date(a.starts_at || 0));
        }
        if (url === "/admin/meta") { admin(); return { instructors: data.instructors.map((i) => ({ id: i.id, name: i.name })), categories: data.categories.map((c) => ({ id: c.id, name: c.name })) }; }
        if (url === "/admin/classes" && method === "GET") { admin(); return data.classes.filter((c) => c.is_active !== false).map((c) => ({ id: c.id, title: c.title })).sort((a, b) => a.title.localeCompare(b.title)); }
        if (url === "/admin/classes" && method === "POST") { admin(); return { message: "Загрузка медиафайлов доступна только на серверной версии." }; }
        if (/^\/admin\/classes\/\d+$/.test(url) && method === "DELETE") {
            admin(); const id = Number(url.split("/").pop());
            if (!data.classes.some((c) => c.id === id)) throw new Error("Занятие не найдено.");
            const sids = data.schedule.filter((s) => s.class_id === id).map((s) => s.id);
            data.bookings = data.bookings.filter((b) => !sids.includes(b.schedule_id));
            data.schedule = data.schedule.filter((s) => s.class_id !== id);
            data.classes = data.classes.filter((c) => c.id !== id);
            save(data);
            return { message: "Занятие удалено." };
        }
        if (url === "/admin/schedule" && method === "GET") {
            admin();
            return data.schedule.map((s) => { const c = data.classes.find((x) => x.id === s.class_id) || {}; return { id: s.id, class_id: s.class_id, starts_at: s.starts_at, places_total: s.places_total, title: c.title, booked: bookedCount(data, s.id) }; }).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
        }
        if (url === "/admin/schedule" && method === "POST") {
            admin(); const cid = Number(body.class_id); const d = new Date(body.starts_at); const places = Number(body.places_total);
            if (!cid || isNaN(d.getTime()) || !Number.isInteger(places) || places < 1 || places > 100) throw new Error("Проверьте занятие, дату, время и количество мест.");
            data.schedule.push({ id: nextId(data.schedule), class_id: cid, starts_at: d.toISOString(), places_total: places });
            save(data);
            return { message: "Занятие добавлено в расписание." };
        }
        if (/^\/admin\/schedule\/\d+$/.test(url) && method === "PUT") {
            admin(); const id = Number(url.split("/").pop()); const row = data.schedule.find((s) => s.id === id);
            if (!row) throw new Error("Запись расписания не найдена.");
            row.class_id = Number(body.class_id); row.starts_at = new Date(body.starts_at).toISOString(); row.places_total = Number(body.places_total);
            save(data);
            return { message: "Расписание обновлено." };
        }
        if (/^\/admin\/schedule\/\d+$/.test(url) && method === "DELETE") {
            admin(); const id = Number(url.split("/").pop());
            data.bookings = data.bookings.filter((b) => b.schedule_id !== id);
            data.schedule = data.schedule.filter((s) => s.id !== id);
            save(data);
            return { message: "Запись расписания удалена." };
        }
        throw new Error("Действие недоступно на статическом сайте.");
    }

    // Подменяем только функцию request из script.js. Остальные функции script.js
    // (register/login, расписание с календарём, профиль, прогресс, настроение,
    // админка, дыхательные практики) получат данные от неё без изменений.
    window.request = function (url, options) {
        return Promise.resolve().then(() => localRequest(url, options || {}));
    };

    // Отрисовка карточек занятий с картинками из images/uploads.
    window.addEventListener("DOMContentLoaded", () => {
        setTimeout(() => {
            const container = document.getElementById("classes-list");
            if (!container) return;
            localRequest("/classes").then((rows) => {
                container.innerHTML = rows.map((item) => `
                <article class="card">
                    ${item.image_name ? `<img src="images/${item.image_name.split("/").map(encodeURIComponent).join("/")}" alt="${item.title}" style="width: 100%; height: 190px; object-fit: cover; border-radius: 16px;">` : `<div class="photo-placeholder">МЕСТО ДЛЯ ФОТОГРАФИИ</div>`}
                    <span class="tag">${item.category} · ${item.level}</span>
                    <h3>${item.title}</h3>
                    <p>${item.description}</p>
                    <div class="meta">${item.instructor} · ${item.duration_minutes} минут</div>
                </article>`).join("");
            });
        }, 50);
    });
})();
