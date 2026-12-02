const API = "/api";
const token = () => localStorage.getItem("yogaToken") || "";
const headers = () => ({ "Content-Type": "application/json", "Authorization": "Bearer " + token() });

function message(text, elementId = "notice") {
    const el = document.getElementById(elementId);
    if (el) { 
        el.textContent = text; 
        el.style.display = "block"; 
    } else {
        alert(text);
    }
}

function menuToggle() {
    const links = document.querySelector(".nav-links");
    if (links) links.classList.toggle("open");
}

async function request(url, options = {}) {
    const response = await fetch(API + url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Произошла ошибка.");
    return data;
}

async function registerUser(event) {
    event.preventDefault();
    const form = event.target;
    try {
        const data = await request("/register", { 
            method: "POST", 
            headers: headers(), 
            body: JSON.stringify({
                name: form.name.value, 
                email: form.email.value, 
                password: form.password.value
            })
        });
        message(data.message);
        form.reset();
    } catch (error) { 
        message(error.message); 
    }
}

async function loginUser(event) {
    event.preventDefault();
    const form = event.target;
    try {
        const data = await request("/login", { 
            method: "POST", 
            headers: headers(), 
            body: JSON.stringify({
                email: form.email.value, 
                password: form.password.value
            })
        });
        localStorage.setItem("yogaToken", data.token);
        localStorage.setItem("yogaUser", JSON.stringify(data.user));
        location.href = data.user.role === "admin" ? "admin.html" : "profile.html";
    } catch (error) { 
        message(error.message); 
    }
}

async function logout() {
    try { 
        await request("/logout", { method: "POST", headers: headers() }); 
    } catch(e) {}
    localStorage.removeItem("yogaToken");
    localStorage.removeItem("yogaUser");
    location.href = "index.html";
}

function safe(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", 
        "<": "&lt;", 
        ">": "&gt;", 
        '"': "&quot;", 
        "'": "&#39;"
    }[char]));
}

async function loadClasses() {
    const container = document.getElementById("classes-list");
    if (!container) return;
    try {
        const rows = await request("/classes");
        container.innerHTML = rows.map(item => `
        <article class="card">
            ${item.image_name ? `<img src="images/${item.image_name.split("/").map(encodeURIComponent).join("/")}" alt="${safe(item.title)}" style="width: 100%; height: 190px; object-fit: cover; border-radius: 16px;">` : `<div class="photo-placeholder">МЕСТО ДЛЯ ФОТОГРАФИИ</div>`}
            <span class="tag">${safe(item.category)} · ${safe(item.level)}</span>
            <h3>${safe(item.title)}</h3>
            <p>${safe(item.description)}</p>
            <div class="meta">${safe(item.instructor)} · ${item.duration_minutes} минут</div>
        </article>`).join("");
    } catch(error) { 
        container.innerHTML = `<p>${safe(error.message)}</p>`; 
    }
}

let scheduleRows = [];
let calendarDate = new Date();
let selectedCalendarDay = new Date();

function dateKey(value) {
    const d = value instanceof Date ? value : new Date(value);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

async function loadSchedule() {
    const container = document.getElementById("schedule-list");
    const calendar = document.getElementById("calendar-days");
    if (!container && !calendar) return;
    try {
        scheduleRows = await request("/schedule");
        if (container) {
            container.innerHTML = scheduleRows.map(item => {
                const date = new Date(item.starts_at).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
                return `<tr><td>${safe(item.title)}</td><td>${date}</td><td>${safe(item.instructor)}</td><td>${item.booked}/${item.places_total}</td><td><button class="btn" onclick="book(${item.id})">Записаться</button></td></tr>`;
            }).join("");
            if (!scheduleRows.length) container.innerHTML = '<tr><td colspan="5">Пока нет ближайших занятий.</td></tr>';
        }
        renderCalendar();
    } catch(error) {
        message(error.message);
    }
}

function changeCalendarMonth(step) {
    calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + step, 1);
    selectedCalendarDay = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1);
    renderCalendar();
}

