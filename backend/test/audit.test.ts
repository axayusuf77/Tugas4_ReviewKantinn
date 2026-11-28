import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';

import { createApp } from '../src/app.ts';
import { AuditLogService } from '../src/services/auditLogService.ts';
import { AuthService } from '../src/services/authService.ts';
import { StallService } from '../src/services/stallService.ts';
import { AuthController } from '../src/controllers/authController.ts';
import { StallController } from '../src/controllers/stallController.ts';
import { ReviewController } from '../src/controllers/reviewController.ts';
import { AuditLogController } from '../src/controllers/auditLogController.ts';
import { createAuthRouter } from '../src/routes/authRouter.ts';
import { createStallRouter } from '../src/routes/stallRouter.ts';
import { createAuditLogRouter } from '../src/routes/auditLogRouter.ts';
import * as fakes from './fakes.ts';

// Dibaca saat token dibuat/diverifikasi, jadi cukup diset sebelum tes berjalan.
process.env.JWT_SECRET = 'rahasia-khusus-tes-minimal-32-karakter!!';
process.env.JWT_EXPIRES_IN = '1h';

const db = new fakes.FakeDb();
const auditService = new AuditLogService(new fakes.FakeAuditStore(db));
const authService = new AuthService(fakes.fakeUserRepo(db) as never, auditService);
const stallService = new StallService(
  fakes.fakeStallRepo(db) as never,
  auditService,
  fakes.fakeTransaction(db),
);

const app = createApp({
  authRouter: createAuthRouter(new AuthController(authService)),
  stallRouter: createStallRouter(
    new StallController(stallService),
    new ReviewController({ createReview: async () => ({}) } as never),
  ),
  auditLogRouter: createAuditLogRouter(new AuditLogController(auditService)),
});

let server: Server;
let base = '';
const UA = 'TesAgent/1.0 (node:test)';

async function call(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; ua?: string } = {},
) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'user-agent': opts.ua ?? UA,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json };
}

async function login(email: string, password = 'Kantin12345') {
  return call('POST', '/auth/login', { body: { email, password } });
}

before(async () => {
  const hash = await bcrypt.hash('Kantin12345', 4);
  db.users = [
    { id: 1, name: 'Admin Kantin', email: 'admin@kantin.test', passwordHash: hash, role: 'admin' },
    { id: 2, name: 'Bu Tini', email: 'tini@kantin.test', passwordHash: hash, role: 'owner' },
    { id: 3, name: 'Bagas', email: 'bagas@student.test', passwordHash: hash, role: 'customer' },
  ];
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  db.audit = [];
  db.stalls = [];
  db.nextAuditId = 1;
  db.failAuditInsert = false;
  db.clock = () => new Date();
});

async function tokenOf(email: string) {
  const r = await login(email);
  assert.equal(r.status, 200);
  return r.json.data.token as string;
}

describe('D.1 LOGIN dan LOGOUT tercatat', () => {
  it('login sukses menyimpan role, ip_address, user_agent, result, target_id = id user', async () => {
    const r = await login('tini@kantin.test');
    assert.equal(r.status, 200);

    assert.equal(db.audit.length, 1);
    const row = db.audit[0];
    assert.equal(row.action, 'LOGIN');
    assert.equal(row.userId, 2);
    assert.equal(row.targetTable, 'USERS');
    assert.equal(row.targetId, 2);
    assert.equal(row.metadata?.role, 'owner');
    assert.equal(row.metadata?.user_agent, UA);
    assert.match(String(row.metadata?.ip_address), /127\.0\.0\.1|::1/);
    assert.equal(row.metadata?.result, 'success');
  });

  it('logout menyimpan LOGOUT dengan ip_address dan user_agent', async () => {
    const token = await tokenOf('admin@kantin.test');
    const r = await call('POST', '/auth/logout', { token, ua: 'LogoutAgent/9' });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'success');

    const row = db.audit.find((a) => a.action === 'LOGOUT')!;
    assert.ok(row);
    assert.equal(row.userId, 1);
    assert.equal(row.targetId, 1);
    assert.equal(row.metadata?.role, 'admin');
    assert.equal(row.metadata?.user_agent, 'LogoutAgent/9');
    assert.equal(row.metadata?.result, 'success');
    assert.ok(row.metadata?.ip_address);
  });

  it('login gagal (password salah, akun ada) dicatat result=failed dan tetap 401', async () => {
    const r = await login('tini@kantin.test', 'salahsalah1');
    assert.equal(r.status, 401);
    assert.equal(db.audit.length, 1);
    assert.equal(db.audit[0].metadata?.result, 'failed');
    assert.equal(db.audit[0].userId, 2);
  });

  it('email tidak terdaftar: 401 dan tidak ada baris audit (user_id wajib)', async () => {
    const r = await login('hantu@kantin.test');
    assert.equal(r.status, 401);
    assert.equal(db.audit.length, 0);
  });

  it('metadata tidak memuat password, token, atau cookie', async () => {
    await login('tini@kantin.test');
    await login('tini@kantin.test', 'salahsalah1');
    const dump = JSON.stringify(db.audit).toLowerCase();
    for (const forbidden of ['password', 'kantin12345', 'salahsalah1', 'token', 'cookie', 'bearer']) {
      assert.ok(!dump.includes(forbidden), `audit tidak boleh memuat "${forbidden}"`);
    }
  });

  it('logout tanpa token ditolak 401 dan tidak mencatat apa pun', async () => {
    const r = await call('POST', '/auth/logout');
    assert.equal(r.status, 401);
    assert.equal(db.audit.length, 0);
  });
});

