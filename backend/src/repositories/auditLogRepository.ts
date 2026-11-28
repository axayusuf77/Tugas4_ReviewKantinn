import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { auditLogs, users } from '../db/schema.ts';
import type { DbExecutor } from '../db/transaction.ts';
import type { AuditLogQuery } from '../schemas/auditLogSchema.ts';

/** Satu catatan audit yang akan ditulis. userId selalu berasal dari hasil autentikasi. */
export interface AuditEntry {
  userId: number;
  action: string;
  targetTable: string;
  targetId: number;
  metadata?: Record<string, unknown> | null;
}

/** Baris hasil baca: userName dan userEmail berasal dari JOIN ke USERS. */
export interface AuditLogRow {
  id: number;
  userId: number;
  userName: string | null;
  userEmail: string | null;
  action: string;
  targetTable: string;
  targetId: number;
  metadata: string | null;
  createdAt: Date | string | null;
}

/** Kontrak penyimpanan audit. Repository asli memakai SQL Server; tes memakai versi memori. */
export interface AuditLogStore {
  insert(entry: AuditEntry, executor?: DbExecutor): Promise<void>;
  findPage(query: AuditLogQuery): Promise<{ rows: AuditLogRow[]; total: number }>;
  findById(id: number): Promise<AuditLogRow | undefined>;
}

const selection = {
  id: auditLogs.id,
  userId: auditLogs.userId,
  userName: users.name,
  userEmail: users.email,
  action: auditLogs.action,
  targetTable: auditLogs.targetTable,
  targetId: auditLogs.targetId,
  metadata: auditLogs.metadata,
  createdAt: auditLogs.createdAt,
};

function buildConditions(query: AuditLogQuery): SQL | undefined {
  const conditions: SQL[] = [];

  // Semua nilai masuk sebagai parameter query, tidak pernah digabung ke teks SQL.
  if (query.action !== undefined) conditions.push(eq(auditLogs.action, query.action));
  if (query.targetTable !== undefined) {
    conditions.push(eq(auditLogs.targetTable, query.targetTable));
  }
  if (query.targetId !== undefined) conditions.push(eq(auditLogs.targetId, query.targetId));
  if (query.userId !== undefined) conditions.push(eq(auditLogs.userId, query.userId));

  // created_at disimpan UTC. Batas bawah inklusif, batas atas = awal hari berikutnya (eksklusif),
  // sehingga seluruh hari "to" ikut masuk.
  if (query.from !== undefined) {
    conditions.push(sql`${auditLogs.createdAt} >= CAST(${query.from} AS DATETIME2(0))`);
  }
  if (query.to !== undefined) {
    conditions.push(
      sql`${auditLogs.createdAt} < DATEADD(DAY, 1, CAST(${query.to} AS DATETIME2(0)))`,
    );
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export class AuditLogRepository implements AuditLogStore {
  /**
   * Tambah satu baris audit. Kalau `executor` berupa transaksi, baris ini ikut
   * di-commit/rollback bersama mutasi bisnisnya.
   */
  async insert(entry: AuditEntry, executor?: DbExecutor): Promise<void> {
    const db = executor ?? (await getDb());
    await db.insert(auditLogs).values({
      userId: entry.userId,
      action: entry.action,
      targetTable: entry.targetTable,
      targetId: entry.targetId,
      metadata: entry.metadata ? JSON.stringify(entry.metadata) : null,
    });
  }

  async findPage(query: AuditLogQuery) {
    const db = await getDb();
    const where = buildConditions(query);
    const offset = (query.page - 1) * query.pageSize;

    // Pagination dikerjakan database: ORDER BY + OFFSET ... FETCH NEXT.
    const rows = await db
      .select(selection)
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .offset(offset)
      .fetch(query.pageSize);

    // total dihitung dari baris yang lolos filter, bukan seluruh isi tabel.
    const totals = await db.select({ total: count() }).from(auditLogs).where(where);

    return { rows: rows as AuditLogRow[], total: Number(totals[0]?.total ?? 0) };
  }

  async findById(id: number) {
    const db = await getDb();
    const rows = await db
      .select(selection)
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(eq(auditLogs.id, id));
    return rows[0] as AuditLogRow | undefined;
  }
}
