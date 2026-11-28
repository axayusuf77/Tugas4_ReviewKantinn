import {
  StallRepository,
  type FindAllParams,
} from '../repositories/stallRepository.ts';
import type { StallResponseDto } from '../dtos/stallDto.ts';
import { ForbiddenError } from '../errors/ForbiddenError.ts';
import { NotFoundError } from '../errors/NotFoundError.ts';
import { withTransaction, type TransactionRunner } from '../db/transaction.ts';
import { AuditLogService } from './auditLogService.ts';
import type { AuthUser } from './tokenService.ts';
import type { CreateStallInput, UpdateStallInput } from '../schemas/stallSchema.ts';

type StallRow = NonNullable<Awaited<ReturnType<StallRepository['findById']>>>;

/** Isi snapshot untuk audit: hanya kolom bisnis, tanpa data sensitif. */
function snapshot(row: StallRow) {
  return {
    name: row.name,
    category: row.category,
    location: row.location,
    description: row.description,
    ownerId: row.ownerId,
  };
}

function changedFields(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.keys(after).filter((key) => before[key] !== after[key]);
}

export class StallService {
  private stallRepository: StallRepository;
  private auditLogService: AuditLogService;
  private runInTransaction: TransactionRunner;

  constructor(
    stallRepository: StallRepository = new StallRepository(),
    auditLogService: AuditLogService = new AuditLogService(),
    runInTransaction: TransactionRunner = withTransaction,
  ) {
    this.stallRepository = stallRepository;
    this.auditLogService = auditLogService;
    this.runInTransaction = runInTransaction;
  }

  private toDto(row: StallRow): StallResponseDto {
    const avgRating = Number(row.avgRating);
    return {
      id: row.id,
      ownerId: row.ownerId,
      name: row.name,
      category: row.category,
      location: row.location,
      description: row.description,
      avgRating,
      reviewCount: row.reviewCount,
      isPopular: avgRating >= 4.7,
    };
  }

  async getAllStalls(params: FindAllParams) {
    const { rows, total } = await this.stallRepository.findAll(params);
    return { data: rows.map((row) => this.toDto(row)), total };
  }

  async getStallById(id: number): Promise<StallResponseDto> {
    const row = await this.stallRepository.findById(id);
    if (!row) throw new NotFoundError('Warung tidak ditemukan');
    return this.toDto(row);
  }

  /** Warung dan catatan audit-nya ditulis dalam satu transaksi. */
  async createStall(input: CreateStallInput, user: AuthUser): Promise<StallResponseDto> {
    return this.runInTransaction(async (tx) => {
      const row = await this.stallRepository.create({ ...input, ownerId: user.id }, tx);
      if (!row) throw new NotFoundError('Warung gagal dibuat');

      await this.auditLogService.record(
        {
          userId: user.id,
          action: 'CREATE_STALL',
          targetTable: 'STALLS',
          targetId: row.id,
          metadata: { after: snapshot(row) },
        },
        tx,
      );
      return this.toDto(row);
    });
  }

  async updateStall(
    id: number,
    input: UpdateStallInput,
    user: AuthUser,
  ): Promise<StallResponseDto> {
    return this.runInTransaction(async (tx) => {
      // Snapshot "before" diambil di dalam transaksi, sebelum data diubah.
      const before = await this.stallRepository.findById(id, tx);
      if (!before) throw new NotFoundError('Warung tidak ditemukan');
      if (user.role !== 'admin' && before.ownerId !== user.id) {
        throw new ForbiddenError('Kamu hanya bisa mengubah warung milikmu sendiri');
      }

      const beforeSnap = snapshot(before);

      const row = await this.stallRepository.update(id, input, tx);
      if (!row) throw new NotFoundError('Warung tidak ditemukan');

      const afterSnap = snapshot(row);
      await this.auditLogService.record(
        {
          userId: user.id,
          action: 'UPDATE_STALL',
          targetTable: 'STALLS',
          targetId: row.id,
          metadata: {
            before: beforeSnap,
            after: afterSnap,
            changed: changedFields(beforeSnap, afterSnap),
          },
        },
        tx,
      );
      return this.toDto(row);
    });
  }

  async deleteStall(id: number, user: AuthUser): Promise<StallResponseDto> {
    return this.runInTransaction(async (tx) => {
      const row = await this.stallRepository.remove(id, tx);
      if (!row) throw new NotFoundError('Warung tidak ditemukan');

      await this.auditLogService.record(
        {
          userId: user.id,
          action: 'DELETE_STALL',
          targetTable: 'STALLS',
          targetId: row.id,
          metadata: { before: snapshot(row) },
        },
        tx,
      );
      return this.toDto(row);
    });
  }
}
