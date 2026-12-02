-- Дополнительная таблица для отметок настроения.
-- Существующие таблицы и данные не изменяются.
CREATE TABLE IF NOT EXISTS mood_entries (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mood SMALLINT NOT NULL CHECK (mood BETWEEN 1 AND 5),
    note VARCHAR(150),
    mood_date DATE NOT NULL DEFAULT CURRENT_DATE,
    UNIQUE(user_id, mood_date)
);