function renderCalendar() {
    const daysBox = document.getElementById("calendar-days");
    const title = document.getElementById("calendar-month");
    if (!daysBox || !title) return;
    title.textContent = calendarDate.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const daysCount = new Date(year, month + 1, 0).getDate();
    const grouped = {};
    scheduleRows.forEach(row => {
        const key = dateKey(row.starts_at);
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(row);
    });
    let html = "";
    for (let i = 0; i < offset; i++) html += '<div class="calendar-day empty-day"></div>';
    for (let day = 1; day <= daysCount; day++) {
        const key = dateKey(new Date(year, month, day));
        const events = grouped[key] || [];
        const selected = key === dateKey(selectedCalendarDay) ? " selected" : "";
        html += `<button type="button" class="calendar-day${events.length ? " has-events" : ""}${selected}" onclick="selectCalendarDay('${key}')"><span class="day-number">${day}</span>${events.length ? `<small>${events.length} ${events.length === 1 ? "занятие" : "занятия"}</small>` : ""}</button>`;
    }
    daysBox.innerHTML = html;
    showCalendarDay(dateKey(selectedCalendarDay));
}

function selectCalendarDay(key) {
    const parts = key.split("-").map(Number);
    selectedCalendarDay = new Date(parts[0], parts[1] - 1, parts[2]);
    renderCalendar();
}

function showCalendarDay(key) {
    const title = document.getElementById("selected-date-title");
    const box = document.getElementById("selected-day-events");
    if (!title || !box) return;
    title.textContent = selectedCalendarDay.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    const events = scheduleRows.filter(row => dateKey(row.starts_at) === key);
    box.innerHTML = events.length ? events.map(item => `
        <div class="calendar-event"><div><b>${new Date(item.starts_at).toLocaleTimeString("ru-RU", {hour:"2-digit",minute:"2-digit"})} · ${safe(item.title)}</b><small>${safe(item.instructor)} · ${item.booked}/${item.places_total} мест</small></div><button class="btn" onclick="book(${item.id})">Записаться</button></div>
    `).join("") : '<p>На этот день занятий пока нет.</p>';
}

async function book(id) {
    try { 
        const data = await request("/bookings", { 
            method: "POST", 
            headers: headers(), 
            body: JSON.stringify({ schedule_id: id }) 
        }); 
        message(data.message); 
    } catch(error) { 
        message(error.message); 
    }
}

async function loadProfile() {
    const name = document.getElementById("profile-name");
    if (!name) return;
    try {
        const user = await request("/me", { headers: headers() });
        name.textContent = user.name;
        const bookings = await request("/my-bookings", { headers: headers() });
        const list = document.getElementById("my-bookings");
        list.innerHTML = bookings.length 
            ? bookings.map(b => `<p>${safe(b.title)} — ${new Date(b.starts_at).toLocaleString("ru-RU")} · ${safe(b.status)}</p>`).join("") 
            : "<p>У вас пока нет записей.</p>";
    } catch(error) { 
        message(error.message); 
    }
}

async function addProgress(event) {
    event.preventDefault();
    const form = event.target;
    try {
        const data = await request("/progress", { 
            method: "POST", 
            headers: headers(), 
            body: JSON.stringify({ 
                minutes: form.minutes.value, 
                note: form.note.value
            }) 
        });
        message(data.message); 
        form.reset(); 
        loadProgress();
    } catch(error) { 
        message(error.message); 
    }
}

async function loadProgress() {
    const list = document.getElementById("progress-list");
    if (!list) return;
    try {
        const rows = await request("/progress", { headers: headers() });
        const total = rows.reduce((sum, row) => sum + Number(row.minutes), 0);
        const totalEl = document.getElementById("total-minutes");
        if (totalEl) totalEl.textContent = total;
        list.innerHTML = rows.length ? rows.map(r => `
            <div class="history-row"><span class="history-dot">♡</span><div><b>${r.minutes} мин.</b><small>${new Date(r.practiced_at).toLocaleDateString("ru-RU")} · ${safe(r.note || "Практика")}</small></div></div>
        `).join("") : "<p>Добавьте первую практику — и здесь появится ваша история.</p>";
        loadMood();
    } catch(error) {
        message(error.message);
    }
}

const moodFaces = {1:"😞", 2:"🙁", 3:"😐", 4:"🙂", 5:"😄"};
const moodNames = {1:"Плохо", 2:"Грустно", 3:"Нормально", 4:"Хорошо", 5:"Отлично"};

