CREATE DATABASE yoga_studio;

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL
);

CREATE TABLE instructors (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    about TEXT
);

CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) UNIQUE NOT NULL
);

CREATE TABLE classes (
    id SERIAL PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    description TEXT,
    instructor_id INTEGER NOT NULL REFERENCES instructors(id),
    category_id INTEGER NOT NULL REFERENCES categories(id),
    level VARCHAR(30) NOT NULL,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
    image_name VARCHAR(120),
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE schedule (
    id SERIAL PRIMARY KEY,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    starts_at TIMESTAMP NOT NULL,
    places_total INTEGER NOT NULL CHECK (places_total > 0)
);

CREATE TABLE bookings (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_id INTEGER NOT NULL REFERENCES schedule(id) ON DELETE CASCADE,
    status VARCHAR(12) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, schedule_id)
);

CREATE TABLE progress (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    note VARCHAR(250),
    practiced_at TIMESTAMP NOT NULL DEFAULT NOW()
);

INSERT INTO instructors (name, about) VALUES
('Анна Миронова', 'Мягкая йога и дыхательные практики'),
('Мария Белова', 'Растяжка, баланс и осознанное движение'),
('Екатерина Лебедева', 'Медитация и расслабление');

INSERT INTO categories (name) VALUES
('Йога'), ('Медитация'), ('Растяжка');

INSERT INTO classes (title, description, instructor_id, category_id, level, duration_minutes, image_name) VALUES
('Утренняя нежность', 'Мягко пробуждаем тело и настраиваемся на день.', 1, 1, 'Начальный', 25, 'uploads/yoga.jpg'),
('Баланс внутри', 'Практика устойчивости, дыхания и концентрации.', 2, 1, 'Средний', 40, 'uploads/balance.jpg'),
('Тихий вечер', 'Спокойная медитация для завершения дня.', 3, 2, 'Для всех', 15, 'uploads/meditation.jpg'),
('Лёгкая растяжка', 'Бережно снимаем напряжение и возвращаем подвижность.', 2, 3, 'Начальный', 30, 'uploads/stretch.jpg');

INSERT INTO schedule (class_id, starts_at, places_total) VALUES
(1, NOW() + INTERVAL '1 day', 12),
(2, NOW() + INTERVAL '2 days', 10),
(3, NOW() + INTERVAL '3 days', 15),
(4, NOW() + INTERVAL '4 days', 12);

