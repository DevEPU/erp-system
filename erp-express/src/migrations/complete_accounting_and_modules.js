const db = require('../config/db');

async function columnExists(conn, table, column) {
    const [rows] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
    );
    return rows[0].cnt > 0;
}

async function addColIfMissing(conn, table, column, definition) {
    if (!(await columnExists(conn, table, column))) {
        await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
}

async function runMigration() {
    const conn = await db.getConnection();
    try {
        console.log('[MIGRATION] Starting complete_accounting_and_modules...');

        // 1. GL Categories
        await conn.query(`
            CREATE TABLE IF NOT EXISTS gl_categories (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(30) NOT NULL UNIQUE,
                name VARCHAR(150) NOT NULL,
                account_type VARCHAR(50) NOT NULL,
                report_group VARCHAR(50) NOT NULL,
                description TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        const defaultCategories = [
            ['CAT-11', 'Aset Lancar', 'Asset', 'ASSET', 'Kas, Bank, Piutang, Persediaan, Pajak Dibayar Dimuka'],
            ['CAT-12', 'Aset Tetap', 'Asset', 'ASSET', 'Mesin, Mold, Peralatan, Kendaraan & Akumulasi Penyusutan'],
            ['CAT-21', 'Kewajiban Lancar', 'Liability', 'LIABILITY', 'Hutang Dagang, Hutang Pajak, Biaya YMH Dibayar'],
            ['CAT-22', 'Kewajiban Jangka Panjang', 'Liability', 'LIABILITY', 'Pinjaman Bank & Leasing Jangka Panjang'],
            ['CAT-31', 'Ekuitas & Modal', 'Equity', 'EQUITY', 'Modal Disetor, Laba Ditahan, Ikhtisar Laba Rugi'],
            ['CAT-41', 'Pendapatan Usaha', 'Revenue', 'REVENUE', 'Penjualan Produk, Retur & Potongan Penjualan'],
            ['CAT-42', 'Pendapatan Lain-Lain', 'Revenue', 'OTHER_INCOME', 'Pendapatan Jasa, Bunga Bank, Lainnya'],
            ['CAT-51', 'Harga Pokok Penjualan (HPP)', 'COGS', 'COGS', 'HPP Barang Jadi, Selisih Persediaan, Biaya Angkut Pembelian'],
            ['CAT-61', 'Beban Operasional', 'Expense', 'EXPENSE', 'Beban Gaji, Listrik/Utilitas, Pemeliharaan, Pemasaran'],
            ['CAT-62', 'Beban Administrasi & Lainnya', 'Expense', 'OTHER_EXPENSE', 'Biaya Admin Bank, Pajak, Selisih Kurs, Lain-lain']
        ];
        for (const [code, name, account_type, report_group, description] of defaultCategories) {
            await conn.query(
                `INSERT IGNORE INTO gl_categories (code, name, account_type, report_group, description) VALUES (?, ?, ?, ?, ?)`,
                [code, name, account_type, report_group, description]
            );
        }

        // Fetch category map
        const [catRows] = await conn.query(`SELECT id, code FROM gl_categories`);
        const catMap = Object.fromEntries(catRows.map(r => [r.code, r.id]));

        // 2. Extend chart_of_accounts
        await addColIfMissing(conn, 'chart_of_accounts', 'level', 'INT NOT NULL DEFAULT 4');
        await addColIfMissing(conn, 'chart_of_accounts', 'parent_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'chart_of_accounts', 'category_id', 'INT NULL');
        await addColIfMissing(conn, 'chart_of_accounts', 'normal_balance', "ENUM('Debit','Credit') NOT NULL DEFAULT 'Debit'");
        await addColIfMissing(conn, 'chart_of_accounts', 'report_group', "VARCHAR(50) NOT NULL DEFAULT 'ASSET'");
        await addColIfMissing(conn, 'chart_of_accounts', 'is_header', 'TINYINT(1) NOT NULL DEFAULT 0');
        await addColIfMissing(conn, 'chart_of_accounts', 'opening_balance', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
        await addColIfMissing(conn, 'chart_of_accounts', 'description', 'TEXT NULL');

        // Update existing seeded COA rows cleanly (id 1 = Hutang Dagang, id 2 = Persediaan Barang)
        await conn.query(`UPDATE chart_of_accounts SET normal_balance='Credit', report_group='LIABILITY', category_id=?, level=4, is_header=0 WHERE code='21100'`, [catMap['CAT-21'] || null]);
        await conn.query(`UPDATE chart_of_accounts SET normal_balance='Debit', report_group='ASSET', category_id=?, level=4, is_header=0 WHERE code='11200'`, [catMap['CAT-11'] || null]);

        // Seed complete Indonesian Manufacturing & ERP COA
        const standardCoa = [
            // Assets
            ['10000', 'ASET', 'Asset', 'Debit', 'ASSET', 'CAT-11', 1, 1, 'Grup Akun Aset'],
            ['11000', 'Aset Lancar', 'Asset', 'Debit', 'ASSET', 'CAT-11', 2, 1, 'Sub Grup Aset Lancar'],
            ['11101', 'Kas Kecil', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Kas Operasional Kecil'],
            ['11102', 'Kas Besar', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Kas Utama Perusahaan'],
            ['11110', 'Bank Mandiri 167-001-1177-119', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Rekening Bank Operasional Utama'],
            ['11111', 'Bank Mandiri 167-001-1112-777', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Rekening Bank Mandiri Kedua'],
            ['11190', 'Bank Umum / Clearing Giro', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Rekening Clearing & Giro'],
            ['11300', 'Piutang Usaha', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Accounts Receivable Pelanggan'],
            ['11310', 'Piutang Lain-Lain', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Piutang Karyawan / Non-Usaha'],
            ['11400', 'Persediaan Bahan Baku', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Raw Material & Komponen'],
            ['11410', 'Persediaan Barang Dalam Proses (WIP)', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Work In Progress Produksi'],
            ['11420', 'Persediaan Barang Jadi (FG)', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Finished Goods Siap Jual'],
            ['11500', 'PPN Masukan', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Pajak Pertambahan Nilai Pembelian'],
            ['11510', 'Uang Muka Pembelian', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Down Payment ke Supplier'],
            ['11520', 'Biaya Impor Dibayar Dimuka', 'Asset', 'Debit', 'ASSET', 'CAT-11', 4, 0, 'Kapitalisasi / Biaya Impor'],
            ['12000', 'Aset Tetap', 'Asset', 'Debit', 'ASSET', 'CAT-12', 2, 1, 'Sub Grup Aset Tetap'],
            ['12100', 'Mesin, Mold & Peralatan Pabrik', 'Asset', 'Debit', 'ASSET', 'CAT-12', 4, 0, 'Aktiva Tetap Produksi'],
            ['12200', 'Akumulasi Penyusutan Mesin & Peralatan', 'Asset', 'Credit', 'ASSET', 'CAT-12', 4, 0, 'Kontra Aset Tetap'],
            // Liabilities
            ['20000', 'KEWAJIBAN', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 1, 1, 'Grup Akun Kewajiban'],
            ['21000', 'Kewajiban Lancar', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 2, 1, 'Sub Grup Kewajiban Lancar'],
            ['21110', 'Hutang Belum Ditagih (GRIR)', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 4, 0, 'Penerimaan Barang Belum Difakturkan'],
            ['21200', 'PPN Keluaran', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 4, 0, 'Pajak Pertambahan Nilai Penjualan'],
            ['21300', 'Hutang PPh', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 4, 0, 'PPh Pasal 21 / 23 / 4(2) Terutang'],
            ['21400', 'Biaya Yang Masih Harus Dibayar', 'Liability', 'Credit', 'LIABILITY', 'CAT-21', 4, 0, 'Accrued Expenses'],
            // Equity
            ['30000', 'EKUITAS', 'Equity', 'Credit', 'EQUITY', 'CAT-31', 1, 1, 'Grup Akun Modal'],
            ['31000', 'Modal Disetor', 'Equity', 'Credit', 'EQUITY', 'CAT-31', 4, 0, 'Modal Saham / Pemilik'],
            ['32000', 'Laba Ditahan', 'Equity', 'Credit', 'EQUITY', 'CAT-31', 4, 0, 'Retained Earnings'],
            ['33000', 'Ikhtisar Laba Rugi', 'Equity', 'Credit', 'EQUITY', 'CAT-31', 4, 0, 'Penutup Laba Rugi Periode'],
            // Revenue
            ['40000', 'PENDAPATAN', 'Revenue', 'Credit', 'REVENUE', 'CAT-41', 1, 1, 'Grup Akun Pendapatan'],
            ['41000', 'Penjualan Barang Jadi', 'Revenue', 'Credit', 'REVENUE', 'CAT-41', 4, 0, 'Pendapatan Penjualan Utama'],
            ['41100', 'Retur Penjualan', 'Revenue', 'Debit', 'REVENUE', 'CAT-41', 4, 0, 'Pengurang Penjualan Akibat Retur'],
            ['41200', 'Potongan / Diskon Penjualan', 'Revenue', 'Debit', 'REVENUE', 'CAT-41', 4, 0, 'Diskon & Rabat Penjualan'],
            ['42000', 'Pendapatan Lain-Lain', 'Revenue', 'Credit', 'OTHER_INCOME', 'CAT-42', 4, 0, 'Pendapatan Non-Operasional'],
            // COGS
            ['50000', 'HARGA POKOK PENJUALAN', 'COGS', 'Debit', 'COGS', 'CAT-51', 1, 1, 'Grup Akun HPP'],
            ['51000', 'Harga Pokok Penjualan (HPP)', 'COGS', 'Debit', 'COGS', 'CAT-51', 4, 0, 'COGS Barang Terjual'],
            ['51100', 'Selisih Persediaan & Stock Opname', 'COGS', 'Debit', 'COGS', 'CAT-51', 4, 0, 'Selisih Adjustment / Opname Gudang'],
            ['51200', 'Biaya Pengiriman & Ongkos Angkut', 'COGS', 'Debit', 'COGS', 'CAT-51', 4, 0, 'Ongkir Pembelian / Pengiriman'],
            ['51300', 'Biaya Overhead & Produksi Langsung', 'COGS', 'Debit', 'COGS', 'CAT-51', 4, 0, 'Biaya Produksi / Upah / Listrik Pabrik'],
            // Expenses
            ['60000', 'BEBAN OPERASIONAL', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 1, 1, 'Grup Akun Beban'],
            ['61000', 'Beban Operasional Umum', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 4, 0, 'Biaya Operasional Sehari-hari'],
            ['61100', 'Beban Gaji & Tunjangan', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 4, 0, 'Payroll Kantor & Staff'],
            ['61200', 'Beban Listrik, Air & Utilitas', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 4, 0, 'Utilitas Gedung & Kantor'],
            ['61300', 'Beban Pemeliharaan Mesin & Fasilitas', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 4, 0, 'Maintenance & Repair'],
            ['61400', 'Beban Komisi & Pemasaran', 'Expense', 'Debit', 'EXPENSE', 'CAT-61', 4, 0, 'Komisi Sales & Promosi'],
            ['62100', 'Beban Administrasi Bank', 'Expense', 'Debit', 'OTHER_EXPENSE', 'CAT-62', 4, 0, 'Biaya Admin Transfer & Giro'],
            ['62200', 'Beban Pajak & PPh', 'Expense', 'Debit', 'OTHER_EXPENSE', 'CAT-62', 4, 0, 'Beban Pajak Perusahaan'],
            ['62300', 'Selisih Kurs (Gain/Loss)', 'Expense', 'Debit', 'OTHER_EXPENSE', 'CAT-62', 4, 0, 'Selisih Nilai Tukar Valas'],
            ['62900', 'Beban Lain-Lain', 'Expense', 'Debit', 'OTHER_EXPENSE', 'CAT-62', 4, 0, 'Beban Non-Operasional Lainnya']
        ];

        for (const [code, name, type, normal_balance, report_group, catCode, level, is_header, description] of standardCoa) {
            const [existing] = await conn.query(`SELECT id FROM chart_of_accounts WHERE code = ?`, [code]);
            if (existing.length === 0) {
                await conn.query(
                    `INSERT INTO chart_of_accounts (code, name, type, is_active, level, category_id, normal_balance, report_group, is_header, description, created_at, updated_at)
                     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                    [code, name, type, level, catMap[catCode] || null, normal_balance, report_group, is_header, description]
                );
            }
        }

        // Link parent hierarchy for cleaner COA tree
        const [allCoa] = await conn.query(`SELECT id, code FROM chart_of_accounts`);
        const coaByCode = Object.fromEntries(allCoa.map(r => [r.code, r.id]));
        const parentLinks = [
            ['11000', '10000'], ['12000', '10000'],
            ['11101', '11000'], ['11102', '11000'], ['11110', '11000'], ['11111', '11000'], ['11190', '11000'],
            ['11200', '11000'], ['11300', '11000'], ['11310', '11000'], ['11400', '11000'], ['11410', '11000'], ['11420', '11000'],
            ['11500', '11000'], ['11510', '11000'], ['11520', '11000'],
            ['12100', '12000'], ['12200', '12000'],
            ['21000', '20000'], ['21100', '21000'], ['21110', '21000'], ['21200', '21000'], ['21300', '21000'], ['21400', '21000'],
            ['31000', '30000'], ['32000', '30000'], ['33000', '30000'],
            ['41000', '40000'], ['41100', '40000'], ['41200', '40000'], ['42000', '40000'],
            ['51000', '50000'], ['51100', '50000'], ['51200', '50000'], ['51300', '50000'],
            ['61000', '60000'], ['61100', '60000'], ['61200', '60000'], ['61300', '60000'], ['61400', '60000'],
            ['62100', '60000'], ['62200', '60000'], ['62300', '60000'], ['62900', '60000']
        ];
        for (const [childCode, parentCode] of parentLinks) {
            if (coaByCode[childCode] && coaByCode[parentCode]) {
                await conn.query(`UPDATE chart_of_accounts SET parent_id = COALESCE(parent_id, ?) WHERE id = ?`, [coaByCode[parentCode], coaByCode[childCode]]);
            }
        }

        // 3. GL Account Mappings
        await conn.query(`
            CREATE TABLE IF NOT EXISTS gl_account_mappings (
                id INT AUTO_INCREMENT PRIMARY KEY,
                mapping_key VARCHAR(80) NOT NULL UNIQUE,
                label VARCHAR(150) NOT NULL,
                module VARCHAR(80) NOT NULL,
                coa_id BIGINT UNSIGNED NULL,
                description TEXT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        const defaultMappings = [
            ['kas_kecil', 'Kas Kecil Default', 'Kas & Bank', '11101', 'Akun Kas Kecil untuk pengeluaran petty cash'],
            ['kas_besar', 'Kas Besar Default', 'Kas & Bank', '11102', 'Akun Kas Besar perusahaan'],
            ['bank_default', 'Bank Operasional Default', 'Kas & Bank', '11110', 'Rekening Bank default saat belum dipilih spesifik'],
            ['piutang_usaha', 'Piutang Usaha (AR)', 'Penjualan', '11300', 'Akun piutang saat menerbitkan faktur penjualan kredit'],
            ['persediaan_barang', 'Persediaan Barang (Default)', 'Persediaan & Pembelian', '11200', 'Akun persediaan barang umum / bahan baku'],
            ['persediaan_fg', 'Persediaan Barang Jadi (FG)', 'Penjualan & Produksi', '11420', 'Akun persediaan Finished Goods'],
            ['ppn_masukan', 'PPN Masukan', 'Pembelian', '11500', 'Akun PPN Masukan dari faktur supplier'],
            ['uang_muka_pembelian', 'Uang Muka Pembelian', 'Pembelian', '11510', 'Akun DP pembelian ke supplier'],
            ['biaya_impor', 'Biaya Impor Dibayar Dimuka', 'Pembelian', '11520', 'Akun pembebanan biaya impor'],
            ['hutang_dagang', 'Hutang Dagang (AP)', 'Pembelian', '21100', 'Akun hutang usaha saat menerima tagihan supplier'],
            ['hutang_unbilled', 'Hutang Belum Ditagih (GRIR)', 'Pembelian', '21110', 'Akrual penerimaan barang sebelum faktur'],
            ['ppn_keluaran', 'PPN Keluaran', 'Penjualan', '21200', 'Akun PPN Keluaran dari faktur penjualan customer'],
            ['hutang_pph', 'Hutang PPh', 'Pajak', '21300', 'Akun pemotongan/hutang PPh'],
            ['modal_disetor', 'Modal Disetor', 'General Ledger', '31000', 'Akun modal awal perusahaan'],
            ['laba_ditahan', 'Laba Ditahan', 'General Ledger', '32000', 'Akun akumulasi laba ditahan'],
            ['penjualan', 'Pendapatan Penjualan', 'Penjualan', '41000', 'Akun pendapatan utama penjualan'],
            ['retur_penjualan', 'Retur Penjualan', 'Penjualan', '41100', 'Akun kontra penjualan saat terjadi retur barang'],
            ['potongan_penjualan', 'Potongan / Diskon Penjualan', 'Penjualan', '41200', 'Akun diskon faktur penjualan'],
            ['pendapatan_lain', 'Pendapatan Lain-Lain', 'General Ledger', '42000', 'Pendapatan non-operasional'],
            ['hpp', 'Harga Pokok Penjualan (HPP)', 'Penjualan & Persediaan', '51000', 'Beban HPP otomatis saat penjualan / pengiriman barang'],
            ['selisih_stok', 'Selisih Persediaan / Stock Opname', 'Persediaan', '51100', 'Akun lawan penyesuaian stok & stock opname'],
            ['biaya_pengiriman', 'Biaya Pengiriman & Ongkir', 'Pembelian & Penjualan', '51200', 'Beban ongkos kirim'],
            ['beban_operasional', 'Beban Operasional Umum', 'Kas & Bank / Pembelian', '61000', 'Beban default pengeluaran kas/pembelian jasa'],
            ['beban_komisi', 'Beban Komisi Penjualan', 'Penjualan', '61400', 'Beban komisi salesman'],
            ['beban_admin_bank', 'Beban Administrasi Bank', 'Kas & Bank', '62100', 'Biaya admin transfer & rekonsiliasi bank'],
            ['selisih_kurs', 'Selisih Kurs', 'General Ledger', '62300', 'Selisih kurs transaksi valas']
        ];
        for (const [key, label, module, coaCode, description] of defaultMappings) {
            await conn.query(
                `INSERT IGNORE INTO gl_account_mappings (mapping_key, label, module, coa_id, description) VALUES (?, ?, ?, ?, ?)`,
                [key, label, module, coaByCode[coaCode] || null, description]
            );
        }

        // 4. Extend journal_entries & journal_entry_lines
        await addColIfMissing(conn, 'journal_entries', 'journal_type', "VARCHAR(50) NOT NULL DEFAULT 'AUTO'");
        await addColIfMissing(conn, 'journal_entries', 'department_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'journal_entries', 'cost_center_id', 'INT NULL');
        await addColIfMissing(conn, 'journal_entries', 'status', "VARCHAR(30) NOT NULL DEFAULT 'Posted'");
        await addColIfMissing(conn, 'journal_entries', 'created_by', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'journal_entry_lines', 'department_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'journal_entry_lines', 'cost_center_id', 'INT NULL');

        // 5. Cost Centers & Budgeting Tables
        await conn.query(`
            CREATE TABLE IF NOT EXISTS cost_centers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(50) NOT NULL UNIQUE,
                name VARCHAR(150) NOT NULL,
                department_id BIGINT UNSIGNED NULL,
                manager_name VARCHAR(120) NULL,
                budget_limit DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                status ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
                description TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Seed cost centers from existing departments if empty
        const [ccCnt] = await conn.query(`SELECT COUNT(*) AS cnt FROM cost_centers`);
        if (ccCnt[0].cnt === 0) {
            const [depts] = await conn.query(`SELECT id, department_code, department_name FROM departments ORDER BY id ASC`);
            for (const d of depts) {
                const code = `CC-${d.department_code || d.id}`;
                await conn.query(
                    `INSERT IGNORE INTO cost_centers (code, name, department_id, status, description) VALUES (?, ?, ?, 'Active', ?)`,
                    [code, `Cost Center ${d.department_name}`, d.id, `Pusat biaya departemen ${d.department_name}`]
                );
            }
        }

        await conn.query(`
            CREATE TABLE IF NOT EXISTS gl_budgeting (
                id INT AUTO_INCREMENT PRIMARY KEY,
                year INT NOT NULL,
                month INT NOT NULL DEFAULT 0,
                coa_id BIGINT UNSIGNED NOT NULL,
                department_id BIGINT UNSIGNED NULL,
                amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                note TEXT NULL,
                status VARCHAR(30) NOT NULL DEFAULT 'Active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS gl_budgeting_cc (
                id INT AUTO_INCREMENT PRIMARY KEY,
                year INT NOT NULL,
                month INT NOT NULL DEFAULT 0,
                cost_center_id INT NOT NULL,
                coa_id BIGINT UNSIGNED NULL,
                amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                note TEXT NULL,
                status VARCHAR(30) NOT NULL DEFAULT 'Active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // 6. Financial Ratios
        await conn.query(`
            CREATE TABLE IF NOT EXISTS financial_ratios (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(50) NOT NULL UNIQUE,
                name VARCHAR(150) NOT NULL,
                category VARCHAR(80) NOT NULL,
                formula_description VARCHAR(255) NOT NULL,
                numerator_type VARCHAR(80) NOT NULL,
                denominator_type VARCHAR(80) NOT NULL,
                multiplier DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                target_value DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                unit VARCHAR(20) NOT NULL DEFAULT '%',
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        const defaultRatios = [
            ['GPM', 'Gross Profit Margin (Margin Laba Kotor)', 'Profitabilitas', '(Laba Kotor / Penjualan Bersih) x 100%', 'GROSS_PROFIT', 'NET_REVENUE', 100, 25, '%'],
            ['NPM', 'Net Profit Margin (Margin Laba Bersih)', 'Profitabilitas', '(Laba Bersih / Penjualan Bersih) x 100%', 'NET_INCOME', 'NET_REVENUE', 100, 10, '%'],
            ['OPR', 'Operating Expense Ratio', 'Efisiensi', '(Beban Operasional / Penjualan Bersih) x 100%', 'OPERATING_EXPENSE', 'NET_REVENUE', 100, 20, '%'],
            ['CR', 'Current Ratio (Rasio Lancar)', 'Likuiditas', 'Aset Lancar / Kewajiban Lancar', 'CURRENT_ASSETS', 'CURRENT_LIABILITIES', 1, 1.5, 'x'],
            ['DER', 'Debt to Equity Ratio', 'Solvabilitas', 'Total Kewajiban / Total Ekuitas', 'TOTAL_LIABILITIES', 'TOTAL_EQUITY', 1, 1.0, 'x'],
            ['ROA', 'Return on Assets (ROA)', 'Profitabilitas', '(Laba Bersih / Total Aset) x 100%', 'NET_INCOME', 'TOTAL_ASSETS', 100, 5, '%']
        ];
        for (const [code, name, category, formula, num, den, mult, target, unit] of defaultRatios) {
            await conn.query(
                `INSERT IGNORE INTO financial_ratios (code, name, category, formula_description, numerator_type, denominator_type, multiplier, target_value, unit)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [code, name, category, formula, num, den, mult, target, unit]
            );
        }

        // 7. GL Templates
        await conn.query(`
            CREATE TABLE IF NOT EXISTS gl_templates (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(60) NOT NULL UNIQUE,
                name VARCHAR(150) NOT NULL,
                module VARCHAR(80) NOT NULL,
                description TEXT NULL,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                lines_json LONGTEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        const defaultTemplates = [
            ['TPL-PURCHASE-INV', 'Jurnal Otomatis Faktur Pembelian', 'Supplier & Pembelian', 'Dr Persediaan + PPN Masukan / Cr Hutang Dagang', JSON.stringify([
                { side: 'Debit', mapping_key: 'persediaan_barang', label: 'Persediaan / Biaya (DPP + Ongkir)' },
                { side: 'Debit', mapping_key: 'ppn_masukan', label: 'PPN Masukan' },
                { side: 'Credit', mapping_key: 'hutang_dagang', label: 'Hutang Dagang' }
            ])],
            ['TPL-AP-PAY', 'Jurnal Otomatis Pelunasan Hutang', 'Supplier & Pembelian', 'Dr Hutang Dagang / Cr Kas atau Bank', JSON.stringify([
                { side: 'Debit', mapping_key: 'hutang_dagang', label: 'Hutang Dagang' },
                { side: 'Credit', mapping_key: 'bank_default', label: 'Kas / Bank Pembayar' }
            ])],
            ['TPL-PURCHASE-RET', 'Jurnal Otomatis Retur Pembelian / PB', 'Supplier & Pembelian', 'Dr Hutang Dagang / Cr Persediaan + PPN Masukan', JSON.stringify([
                { side: 'Debit', mapping_key: 'hutang_dagang', label: 'Hutang Dagang' },
                { side: 'Credit', mapping_key: 'persediaan_barang', label: 'Persediaan Barang' }
            ])],
            ['TPL-SALES-INV', 'Jurnal Otomatis Faktur Penjualan & HPP', 'Customer & Penjualan', 'Dr Piutang Usaha / Cr Penjualan + PPN Keluaran, serta Dr HPP / Cr Persediaan FG', JSON.stringify([
                { side: 'Debit', mapping_key: 'piutang_usaha', label: 'Piutang Usaha / Kas' },
                { side: 'Credit', mapping_key: 'penjualan', label: 'Penjualan Barang Jadi' },
                { side: 'Credit', mapping_key: 'ppn_keluaran', label: 'PPN Keluaran' },
                { side: 'Debit', mapping_key: 'hpp', label: 'Harga Pokok Penjualan (HPP)' },
                { side: 'Credit', mapping_key: 'persediaan_fg', label: 'Persediaan Barang Jadi' }
            ])],
            ['TPL-AR-REC', 'Jurnal Otomatis Penerimaan Piutang', 'Customer & Penjualan', 'Dr Kas atau Bank / Cr Piutang Usaha', JSON.stringify([
                { side: 'Debit', mapping_key: 'bank_default', label: 'Kas / Bank Penerima' },
                { side: 'Credit', mapping_key: 'piutang_usaha', label: 'Piutang Usaha' }
            ])],
            ['TPL-SALES-RET', 'Jurnal Otomatis Retur Penjualan', 'Customer & Penjualan', 'Dr Retur Penjualan / Cr Piutang Usaha (+ pemulihan Persediaan FG)', JSON.stringify([
                { side: 'Debit', mapping_key: 'retur_penjualan', label: 'Retur Penjualan' },
                { side: 'Credit', mapping_key: 'piutang_usaha', label: 'Piutang Usaha' },
                { side: 'Debit', mapping_key: 'persediaan_fg', label: 'Persediaan Barang Jadi' },
                { side: 'Credit', mapping_key: 'hpp', label: 'Harga Pokok Penjualan (HPP)' }
            ])],
            ['TPL-STOCK-ADJ', 'Jurnal Otomatis Penyesuaian Stok / Opname', 'Persediaan', 'Dr/Cr Persediaan <-> Selisih Persediaan', JSON.stringify([
                { side: 'Debit', mapping_key: 'selisih_stok', label: 'Selisih Persediaan & Stock Opname' },
                { side: 'Credit', mapping_key: 'persediaan_barang', label: 'Persediaan Barang' }
            ])]
        ];
        for (const [code, name, module, desc, linesJson] of defaultTemplates) {
            await conn.query(
                `INSERT IGNORE INTO gl_templates (code, name, module, description, lines_json) VALUES (?, ?, ?, ?, ?)`,
                [code, name, module, desc, linesJson]
            );
        }

        // 8. Extend bank_accounts & link COA
        await addColIfMissing(conn, 'bank_accounts', 'coa_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'bank_accounts', 'opening_balance', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
        await addColIfMissing(conn, 'bank_accounts', 'current_balance', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');

        if (coaByCode['11102']) await conn.query(`UPDATE bank_accounts SET coa_id = COALESCE(coa_id, ?) WHERE code = 'KAS-BESAR'`, [coaByCode['11102']]);
        if (coaByCode['11110']) await conn.query(`UPDATE bank_accounts SET coa_id = COALESCE(coa_id, ?) WHERE code = '1100002'`, [coaByCode['11110']]);
        if (coaByCode['11111']) await conn.query(`UPDATE bank_accounts SET coa_id = COALESCE(coa_id, ?) WHERE code = '1100003'`, [coaByCode['11111']]);
        // Fallback for any other bank_account without coa_id
        if (coaByCode['11110']) await conn.query(`UPDATE bank_accounts SET coa_id = ? WHERE coa_id IS NULL`, [coaByCode['11110']]);

        // 9. Cash & Bank Transactions + Bank Reconciliations
        await conn.query(`
            CREATE TABLE IF NOT EXISTS cash_transactions (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                reference VARCHAR(100) NOT NULL UNIQUE,
                date DATE NOT NULL,
                transaction_type ENUM('IN','OUT','TRANSFER','OPENING') NOT NULL DEFAULT 'OUT',
                from_bank_id BIGINT UNSIGNED NULL,
                to_bank_id BIGINT UNSIGNED NULL,
                coa_id BIGINT UNSIGNED NULL,
                department_id BIGINT UNSIGNED NULL,
                cost_center_id INT NULL,
                payee VARCHAR(180) NULL,
                description TEXT NULL,
                amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                currency_id BIGINT UNSIGNED NULL,
                rate DECIMAL(18,4) NOT NULL DEFAULT 1.0000,
                status VARCHAR(30) NOT NULL DEFAULT 'Posted',
                journal_id BIGINT UNSIGNED NULL,
                items_json LONGTEXT NULL,
                created_by BIGINT UNSIGNED NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS bank_reconciliations (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                reference VARCHAR(100) NOT NULL UNIQUE,
                bank_account_id BIGINT UNSIGNED NOT NULL,
                reconciliation_date DATE NOT NULL,
                period_month INT NOT NULL,
                period_year INT NOT NULL,
                system_balance DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                statement_balance DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                difference DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                admin_fee DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                interest_income DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                status VARCHAR(30) NOT NULL DEFAULT 'Reconciled',
                note TEXT NULL,
                journal_id BIGINT UNSIGNED NULL,
                items_json LONGTEXT NULL,
                created_by BIGINT UNSIGNED NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // 10. Supplier & Pembelian missing tables + extensions
        await conn.query(`
            CREATE TABLE IF NOT EXISTS ap_payment_requests (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                reference VARCHAR(100) NOT NULL UNIQUE,
                request_date DATE NOT NULL,
                due_date DATE NULL,
                supplier_id BIGINT UNSIGNED NULL,
                department_id BIGINT UNSIGNED NULL,
                purchase_invoice_id BIGINT UNSIGNED NULL,
                bank_account_id BIGINT UNSIGNED NULL,
                total_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                status VARCHAR(30) NOT NULL DEFAULT 'Pending',
                note TEXT NULL,
                items_json LONGTEXT NULL,
                created_by BIGINT UNSIGNED NULL,
                approved_by BIGINT UNSIGNED NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS import_expenses (
                id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                no_transaksi VARCHAR(100) NOT NULL UNIQUE,
                departemen VARCHAR(120) NULL,
                department_id BIGINT UNSIGNED NULL,
                no_faktur_supplier VARCHAR(120) NULL,
                date DATE NOT NULL,
                total_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
                status VARCHAR(30) NOT NULL DEFAULT 'Posted',
                jurnal VARCHAR(120) NULL,
                syarat_bayar VARCHAR(80) NULL,
                tgl_jatuh_tempo DATE NULL,
                emi_faktur VARCHAR(120) NULL,
                keterangan TEXT NULL,
                payables_json LONGTEXT NULL,
                banks_json LONGTEXT NULL,
                journal_id BIGINT UNSIGNED NULL,
                created_by BIGINT UNSIGNED NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        // Extend purchase_returns & purchase_return_details / retur_pb support
        await addColIfMissing(conn, 'purchase_returns', 'invoice_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchase_returns', 'gr_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchase_returns', 'po_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchase_returns', 'warehouse_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchase_returns', 'return_type', "VARCHAR(30) NOT NULL DEFAULT 'RETUR_PEMBELIAN'");
        await addColIfMissing(conn, 'purchase_returns', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchase_returns', 'items_json', 'LONGTEXT NULL');
        await addColIfMissing(conn, 'purchase_invoices', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'ap_payments', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'goods_receipts', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchases', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchases', 'bank_account_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'purchases', 'coa_id', 'BIGINT UNSIGNED NULL');

        // 11. Extend Sales / AR tables for totals, bank_account_id, journal_id
        for (const tbl of ['penjualan_langsung', 'penjualan_via_sj', 'penjualan_via_so']) {
            await addColIfMissing(conn, tbl, 'total_amount', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
            await addColIfMissing(conn, tbl, 'ppn_percentage', 'DECIMAL(5,2) NOT NULL DEFAULT 0.00');
            await addColIfMissing(conn, tbl, 'ppn_amount', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
            await addColIfMissing(conn, tbl, 'discount_amount', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
            await addColIfMissing(conn, tbl, 'payment_method', 'VARCHAR(50) NULL');
            await addColIfMissing(conn, tbl, 'bank_account_id', 'BIGINT UNSIGNED NULL');
            await addColIfMissing(conn, tbl, 'journal_id', 'BIGINT UNSIGNED NULL');
        }
        for (const tbl of ['penerimaan_piutang', 'transaksi_ar', 'retur_penjualan', 'retur_surat_jalan', 'penagihan_piutang']) {
            await addColIfMissing(conn, tbl, 'bank_account_id', 'BIGINT UNSIGNED NULL');
            await addColIfMissing(conn, tbl, 'coa_id', 'BIGINT UNSIGNED NULL');
            await addColIfMissing(conn, tbl, 'journal_id', 'BIGINT UNSIGNED NULL');
        }
        await addColIfMissing(conn, 'retur_penjualan', 'total_amount', 'DECIMAL(18,2) NOT NULL DEFAULT 0.00');
        await addColIfMissing(conn, 'surat_jalan', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'jurnal_ar', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'jurnal_ar', 'coa_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'jurnal_penjualan', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'jurnal_penjualan', 'coa_id', 'BIGINT UNSIGNED NULL');

        // 12. Extend Inventory & Tax master tables
        await addColIfMissing(conn, 'adjustments', 'coa_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'adjustments', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'stock_opnames', 'journal_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'ppns', 'coa_id', 'BIGINT UNSIGNED NULL');
        await addColIfMissing(conn, 'pphs', 'coa_id', 'BIGINT UNSIGNED NULL');
        if (coaByCode['11500']) await conn.query(`UPDATE ppns SET coa_id = COALESCE(coa_id, ?) WHERE coa_id IS NULL`, [coaByCode['11500']]);
        if (coaByCode['21300']) await conn.query(`UPDATE pphs SET coa_id = COALESCE(coa_id, ?) WHERE coa_id IS NULL`, [coaByCode['21300']]);

        // 13. Ensure permission keys exist cleanly in permissions table (without altering role assignments unexpectedly)
        const extraPerms = [
            ['access_laporan_penjualan', 'Laporan Penjualan'],
            ['access_laporan_stok', 'Laporan Stok'],
            ['access_laporan_keuangan', 'Laporan Keuangan'],
            ['access_transfer_kas', 'Transfer Kas'],
            ['access_rekonsiliasi_bank', 'Rekonsiliasi Bank'],
            ['access_transaksi_kas', 'Transaksi Kas']
        ];
        const [permCols] = await conn.query(`SHOW COLUMNS FROM permissions`);
        const hasGuard = permCols.some(c => c.Field === 'guard_name');
        const hasLabel = permCols.some(c => c.Field === 'label');
        for (const [permName] of extraPerms) {
            const [exists] = await conn.query(`SELECT id FROM permissions WHERE name = ?`, [permName]);
            if (exists.length === 0) {
                if (hasGuard) {
                    await conn.query(`INSERT INTO permissions (name, guard_name, created_at, updated_at) VALUES (?, 'web', NOW(), NOW())`, [permName]);
                } else if (hasLabel) {
                    await conn.query(`INSERT INTO permissions (name, created_at, updated_at) VALUES (?, NOW(), NOW())`, [permName]);
                } else {
                    await conn.query(`INSERT INTO permissions (name) VALUES (?)`, [permName]);
                }
            }
        }

        console.log('[MIGRATION] complete_accounting_and_modules finished successfully!');
    } catch (err) {
        console.error('[MIGRATION ERROR]', err);
        throw err;
    } finally {
        conn.release();
    }
}

if (require.main === module) {
    runMigration()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
}

module.exports = { runMigration };
