import { ReviewRepository } from '../repositories/reviewRepository.ts';
import { StallRepository } from '../repositories/stallRepository.ts';
import type { ReviewResponseDto } from '../dtos/reviewDto.ts';
import { AppError } from '../errors/AppError.ts';
import { NotFoundError } from '../errors/NotFoundError.ts';
import { withTransaction, type TransactionRunner } from '../db/transaction.ts';
import { AuditLogService } from './auditLogService.ts';
import type { CreateReviewInput } from '../schemas/reviewSchema.ts';

type ReviewRow = NonNullable<Awaited<ReturnType<ReviewRepository['create']>>>;

export class ReviewService {
  private reviewRepository: ReviewRepository;
  private stallRepository: StallRepository;
  private auditLogService: AuditLogService;
  private runInTransaction: TransactionRunner;

  constructor(
    reviewRepository: ReviewRepository = new ReviewRepository(),
    stallRepository: StallRepository = new StallRepository(),
    auditLogService: AuditLogService = new AuditLogService(),
    runInTransaction: TransactionRunner = withTransaction,
  ) {
    this.reviewRepository = reviewRepository;
    this.stallRepository = stallRepository;
    this.auditLogService = auditLogService;
    this.runInTransaction = runInTransaction;
  }

  private toDto(row: ReviewRow): ReviewResponseDto {
    return {
      id: row.id,
      stallId: row.stallId,
      userId: row.userId,
      rating: row.rating,
      comment: row.comment,
      likeCount: row.likeCount,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    };
  }

  async createReview(
    stallId: number,
    userId: number,
    input: CreateReviewInput,
  ): Promise<ReviewResponseDto> {
    const stall = await this.stallRepository.findById(stallId);
    if (!stall) throw new NotFoundError('Warung tidak ditemukan');

    const existing = await this.reviewRepository.findByStallAndUser(stallId, userId);
    if (existing) {
      throw new AppError(409, 'Kamu sudah pernah memberi review untuk warung ini');
    }

    // Review, ringkasan rating warung, dan audit: satu transaksi.
    return this.runInTransaction(async (tx) => {
      const row = await this.reviewRepository.create(
        {
          stallId,
          userId,
          rating: input.rating,
          comment: input.comment ?? null,
        },
        tx,
      );
      if (!row) throw new AppError(500, 'Review gagal disimpan');

      await this.reviewRepository.refreshStallSummary(stallId, tx);
      await this.auditLogService.record(
        {
          userId,
          action: 'CREATE_REVIEW',
          targetTable: 'REVIEWS',
          targetId: row.id,
          metadata: { after: { stallId, rating: row.rating, comment: row.comment } },
        },
        tx,
      );
      return this.toDto(row);
    });
  }
}