const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS shifts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        description TEXT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    console.log('Ensured shifts table exists.');

    const [rows] = await conn.execute('SELECT COUNT(*) as cnt FROM shifts');
    if (Number(rows[0].cnt) === 0) {
      await conn.execute(`
        INSERT INTO shifts (name, start_time, end_time, description, is_active, created_at, updated_at) VALUES
        ('Shift 1', '07:00:00', '15:00:00', 'Shift Pagi (7 Jam Kerja Efektif + 1 Jam Istirahat)', 1, NOW(), NOW()),
        ('Shift 2', '15:00:00', '23:00:00', 'Shift Sore (7 Jam Kerja Efektif + 1 Jam Istirahat)', 1, NOW(), NOW()),
        ('Shift 3', '23:00:00', '07:00:00', 'Shift Malam (7 Jam Kerja Efektif + 1 Jam Istirahat)', 1, NOW(), NOW())
      `);
      console.log('Seeded 3 default shifts (Shift 1, Shift 2, Shift 3).');
    } else {
      console.log(`shifts table already has ${rows[0].cnt} rows.`);
    }
  } finally {
    conn.release();
    process.exit(0);
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
