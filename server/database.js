const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbDir = path.join(__dirname, '..', 'db');
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'bookings.db');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Ошибка подключения к базе данных:', err);
    } else {
        console.log('Подключено к SQLite базе данных');
        initDatabase();
    }
});

function initDatabase() {
    db.serialize(() => {
        db.run(`
            CREATE TABLE IF NOT EXISTS bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                yurt_id INTEGER NOT NULL,
                yurt_name TEXT NOT NULL,
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                user_id INTEGER,
                user_name TEXT,
                services TEXT,
                total_price INTEGER NOT NULL,
                status TEXT DEFAULT 'confirmed',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        db.run(`
            CREATE INDEX IF NOT EXISTS idx_yurt_id ON bookings(yurt_id);
            CREATE INDEX IF NOT EXISTS idx_start_date ON bookings(start_date);
            CREATE INDEX IF NOT EXISTS idx_status ON bookings(status);
        `);

        db.get("SELECT COUNT(*) as count FROM bookings", (err, row) => {
            if (err) {
                console.error(err);
                return;
            }

            if (row.count === 0) {
                const testBookings = [
                    [1, 'Малая юрта №1', '2026-03-15', '2026-03-16', null, null, '[]', 10000],
                    [1, 'Малая юрта №1', '2026-03-16', '2026-03-17', null, null, '[]', 10000],
                    [2, 'Малая юрта №2', '2026-03-20', '2026-03-21', null, null, '[]', 10000],
                    [4, 'Большая юрта №4', '2026-03-22', '2026-03-23', null, null, '[]', 15000]
                ];

                const stmt = db.prepare(`
                    INSERT INTO bookings
                    (yurt_id, yurt_name, start_date, end_date, user_id, user_name, services, total_price)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `);

                testBookings.forEach(booking => {
                    stmt.run(booking, (err) => {
                        if (err) console.error('Ошибка вставки тестовых данных:', err);
                    });
                });

                stmt.finalize();
                console.log('Тестовые данные добавлены');
            }
        });
    });
}

function getAllBookings() {
    return new Promise((resolve, reject) => {
        db.all(`
            SELECT * FROM bookings
            ORDER BY start_date DESC
        `, [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function getBookingsByYurt(yurtId) {
    return new Promise((resolve, reject) => {
        db.all(`
            SELECT * FROM bookings
            WHERE yurt_id = ?
            AND date(start_date) >= date('now', '-1 day')
            AND status = 'confirmed'
            ORDER BY start_date
        `, [yurtId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function checkAvailability(yurtId, startDate, endDate) {
    return new Promise((resolve, reject) => {
        db.get(`
            SELECT COUNT(*) as count FROM bookings
            WHERE yurt_id = ?
            AND status = 'confirmed'
            AND (
                (date(start_date) <= date(?) AND date(end_date) >= date(?))
                OR (date(start_date) <= date(?) AND date(end_date) >= date(?))
                OR (date(start_date) >= date(?) AND date(end_date) <= date(?))
            )
        `, [yurtId, startDate, startDate, endDate, endDate, startDate, endDate], (err, row) => {
            if (err) reject(err);
            else resolve(row.count === 0);
        });
    });
}

async function createBooking(bookingData) {
    const { yurtId, yurtName, startDate, endDate, userId, userName, services, totalPrice } = bookingData;

    const isAvailable = await checkAvailability(yurtId, startDate, endDate);
    if (!isAvailable) {
        throw new Error('Выбранные даты уже заняты');
    }

    return new Promise((resolve, reject) => {
        db.run(`
            INSERT INTO bookings
            (yurt_id, yurt_name, start_date, end_date, user_id, user_name, services, total_price, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')
        `, [yurtId, yurtName, startDate, endDate, userId, userName, JSON.stringify(services), totalPrice],
        function(err) {
            if (err) reject(err);
            else {
                db.get('SELECT * FROM bookings WHERE id = ?', [this.lastID], (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                });
            }
        });
    });
}

function updateBookingStatus(id, status) {
    return new Promise((resolve, reject) => {
        db.run(`
            UPDATE bookings
            SET status = ?
            WHERE id = ?
        `, [status, id], function(err) {
            if (err) reject(err);
            else {
                db.get('SELECT * FROM bookings WHERE id = ?', [id], (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                });
            }
        });
    });
}

function deleteBooking(id) {
    return new Promise((resolve, reject) => {
        db.run('DELETE FROM bookings WHERE id = ?', [id], function(err) {
            if (err) reject(err);
            else resolve({ deleted: true, id });
        });
    });
}

function getStats() {
    return new Promise((resolve, reject) => {
        db.get(`
            SELECT
                COUNT(*) as totalBookings,
                SUM(total_price) as totalRevenue,
                COUNT(DISTINCT yurt_id) as yurtsUsed,
                COUNT(CASE WHEN date(created_at) = date('now') THEN 1 END) as todayBookings
            FROM bookings
            WHERE status = 'confirmed'
        `, [], (err, stats) => {
            if (err) reject(err);
            else {
                db.all(`
                    SELECT
                        strftime('%Y-%m', start_date) as month,
                        COUNT(*) as count,
                        SUM(total_price) as revenue
                    FROM bookings
                    WHERE status = 'confirmed'
                    GROUP BY strftime('%Y-%m', start_date)
                    ORDER BY month DESC
                    LIMIT 6
                `, [], (err, monthlyStats) => {
                    if (err) reject(err);
                    else resolve({ ...stats, monthlyStats });
                });
            }
        });
    });
}

module.exports = {
    getAllBookings,
    getBookingsByYurt,
    createBooking,
    updateBookingStatus,
    deleteBooking,
    checkAvailability,
    getStats
};