-- ============================================================
-- Tugas 5 - Bukti catatan audit benar-benar tersimpan di database (bukan hanya tampil di frontend).
-- Jalankan setelah login/logout lewat aplikasi, lalu screenshot hasilnya.
-- ============================================================
USE review_kantin;

-- 20 catatan terbaru, lengkap dengan ip_address, user_agent, dan result dari metadata JSON
SELECT TOP (20)
    a.id,
    a.created_at AS created_at_utc,
    u.email,
    a.action,
    a.target_table,
    a.target_id,
    JSON_VALUE(a.metadata, '$.role')       AS role,
    JSON_VALUE(a.metadata, '$.result')     AS result,
    JSON_VALUE(a.metadata, '$.ip_address') AS ip_address,
    JSON_VALUE(a.metadata, '$.user_agent') AS user_agent,
    a.metadata
FROM dbo.AUDIT_LOGS a
LEFT JOIN dbo.USERS u ON u.id = a.user_id
ORDER BY a.created_at DESC, a.id DESC;

-- Ringkasan per aksi
SELECT action, COUNT(*) AS jumlah FROM dbo.AUDIT_LOGS GROUP BY action ORDER BY jumlah DESC;
