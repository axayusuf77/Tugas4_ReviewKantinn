import type { DbExecutor } from '../db/transaction.ts';
import type { AuditLogPageDto, AuditLogResponseDto } from '../dtos/auditLogDto.ts';
import { NotFoundError } from '../errors/NotFoundError.ts';
import {
  AuditLogRepository,
  type AuditEntry,
  type AuditLogRow,
  type AuditLogStore,
} from '../repositories/auditLogRepository.ts';
import type { AuditLogQuery } from '../schemas/auditLogSchema.ts';
import type { AuthUser } from './tokenService.ts';

/** Info dari HTTP request. Diambil backend, tidak pernah dikirim oleh frontend. */
export interface RequestContext {
  ipAddress: string | null;
  userAgent: string | null;
}

export type AuthResult = 'success' | 'failed';

const MAX_USER_AGENT_LENGTH = 500;

/** Ambil ip dan user-agent dari request (dipanggil di controller). */
export function contextFromRequest(req: {
  ip?: string;
  get(name: string): string | undefined;
}): RequestContext {
  const userAgent = req.get('user-agent');
  return {
    ipAddress: req.ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
  };
}

function parseMetadata(raw: string | null): unknown {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function toIso(value: Date | string | null): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') {
    const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(value);
    return new Date(hasZone ? value : `${value.replace(' ', 'T')}Z`).toISOString();
  }
  return new Date(0).toISOString();
}

function toDto(row: AuditLogRow): AuditLogResponseDto {
  return {
    id: row.id,
    userId: row.userId,
    userName: row.userName,
    userEmail: row.userEmail,
    action: row.action,
    targetTable: row.targetTable,
    targetId: row.targetId,
    metadata: parseMetadata(row.metadata),
    createdAt: toIso(row.createdAt),
  };
}

export class AuditLogService {
  private store: AuditLogStore;

  constructor(store: AuditLogStore = new AuditLogRepository()) {
    this.store = store;
  }

  /**
   * Dipakai oleh mutasi data. Panggil di DALAM transaksi yang sama dengan
   * mutasinya; kalau gagal, error dilempar sehingga mutasinya ikut batal.
   */
  async record(entry: AuditEntry, executor?: DbExecutor): Promise<void> {
    await this.store.insert(entry, executor);
  }

  /** LOGIN bersifat best-effort: gagal menulis audit tidak boleh menggagalkan login. */
  async recordLogin(
    user: Pick<AuthUser, 'id' | 'role'>,
    ctx: RequestContext,
    result: AuthResult,
  ): Promise<void> {
    await this.recordAuth('LOGIN', user, ctx, result);
  }

  /** LOGOUT juga best-effort. */
  async recordLogout(
    user: Pick<AuthUser, 'id' | 'role'>,
    ctx: RequestContext,
    result: AuthResult = 'success',
  ): Promise<void> {
    await this.recordAuth('LOGOUT', user, ctx, result);
  }

  private async recordAuth(
    action: 'LOGIN' | 'LOGOUT',
    user: Pick<AuthUser, 'id' | 'role'>,
    ctx: RequestContext,
    result: AuthResult,
  ): Promise<void> {
    try {
      await this.record({
        userId: user.id,
        action,
        targetTable: 'USERS',
        targetId: user.id,
        // Sengaja tanpa password, token, atau cookie.
        metadata: {
          role: user.role,
          ip_address: ctx.ipAddress,
          user_agent: ctx.userAgent,
          result,
        },
      });
    } catch (error) {
      console.error(`Audit ${action} gagal dicatat:`, error);
    }
  }

  async list(query: AuditLogQuery): Promise<AuditLogPageDto> {
    const { rows, total } = await this.store.findPage(query);
    return {
      items: rows.map(toDto),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  async getById(id: number): Promise<AuditLogResponseDto> {
    const row = await this.store.findById(id);
    if (!row) throw new NotFoundError('Catatan audit tidak ditemukan');
    return toDto(row);
  }
}