describe('D.3 audit gagal tidak menggagalkan autentikasi (best-effort)', () => {
  it('logout tetap 200 walau penulisan audit error', async () => {
    const token = await tokenOf('admin@kantin.test');
    db.failAuditInsert = true;
    const r = await call('POST', '/auth/logout', { token });
    assert.equal(r.status, 200);
    assert.equal(db.audit.filter((a) => a.action === 'LOGOUT').length, 0);
  });

  it('login tetap 200 dan token tetap terbit walau audit error', async () => {
    db.failAuditInsert = true;
    const r = await login('admin@kantin.test');
    assert.equal(r.status, 200);
    assert.ok(r.json.data.token);
  });
});

describe('D.2 GET /api/audit-logs/:id', () => {
  it('200 dengan userName & userEmail dari join USERS, metadata berupa objek', async () => {
    const admin = await tokenOf('admin@kantin.test'); // audit id 1
    const r = await call('GET', '/audit-logs/1', { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'success');
    assert.deepEqual(Object.keys(r.json.data).sort(), [
      'action', 'createdAt', 'id', 'metadata', 'targetId', 'targetTable', 'userEmail', 'userId', 'userName',
    ]);
    assert.equal(r.json.data.userName, 'Admin Kantin');
    assert.equal(r.json.data.userEmail, 'admin@kantin.test');
    assert.equal(r.json.data.metadata.role, 'admin');
    assert.ok(!Number.isNaN(Date.parse(r.json.data.createdAt)));
  });

  it('id tidak ada → 404', async () => {
    const admin = await tokenOf('admin@kantin.test');
    const r = await call('GET', '/audit-logs/9999', { token: admin });
    assert.equal(r.status, 404);
    assert.equal(r.json.status, 'fail');
  });

  it('id bukan angka positif → 400 dengan errors[]', async () => {
    const admin = await tokenOf('admin@kantin.test');
    for (const bad of ['abc', '0', '-3']) {
      const r = await call('GET', `/audit-logs/${bad}`, { token: admin });
      assert.equal(r.status, 400, bad);
      assert.equal(r.json.errors[0].field, 'id');
    }
  });

  it('userName dan userEmail tidak disimpan di AUDIT_LOGS (hanya hasil join)', async () => {
    await tokenOf('admin@kantin.test');
    const stored = JSON.stringify(db.audit[0]);
    assert.ok(!stored.includes('Admin Kantin'));
    assert.ok(!stored.includes('admin@kantin.test'));
  });
});

describe('D.4 filter, pagination, validasi', () => {
  async function seed() {
    // 3 user login berurutan + 2 logout
    const a = await tokenOf('admin@kantin.test'); // id1 user1
    await tokenOf('tini@kantin.test'); // id2 user2
    await tokenOf('bagas@student.test'); // id3 user3
    await call('POST', '/auth/logout', { token: a }); // id4 user1
    return a;
  }

  it('filter userId', async () => {
    const admin = await seed();
    const r = await call('GET', '/audit-logs?userId=1', { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.pagination.total, 2);
    assert.ok(r.json.data.items.every((i: any) => i.userId === 1));
  });

  it('filter targetId', async () => {
    const admin = await seed();
    const r = await call('GET', '/audit-logs?targetId=2', { token: admin });
    assert.equal(r.json.data.pagination.total, 1);
    assert.equal(r.json.data.items[0].targetId, 2);
  });

  it('filter digabung AND (userId + action)', async () => {
    const admin = await seed();
    const r = await call('GET', '/audit-logs?userId=1&action=LOGOUT', { token: admin });
    assert.equal(r.json.data.pagination.total, 1);
    assert.equal(r.json.data.items[0].action, 'LOGOUT');
    const none = await call('GET', '/audit-logs?userId=2&action=LOGOUT', { token: admin });
    assert.equal(none.json.data.pagination.total, 0);
    assert.equal(none.json.data.pagination.totalPages, 0);
  });

  it('urutan created_at DESC lalu id DESC', async () => {
    const admin = await seed();
    const r = await call('GET', '/audit-logs', { token: admin });
    const ids = r.json.data.items.map((i: any) => i.id);
    assert.deepEqual(ids, [4, 3, 2, 1]);
  });

  it('pagination: totalPages dari baris terfilter dibagi pageSize, dibulatkan ke atas', async () => {
    const admin = await seed();
    const p1 = await call('GET', '/audit-logs?pageSize=3&page=1', { token: admin });
    assert.deepEqual(p1.json.data.pagination, { page: 1, pageSize: 3, total: 4, totalPages: 2 });
    assert.equal(p1.json.data.items.length, 3);
    const p2 = await call('GET', '/audit-logs?pageSize=3&page=2', { token: admin });
    assert.equal(p2.json.data.items.length, 1);
    const f = await call('GET', '/audit-logs?userId=1&pageSize=1', { token: admin });
    assert.equal(f.json.data.pagination.totalPages, 2); // 2 baris terfilter, bukan 4
  });

  it('from/to inklusif per hari (UTC)', async () => {
    const admin = await tokenOf('admin@kantin.test');
    db.clock = () => new Date('2026-11-10T23:59:59Z');
    await call('POST', '/auth/logout', { token: admin });
    db.clock = () => new Date('2026-11-11T00:00:00Z');
    await call('POST', '/auth/logout', { token: admin });
    const r = await call('GET', '/audit-logs?from=2026-11-10&to=2026-11-10&action=LOGOUT', { token: admin });
    assert.equal(r.json.data.pagination.total, 1);
    const both = await call('GET', '/audit-logs?from=2026-11-10&to=2026-11-11&action=LOGOUT', { token: admin });
    assert.equal(both.json.data.pagination.total, 2);
  });

  const badQueries: Array<[string, string]> = [
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['pageSize=0', 'pageSize'],
    ['pageSize=101', 'pageSize'],
    ['targetId=0', 'targetId'],
    ['targetId=abc', 'targetId'],
    ['userId=-5', 'userId'],
    ['userId=1.5', 'userId'],
    ['action=' + 'A'.repeat(51), 'action'],
    ['targetTable=' + 'B'.repeat(51), 'targetTable'],
    ['from=2026-02-30', 'from'],
    ['from=11-10-2026', 'from'],
    ['to=2026-13-01', 'to'],
    ['from=2026-11-12&to=2026-11-10', 'from'],
    ['foo=bar', 'foo'],
  ];
  for (const [qs, field] of badQueries) {
    it(`400 untuk ?${qs.slice(0, 30)}`, async () => {
      const admin = await tokenOf('admin@kantin.test');
      const r = await call('GET', `/audit-logs?${qs}`, { token: admin });
      assert.equal(r.status, 400);
      assert.equal(r.json.status, 'fail');
      assert.ok(typeof r.json.message === 'string');
      assert.ok(r.json.errors.some((e: any) => e.field === field && typeof e.message === 'string'));
    });
  }
});

describe('D.5 akses audit hanya admin', () => {
  it('tanpa token → 401 (list & detail)', async () => {
    assert.equal((await call('GET', '/audit-logs')).status, 401);
    assert.equal((await call('GET', '/audit-logs/1')).status, 401);
  });

  it('owner dan customer → 403 (list & detail)', async () => {
    for (const email of ['tini@kantin.test', 'bagas@student.test']) {
      const token = await tokenOf(email);
      assert.equal((await call('GET', '/audit-logs', { token })).status, 403, email);
      assert.equal((await call('GET', '/audit-logs/1', { token })).status, 403, email);
    }
  });

  it('tidak ada endpoint tulis: POST/PUT/PATCH/DELETE tidak bisa mengubah audit', async () => {
    const admin = await tokenOf('admin@kantin.test');
    const before = JSON.stringify(db.audit);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await call(method, '/audit-logs/1', { token: admin, body: { action: 'X' } });
      assert.equal(r.status, 404, method);
      const r2 = await call(method, '/audit-logs', { token: admin, body: { action: 'X' } });
      assert.equal(r2.status, 404, method);
    }
    assert.equal(JSON.stringify(db.audit), before);
  });

  it('juga tersedia di /api/v1/audit-logs', async () => {
    const admin = await tokenOf('admin@kantin.test');
    const res = await fetch(base.replace('/api', '/api/v1') + '/audit-logs', {
      headers: { authorization: `Bearer ${admin}` },
    });
    assert.equal(res.status, 200);
  });
});

describe('Bonus: audit STALLS atomik dengan mutasinya', () => {
  const stallBody = { name: 'Warung Uji', category: 'Makanan', location: 'Kantin A', description: 'x' };

  it('CREATE_STALL tercatat dengan snapshot after dan target_id = id warung', async () => {
    const owner = await tokenOf('tini@kantin.test');
    const r = await call('POST', '/stalls', { token: owner, body: stallBody });
    assert.equal(r.status, 201);
    const row = db.audit.find((a) => a.action === 'CREATE_STALL')!;
    assert.equal(row.targetTable, 'STALLS');
    assert.equal(row.targetId, r.json.data.id);
    assert.equal(row.userId, 2);
    assert.equal((row.metadata as any).after.name, 'Warung Uji');
  });

  it('UPDATE_STALL mencatat before, after, dan changed', async () => {
    const owner = await tokenOf('tini@kantin.test');
    const c = await call('POST', '/stalls', { token: owner, body: stallBody });
    const r = await call('PUT', `/stalls/${c.json.data.id}`, { token: owner, body: { name: 'Nama Baru' } });
    assert.equal(r.status, 200);
    const row = db.audit.find((a) => a.action === 'UPDATE_STALL')!;
    assert.equal((row.metadata as any).before.name, 'Warung Uji');
    assert.equal((row.metadata as any).after.name, 'Nama Baru');
    assert.deepEqual((row.metadata as any).changed, ['name']);
  });

  it('DELETE_STALL mencatat snapshot before', async () => {
    const owner = await tokenOf('tini@kantin.test');
    const admin = await tokenOf('admin@kantin.test');
    const c = await call('POST', '/stalls', { token: owner, body: stallBody });
    const r = await call('DELETE', `/stalls/${c.json.data.id}`, { token: admin });
    assert.equal(r.status, 200);
    const row = db.audit.find((a) => a.action === 'DELETE_STALL')!;
    assert.equal(row.userId, 1);
    assert.equal((row.metadata as any).before.name, 'Warung Uji');
  });

  it('kalau audit gagal, mutasi dibatalkan (rollback): warung tidak jadi dibuat', async () => {
    const owner = await tokenOf('tini@kantin.test');
    db.failAuditInsert = true;
    const r = await call('POST', '/stalls', { token: owner, body: stallBody });
    assert.equal(r.status, 500);
    assert.equal(db.stalls.length, 0);
    assert.equal(db.audit.filter((a) => a.action === 'CREATE_STALL').length, 0);
  });

  it('kalau mutasi ditolak (403), tidak ada audit yang tertulis', async () => {
    const owner = await tokenOf('tini@kantin.test');
    const other = db.stalls.push({ id: 50, ownerId: 99, name: 'Punya Orang', category: null, location: null, description: null, avgRating: '0.00', reviewCount: 0 });
    assert.ok(other);
    db.audit = [];
    const r = await call('PUT', '/stalls/50', { token: owner, body: { name: 'Curi' } });
    assert.equal(r.status, 403);
    assert.equal(db.audit.length, 0);
  });
});
