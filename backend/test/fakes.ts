// Database palsu di memori untuk tes tanpa SQL Server.
// Perilakunya meniru SQL asli: filter AND, urutan created_at DESC + id DESC,
// paginasi, join USERS, dan transaksi yang bisa rollback.
import type { AuditEntry, AuditLogRow, AuditLogStore } from '../src/repositories/auditLogRepository.ts';
import type { AuditLogQuery } from '../src/schemas/auditLogSchema.ts';
import type { TransactionRunner } from '../src/db/transaction.ts';

export interface FakeUser {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'owner' | 'customer';
}

export interface FakeStall {
  id: number;
  ownerId: number;
  name: string;
  category: string | null;
  location: string | null;
  description: string | null;
  avgRating: string;
  reviewCount: number;
}

export class FakeDb {
  users: FakeUser[] = [];
  audit: Array<AuditEntry & { id: number; createdAt: Date }> = [];
  stalls: FakeStall[] = [];
  nextAuditId = 1;
  nextStallId = 1;
  /** Isi untuk mensimulasikan kegagalan penulisan audit. */
  failAuditInsert = false;
  clock = () => new Date();
}

export class FakeAuditStore implements AuditLogStore {
  constructor(private db: FakeDb) {}

  async insert(entry: AuditEntry): Promise<void> {
    if (this.db.failAuditInsert) throw new Error('simulasi: insert AUDIT_LOGS gagal');
    this.db.audit.push({ ...entry, id: this.db.nextAuditId++, createdAt: this.db.clock() });
  }

  private toRow(a: FakeDb['audit'][number]): AuditLogRow {
    const user = this.db.users.find((u) => u.id === a.userId);
    return {
      id: a.id,
      userId: a.userId,
      userName: user?.name ?? null,
      userEmail: user?.email ?? null,
      action: a.action,
      targetTable: a.targetTable,
      targetId: a.targetId,
      metadata: a.metadata ? JSON.stringify(a.metadata) : null,
      createdAt: a.createdAt,
    };
  }

  async findPage(q: AuditLogQuery) {
    const fromMs = q.from ? Date.parse(`${q.from}T00:00:00Z`) : undefined;
    const toMs = q.to ? Date.parse(`${q.to}T00:00:00Z`) + 86_400_000 : undefined;

    const filtered = this.db.audit
      .filter((a) => q.action === undefined || a.action === q.action)
      .filter((a) => q.targetTable === undefined || a.targetTable === q.targetTable)
      .filter((a) => q.targetId === undefined || a.targetId === q.targetId)
      .filter((a) => q.userId === undefined || a.userId === q.userId)
      .filter((a) => fromMs === undefined || a.createdAt.getTime() >= fromMs)
      .filter((a) => toMs === undefined || a.createdAt.getTime() < toMs)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id);

    const start = (q.page - 1) * q.pageSize;
    return {
      rows: filtered.slice(start, start + q.pageSize).map((a) => this.toRow(a)),
      total: filtered.length,
    };
  }

  async findById(id: number) {
    const found = this.db.audit.find((a) => a.id === id);
    return found ? this.toRow(found) : undefined;
  }
}

export function fakeUserRepo(db: FakeDb) {
  return {
    findByEmail: async (email: string) => db.users.find((u) => u.email === email),
  };
}

export function fakeStallRepo(db: FakeDb) {
  return {
    findAll: async () => ({ rows: db.stalls, total: db.stalls.length }),
    findById: async (id: number) => db.stalls.find((s) => s.id === id),
    create: async (input: Partial<FakeStall> & { ownerId: number; name: string }) => {
      const row: FakeStall = {
        id: db.nextStallId++,
        ownerId: input.ownerId,
        name: input.name,
        category: input.category ?? null,
        location: input.location ?? null,
        description: input.description ?? null,
        avgRating: '0.00',
        reviewCount: 0,
      };
      db.stalls.push(row);
      return row;
    },
    update: async (id: number, input: Partial<FakeStall>) => {
      const row = db.stalls.find((s) => s.id === id);
      if (!row) return undefined;
      Object.assign(row, input);
      return row;
    },
    remove: async (id: number) => {
      const i = db.stalls.findIndex((s) => s.id === id);
      return i === -1 ? undefined : db.stalls.splice(i, 1)[0];
    },
  };
}

/** Transaksi palsu: kalau callback melempar error, isi "tabel" dikembalikan seperti semula. */
export function fakeTransaction(db: FakeDb): TransactionRunner {
  return async (work) => {
    const saved = {
      audit: structuredClone(db.audit),
      stalls: structuredClone(db.stalls),
    };
    try {
      return await work({} as never);
    } catch (error) {
      db.audit = saved.audit;
      db.stalls = saved.stalls;
      throw error;
    }
  };
}
