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

process.env.JWT_SECRET = 'mock-secret-mock-secret-mock-secret-1234';
async function main() {
const db = new fakes.FakeDb();
const hash = await bcrypt.hash('Kantin12345', 4);
db.users = [
  { id: 1, name: 'Admin Kantin', email: 'admin@kantin.test', passwordHash: hash, role: 'admin' },
  { id: 2, name: 'Bu Tini', email: 'tini@kantin.test', passwordHash: hash, role: 'owner' },
  { id: 3, name: 'Bagas', email: 'bagas@student.test', passwordHash: hash, role: 'customer' },
];
db.stalls = [{ id: 1, ownerId: 2, name: 'Warung Bu Tini', category: 'Makanan', location: 'A', description: 'x', avgRating: '4.50', reviewCount: 3 }];
const audit = new AuditLogService(new fakes.FakeAuditStore(db));
const uas = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Safari/605.1.15'];
let t = Date.parse('2026-11-20T01:00:00Z');
for (let i = 0; i < 27; i++) {
  const u = db.users[i % 3];
  db.clock = () => new Date((t += 3_600_000 * 2.3));
  const ctx = { ipAddress: i % 2 ? '::1' : '::ffff:127.0.0.1', userAgent: uas[i % 2] };
  if (i % 5 === 4) {
    await audit.record({ userId: u.id, action: 'UPDATE_STALL', targetTable: 'STALLS', targetId: 1, metadata: { before: { name: 'Warung Bu Tini' }, after: { name: 'Warung Bu Tini 2' }, changed: ['name'] } });
  } else if (i % 2) await audit.recordLogout(u, ctx);
  else await audit.recordLogin(u, ctx, i % 7 === 0 ? 'failed' : 'success');
}
db.clock = () => new Date();
const authService = new AuthService(fakes.fakeUserRepo(db) as never, audit);
const stallService = new StallService(fakes.fakeStallRepo(db) as never, audit, fakes.fakeTransaction(db));
const app = createApp({
  authRouter: createAuthRouter(new AuthController(authService)),
  stallRouter: createStallRouter(new StallController(stallService), new ReviewController({} as never)),
  auditLogRouter: createAuditLogRouter(new AuditLogController(audit)),
});
app.listen(3000, () => console.log('mock backend :3000'));
}
void main();