async function saveMood(event) {
    event.preventDefault();
    const form = event.target;
    const selected = form.querySelector('input[name="mood"]:checked');
    if (!selected) return message("Выбери настроение.", "mood-notice");
    try {
        const data = await request("/mood", { method:"POST", headers:headers(), body:JSON.stringify({ mood:selected.value, note:form.note.value }) });
        message(data.message, "mood-notice");
        await loadMood();
    } catch(error) { message(error.message, "mood-notice"); }
}

async function loadMood() {
    const history = document.getElementById("mood-history");
    if (!history) return;
    try {
        const rows = await request("/mood", { headers:headers() });
        const summary = document.getElementById("mood-summary-text");
        const stats = document.getElementById("mood-stats");
        if (!rows.length) {
            summary.textContent = "Пока нет отметок. Выбери настроение выше, чтобы начать отслеживание.";
            stats.innerHTML = ""; history.innerHTML = ""; return;
        }
        const average = rows.reduce((sum, row) => sum + Number(row.mood), 0) / rows.length;
        const averageMood = Math.round(average);
        summary.textContent = `За последние отметки среднее настроение — ${moodNames[averageMood].toLowerCase()} ${moodFaces[averageMood]}. Всего записей: ${rows.length}.`;
        stats.innerHTML = [5,4,3,2,1].map(level => {
            const count = rows.filter(row => Number(row.mood) === level).length;
            const width = rows.length ? count / rows.length * 100 : 0;
            return `<div class="mood-stat-row"><span>${moodFaces[level]} ${moodNames[level]}</span><div class="mood-bar"><i style="width:${width}%"></i></div><b>${count}</b></div>`;
        }).join("");
        history.innerHTML = `<h3>Последние отметки</h3>` + rows.map(row => `
            <div class="mood-history-row"><span>${moodFaces[row.mood]}</span><div><b>${moodNames[row.mood]}</b><small>${new Date(row.mood_date + "T00:00:00").toLocaleDateString("ru-RU")}${row.note ? " · " + safe(row.note) : ""}</small></div></div>
        `).join("");
    } catch(error) { message(error.message, "mood-notice"); }
}

