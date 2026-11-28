-- ============================================================
-- Tugas 5 - Bukti append-only: UPDATE dan DELETE langsung ke AUDIT_LOGS harus ditolak.
-- Jalankan SETELAH 05-audit-tugas5.sql, sebagai sa / pemilik database.
-- Screenshot hasil tab "Messages" sebagai bukti untuk laporan.
-- ============================================================
USE review_kantin;
SET NOCOUNT ON;

DECLARE @id INT = (SELECT TOP (1) id FROM dbo.AUDIT_LOGS ORDER BY id DESC);
DECLARE @before INT = (SELECT COUNT(*) FROM dbo.AUDIT_LOGS);
PRINT CONCAT('Baris AUDIT_LOGS sebelum uji : ', @before, ' (uji pada id=', @id, ')');

-- A) Lewat trigger (akun admin database) ------------------------------------
BEGIN TRY
    UPDATE dbo.AUDIT_LOGS SET action = N'DIUBAH' WHERE id = @id;
    PRINT 'UPDATE  : BERHASIL (SALAH, seharusnya ditolak)';
END TRY
BEGIN CATCH
    PRINT CONCAT('UPDATE  : DITOLAK -> [', ERROR_NUMBER(), '] ', ERROR_MESSAGE());
END CATCH;

BEGIN TRY
    DELETE FROM dbo.AUDIT_LOGS WHERE id = @id;
    PRINT 'DELETE  : BERHASIL (SALAH, seharusnya ditolak)';
END TRY
BEGIN CATCH
    PRINT CONCAT('DELETE  : DITOLAK -> [', ERROR_NUMBER(), '] ', ERROR_MESSAGE());
END CATCH;

-- B) Lewat permission (akun aplikasi 'praktikum_user') --------------------------------
BEGIN TRY
    EXECUTE AS USER = 'praktikum_user';
    UPDATE dbo.AUDIT_LOGS SET action = N'DIUBAH' WHERE id = @id;
    REVERT;
    PRINT 'UPDATE oleh praktikum_user : BERHASIL (SALAH)';
END TRY
BEGIN CATCH
    IF USER_NAME() = 'praktikum_user' REVERT;
    PRINT CONCAT('UPDATE oleh praktikum_user : DITOLAK -> [', ERROR_NUMBER(), '] ', ERROR_MESSAGE());
END CATCH;

BEGIN TRY
    EXECUTE AS USER = 'praktikum_user';
    DELETE FROM dbo.AUDIT_LOGS WHERE id = @id;
    REVERT;
    PRINT 'DELETE oleh praktikum_user : BERHASIL (SALAH)';
END TRY
BEGIN CATCH
    IF USER_NAME() = 'praktikum_user' REVERT;
    PRINT CONCAT('DELETE oleh praktikum_user : DITOLAK -> [', ERROR_NUMBER(), '] ', ERROR_MESSAGE());
END CATCH;

-- C) Data tidak berubah ---------------------------------------------------------
DECLARE @after INT = (SELECT COUNT(*) FROM dbo.AUDIT_LOGS);
PRINT CONCAT('Baris AUDIT_LOGS setelah uji : ', @after,
             CASE WHEN @after = @before THEN '  (sama, data utuh)' ELSE '  (BERUBAH!)' END);

-- D) INSERT tetap boleh (append) ------------------------------------------------
-- Tidak dijalankan di sini supaya data tidak bertambah. Login lewat aplikasi sudah membuktikannya.

SELECT TOP (5) id, user_id, action, target_table, target_id, created_at
FROM dbo.AUDIT_LOGS ORDER BY created_at DESC, id DESC;

