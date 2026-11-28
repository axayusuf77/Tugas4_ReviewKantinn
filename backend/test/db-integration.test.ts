// Tes terhadap SQL Server SUNGGUHAN (bukan database palsu).
// Membuktikan catatan audit benar-benar tersimpan di tabel AUDIT_LOGS dan bahwa
// UPDATE/DELETE langsung ke tabel ditolak.
//
// Prasyarat: backend/.env terisi, db/02..05 sudah dijalankan, akun demo (db/04) ada.
// Jalankan:   RUN_DB_TESTS=1 npm run test:db      (PowerShell: $env:RUN_DB_TESTS=1; npm run test:db)
import 'dotenv/config';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import mssql from 'mssql';
import { createApp } from '../src/app.ts';

const enabled = process.env.RUN_DB_TESTS === '1';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Kantin12345';
const UA = 'DbIntegrationTest/1.0';

describe('Integrasi SQL Server: audit tersimpan & append-only', { skip: !enabled && 'set RUN_DB_TESTS=1' }, () => {
  let server: Server;
  let base = '';
  let pool: mssql.ConnectionPool;

  async function api(method: string, path: string, token?: string) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'user-agent': UA,
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: path === '/auth/login' ? JSON.stringify({ email: 'admin@kantin.test', password: PASSWORD }) : undefined,
    });
    return { status: res.status, json: (await res.json()) as any };
  }

  before(async () => {
    pool = await mssql.connect({
      server: process.env.DB_SERVER ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 1433),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      options: {
        encrypt: process.env.DB_ENCRYPT === 'true',
        trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
      },
    });
    server = await new Promise<Server>((resolve) => {
      const s = createApp().listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.close();
  });

  async function latest(action: string) {
    const r = await pool
      .request()
      .input('action', mssql.NVarChar(50), action)
      .query(
        `SELECT TOP (1) id, user_id, action, target_table, target_id, metadata
         FROM dbo.AUDIT_LOGS WHERE action = @action ORDER BY created_at DESC, id DESC`,
      );
    return r.recordset[0];
  }

  it('LOGIN lalu LOGOUT benar-benar masuk tabel AUDIT_LOGS (dibaca langsung dari DB)', async () => {
    const login = await api('POST', '/auth/login');
    assert.equal(login.status, 200);
    const token = login.json.data.token as string;
    const userId = login.json.data.user.id as number;

    const loginRow = await latest('LOGIN');
    assert.equal(loginRow.user_id, userId);
    assert.equal(loginRow.target_id, userId);
    assert.equal(JSON.parse(loginRow.metadata).user_agent, UA);

    const logout = await api('POST', '/auth/logout', token);
    assert.equal(logout.status, 200);

    const row = await latest('LOGOUT');
    const meta = JSON.parse(row.metadata);
    assert.equal(row.user_id, userId);
    assert.equal(row.target_table, 'USERS');
    assert.equal(row.target_id, userId);
    assert.equal(meta.role, 'admin');
    assert.equal(meta.user_agent, UA);
    assert.equal(meta.result, 'success');
    assert.ok(meta.ip_address);

    // Lewat API: detail harus cocok dengan baris di DB
    const t2 = (await api('POST', '/auth/login')).json.data.token as string;
    const detail = await api('GET', `/audit-logs/${row.id}`, t2);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.action, 'LOGOUT');
    assert.equal(detail.json.data.userEmail, 'admin@kantin.test');
    assert.equal((await api('GET', '/audit-logs/2147483647', t2)).status, 404);
  });

  it('UPDATE langsung ke AUDIT_LOGS ditolak', async () => {
    const row = await latest('LOGOUT');
    await assert.rejects(
      pool.request().input('id', mssql.Int, row.id).query(`UPDATE dbo.AUDIT_LOGS SET action = N'DIUBAH' WHERE id = @id`),
      (err: any) => [229, 50010].includes(err.number),
    );
    assert.equal((await latest('LOGOUT')).action, 'LOGOUT');
  });

  it('DELETE langsung ke AUDIT_LOGS ditolak', async () => {
    const row = await latest('LOGOUT');
    await assert.rejects(
      pool.request().input('id', mssql.Int, row.id).query(`DELETE FROM dbo.AUDIT_LOGS WHERE id = @id`),
      (err: any) => [229, 50010].includes(err.number),
    );
    const still = await pool.request().input('id', mssql.Int, row.id).query(`SELECT COUNT(*) AS n FROM dbo.AUDIT_LOGS WHERE id = @id`);
    assert.equal(still.recordset[0].n, 1);
  });
});