async function loadAdmin() {
    const users = document.getElementById("admin-users");
    if (!users) return;
    try {
        const [u, b, meta, classes, schedule] = await Promise.all([
            request("/admin/users", { headers: headers() }),
            request("/admin/bookings", { headers: headers() }),
            request("/admin/meta", { headers: headers() }),
            request("/admin/classes", { headers: headers() }),
            request("/admin/schedule", { headers: headers() })
        ]);

        users.innerHTML = u.map(x => `<tr>
            <td>${x.id}</td>
            <td>${safe(x.name)}</td>
            <td>${safe(x.email)}</td>
            <td>${safe(x.role)}</td>
        </tr>`).join("");

        document.getElementById("admin-bookings").innerHTML = b.map(x => `<tr>
            <td>${safe(x.name)}</td>
            <td>${safe(x.title)}</td>
            <td>${new Date(x.starts_at).toLocaleString("ru-RU")}</td>
            <td>${safe(x.status)}</td>
        </tr>`).join("");

        const i = document.getElementById("instructor");
        const c = document.getElementById("category");
        const sc = document.getElementById("schedule-class");
        
        if (i) i.innerHTML = meta.instructors.map(x => `<option value="${x.id}">${safe(x.name)}</option>`).join("");
        if (c) c.innerHTML = meta.categories.map(x => `<option value="${x.id}">${safe(x.name)}</option>`).join("");
        if (sc) sc.innerHTML = classes.map(x => `<option value="${x.id}">${safe(x.title)}</option>`).join("");

        const classList = document.getElementById("admin-classes");
        if (classList) {
            const allClasses = await request("/classes").catch(() => []);
            classList.innerHTML = allClasses.length ? allClasses.map(x => `
            <article class="card">
                ${x.image_name ? `<img src="images/${x.image_name.split("/").map(encodeURIComponent).join("/")}" alt="${safe(x.title)}" style="width: 100%; height: 150px; object-fit: cover; border-radius: 14px;">` : `<div class="photo-placeholder">ФОТО НЕ ДОБАВЛЕНО</div>`}
                <h3>${safe(x.title)}</h3>
                <p>${safe(x.category)} · ${safe(x.level)} · ${x.duration_minutes} мин.</p>
                <button class="btn btn-outline" onclick="deleteClass(${x.id})">Удалить занятие</button>
            </article>`).join("") : '<p>Пока нет занятий.</p>';
        }

        const scheduleBody = document.getElementById("admin-schedule");
        if (scheduleBody) scheduleBody.innerHTML = schedule.length ? schedule.map(x => {
            const localDate = new Date(x.starts_at);
            const dateText = localDate.toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
            const value = new Date(localDate.getTime() - localDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
            return `<tr>
                <td>${safe(x.title)}</td>
                <td>${dateText}</td>
                <td>${x.booked}/${x.places_total}</td>
                <td>
                    <button class="btn btn-outline" onclick="editSchedule(${x.id}, ${x.class_id}, '${value}', ${x.places_total})">Изменить</button>
                    <button class="btn" onclick="deleteSchedule(${x.id})">Удалить</button>
                </td>
            </tr>`;
        }).join("") : '<tr><td colspan="4">Расписание пока пустое.</td></tr>';
    } catch(error) { 
        message(error.message); 
    }
}

async function addClass(event) {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    try {
        const response = await fetch(API + "/admin/classes", { 
            method: "POST", 
            headers: { "Authorization": "Bearer " + token() }, 
            body: data 
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || "Не удалось добавить занятие.");
        message(result.message); 
        form.reset(); 
        await loadAdmin();
    } catch(error) { 
        message(error.message); 
    }
}

async function deleteClass(id) {
    if (!confirm("Удалить это занятие? Вместе с ним удалятся его записи расписания и бронирования.")) return;
    try {
        const data = await request(`/admin/classes/${id}`, { method: "DELETE", headers: headers() });
        message(data.message); 
        await loadAdmin();
    } catch(error) { 
        message(error.message); 
    }
}

async function addSchedule(event) {
    event.preventDefault();
    const form = event.target;
    try {
        const data = await request("/admin/schedule", { 
            method: "POST", 
            headers: headers(), 
            body: JSON.stringify({
                class_id: form.class_id.value, 
                starts_at: form.starts_at.value, 
                places_total: form.places_total.value
            })
        });
        message(data.message); 
        form.reset(); 
        await loadAdmin();
    } catch(error) { 
        message(error.message); 
    }
}

async function editSchedule(id, classId, startsAt, places) {
    const classes = await request("/admin/classes", { headers: headers() }).catch(() => []);
    if (!classes.length) return message("Сначала добавьте занятие в каталог.");
    
    const options = classes.map(c => `${c.id}: ${c.title}`).join("\n");
    const chosen = prompt("Введите ID занятия из списка:\n" + options, String(classId));
    if (chosen === null) return;
    
    const date = prompt("Введите дату и время в формате ГГГГ-ММ-ДДTЧЧ:ММ", startsAt);
    if (date === null) return;
    
    const seats = prompt("Количество мест:", String(places));
    if (seats === null) return;
    
    try {
        const data = await request(`/admin/schedule/${id}`, { 
            method: "PUT", 
            headers: headers(), 
            body: JSON.stringify({ 
                class_id: chosen, 
                starts_at: date, 
                places_total: seats 
            })
        });
        message(data.message); 
        await loadAdmin();
    } catch(error) { 
        message(error.message); 
    }
}

async function deleteSchedule(id) {
    if (!confirm("Удалить эту запись расписания? Записи пользователей на неё тоже будут удалены.")) return;
    try {
        const data = await request(`/admin/schedule/${id}`, { method: "DELETE", headers: headers() });
        message(data.message); 
        await loadAdmin();
    } catch(error) { 
        message(error.message); 
    }
}

document.addEventListener("DOMContentLoaded", () => {
    loadClasses(); 
    loadSchedule(); 
    loadProfile(); 
    loadProgress(); 
    loadAdmin();
});

// =========================================
// ДЫХАТЕЛЬНЫЕ ПРАКТИКИ
// =========================================
let breathActive = false;
let breathTimeout = null;
let currentBreathType = 'square';

function setBreathingType(type, btn) {
    document.querySelectorAll('.breath-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    stopBreathing();
    document.querySelectorAll('.breath-visual').forEach(v => v.classList.remove('active'));
    document.getElementById('visual-' + type).classList.add('active');
    currentBreathType = type;
    document.getElementById('breath-instruction').textContent = 'Нажмите «Начать»';
    if (type === '478') document.getElementById('text-478').textContent = 'Готовы?';
    if (type === 'coherent') document.getElementById('text-coherent').textContent = 'Готовы?';
    const dot = document.getElementById('square-dot');
    dot.style.transition = 'none';
    dot.style.top = '-14px';
    dot.style.left = '-14px';
}

function toggleBreathing() {
    const btn = document.getElementById('breathing-btn');
    if (breathActive) {
        stopBreathing();
    } else {
        breathActive = true;
        btn.textContent = 'Остановить';
        if (currentBreathType === 'square') startSquare();
        if (currentBreathType === '478') start478();
        if (currentBreathType === 'coherent') startCoherent();
    }
}

function stopBreathing() {
    breathActive = false;
    clearTimeout(breathTimeout);
    document.getElementById('breathing-btn').textContent = 'Начать';
    document.getElementById('breath-instruction').textContent = 'Нажмите «Начать»';
}

function startSquare() {
    const dot = document.getElementById('square-dot');
    const text = document.getElementById('breath-instruction');
    dot.style.transition = 'none';
    const runSquare = () => {
        if (!breathActive) return;
        text.textContent = 'Вдох (Вправо)';
        dot.style.transition = 'left 4s linear';
        dot.style.left = '190px';
        dot.style.top = '-14px';
        breathTimeout = setTimeout(() => {
            if (!breathActive) return;
            text.textContent = 'Задержка (Вниз)';
            dot.style.transition = 'top 4s linear';
            dot.style.top = '190px';
            dot.style.left = '190px';
            breathTimeout = setTimeout(() => {
                if (!breathActive) return;
                text.textContent = 'Выдох (Влево)';
                dot.style.transition = 'left 4s linear';
                dot.style.left = '-14px';
                dot.style.top = '190px';
                breathTimeout = setTimeout(() => {
                    if (!breathActive) return;
                    text.textContent = 'Задержка (Вверх)';
                    dot.style.transition = 'top 4s linear';
                    dot.style.top = '-14px';
                    dot.style.left = '-14px';
                    breathTimeout = setTimeout(() => {
                        if (breathActive) runSquare();
                    }, 4000);
                }, 4000);
            }, 4000);
        }, 4000);
    };
    runSquare();
}

function start478() {
    const circle = document.getElementById('circle-478');
    const text = document.getElementById('text-478');
    const run478 = () => {
        if (!breathActive) return;
        text.textContent = 'Вдох (4)';
        circle.style.transition = 'transform 4s ease-in-out';
        circle.classList.remove('exhale');
        circle.classList.add('inhale');
        breathTimeout = setTimeout(() => {
            if (!breathActive) return;
            text.textContent = 'Задержка (7)';
            circle.style.transition = 'transform 7s ease-in-out';
            circle.classList.remove('inhale');
            circle.classList.add('hold');
            breathTimeout = setTimeout(() => {
                if (!breathActive) return;
                text.textContent = 'Выдох (8)';
                circle.style.transition = 'transform 8s ease-in-out';
                circle.classList.remove('hold');
                circle.classList.add('exhale');
                breathTimeout = setTimeout(() => {
                    if (breathActive) run478();
                }, 8000);
            }, 7000);
        }, 4000);
    };
    run478();
}

function startCoherent() {
    const ball = document.getElementById('wave-ball');
    const text = document.getElementById('text-coherent');
    const runCoherent = () => {
        if (!breathActive) return;
        text.textContent = 'Вдох...';
        ball.style.transition = 'left 5s ease-in-out';
        ball.style.left = '220px';
        breathTimeout = setTimeout(() => {
            if (!breathActive) return;
            text.textContent = 'Выдох...';
            ball.style.transition = 'left 5s ease-in-out';
            ball.style.left = '0px';
            breathTimeout = setTimeout(() => {
                if (breathActive) runCoherent();
            }, 5000);
        }, 5000);
    };
    runCoherent();
}