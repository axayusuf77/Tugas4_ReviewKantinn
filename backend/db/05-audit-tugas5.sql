-- ============================================================
-- Tugas 5 - Audit Log: penyesuaian tabel AUDIT_LOGS + proteksi append-only
--
-- Jalankan dengan akun yang punya hak DDL (mis. sa atau pemilik database),
-- BUKAN dengan akun aplikasi (praktikum_user). Aman dijalankan berulang.
-- Jalankan di SSMS / DBeaver sebagai script (pakai GO), atau:
--   node scripts/run-sql.cjs sa "PasswordAdmin" db/05-audit-tugas5.sql
-- ============================================================
USE review_kantin;
GO

-- 1) Waktu kejadian disimpan dalam UTC (SYSUTCDATETIME), sesuai Pertemuan 9.
--    Kolom lain sudah cukup: ip_address, user_agent, dan result disimpan di
--    kolom metadata (JSON), jadi tidak perlu kolom baru.
IF EXISTS (
    SELECT 1 FROM sys.default_constraints
    WHERE name = 'DF_AUDIT_LOGS_created_at'
      AND parent_object_id = OBJECT_ID('dbo.AUDIT_LOGS')
)
    ALTER TABLE dbo.AUDIT_LOGS DROP CONSTRAINT DF_AUDIT_LOGS_created_at;
GO

ALTER TABLE dbo.AUDIT_LOGS
    ADD CONSTRAINT DF_AUDIT_LOGS_created_at DEFAULT SYSUTCDATETIME() FOR created_at;
GO

-- 2) Index untuk tiga pola baca: riwayat terbaru, per pengguna, per aksi+target.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_created_at_id'
               AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_created_at_id
        ON dbo.AUDIT_LOGS (created_at DESC, id DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_user_created'
               AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_user_created
        ON dbo.AUDIT_LOGS (user_id, created_at DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_action_target_created'
               AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_action_target_created
        ON dbo.AUDIT_LOGS (action, target_table, created_at);
GO

-- Index tambahan untuk filter targetId.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AUDIT_LOGS_target_id'
               AND object_id = OBJECT_ID('dbo.AUDIT_LOGS'))
    CREATE INDEX IX_AUDIT_LOGS_target_id
        ON dbo.AUDIT_LOGS (target_id, created_at DESC);
GO

-- 3) Append-only lapis 1 (trigger): UPDATE dan DELETE ditolak untuk SIAPA PUN,
--    termasuk akun admin database. INSTEAD OF membuat perintahnya tidak pernah dijalankan.
CREATE OR ALTER TRIGGER dbo.TR_AUDIT_LOGS_AppendOnly
ON dbo.AUDIT_LOGS
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    THROW 50010, 'AUDIT_LOGS bersifat append-only.', 1;
END;
GO

-- 4) Append-only lapis 2 (permission): akun aplikasi hanya boleh INSERT dan SELECT.
--    DENY mengalahkan GRANT dari role db_datawriter. Ganti 'praktikum_user' kalau nama
--    user database aplikasimu berbeda.
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'praktikum_user')
BEGIN
    DENY UPDATE, DELETE ON dbo.AUDIT_LOGS TO praktikum_user;
    GRANT SELECT, INSERT ON dbo.AUDIT_LOGS TO praktikum_user;
END
GO

-- Catatan: trigger tidak menangkap TRUNCATE TABLE. TRUNCATE butuh izin ALTER pada tabel,
-- yang tidak dimiliki akun aplikasi, jadi tetap aman dari sisi aplikasi.

-- Cek hasil
SELECT name, is_instead_of_trigger, is_disabled
FROM sys.triggers
WHERE parent_id = OBJECT_ID('dbo.AUDIT_LOGS');

SELECT dp.permission_name, dp.state_desc, pr.name AS grantee
FROM sys.database_permissions dp
JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
WHERE dp.major_id = OBJECT_ID('dbo.AUDIT_LOGS');
GO

