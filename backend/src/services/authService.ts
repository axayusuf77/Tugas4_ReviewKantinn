import bcrypt from 'bcryptjs';
import { UserRepository } from '../repositories/userRepository.ts';
import { AuditLogService, type RequestContext } from './auditLogService.ts';
import { signToken, type AuthUser } from './tokenService.ts';
import { AppError } from '../errors/AppError.ts';
import { UnauthorizedError } from '../errors/UnauthorizedError.ts';
import type { LoginInput, RegisterInput } from '../schemas/authSchema.ts';
import type { AuthUserDto, LoginResponseDto } from '../dtos/authDto.ts';

type UserRow = NonNullable<Awaited<ReturnType<UserRepository['findByEmail']>>>;

function getSaltRounds(): number {
  return Number(process.env.BCRYPT_SALT_ROUNDS ?? 10);
}

export class AuthService {
  private userRepository: UserRepository;
  private auditLogService: AuditLogService;

  constructor(
    userRepository: UserRepository = new UserRepository(),
    auditLogService: AuditLogService = new AuditLogService(),
  ) {
    this.userRepository = userRepository;
    this.auditLogService = auditLogService;
  }

  private toDto(row: UserRow): AuthUserDto {
    return { id: row.id, name: row.name, email: row.email, role: row.role };
  }

  async register(input: RegisterInput): Promise<AuthUserDto> {
    const existing = await this.userRepository.findByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(input.password, getSaltRounds());
    const row = await this.userRepository.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'customer',
    });
    if (!row) throw new AppError(500, 'User gagal dibuat');

    return this.toDto(row);
  }

  async login(input: LoginInput, ctx: RequestContext): Promise<LoginResponseDto> {
    const row = await this.userRepository.findByEmail(input.email);
    // Email tidak terdaftar: tidak ada user_id untuk dicatat (kolom user_id wajib), jadi tidak diaudit.
    if (!row) throw new UnauthorizedError('Email atau password salah');

    const user: AuthUser = this.toDto(row);

    const passwordValid = await bcrypt.compare(input.password, row.passwordHash);
    if (!passwordValid) {
      // Percobaan gagal pada akun yang ada tetap dicatat (best-effort).
      await this.auditLogService.recordLogin(user, ctx, 'failed');
      throw new UnauthorizedError('Email atau password salah');
    }

    await this.auditLogService.recordLogin(user, ctx, 'success');
    return {
      token: signToken(user),
      tokenType: 'Bearer',
      expiresIn: process.env.JWT_EXPIRES_IN ?? '2h',
      user,
    };
  }

  /**
   * JWT bersifat stateless, jadi "logout" di server berarti mencatat kejadiannya.
   * Token dibuang oleh klien. Kegagalan audit tidak menggagalkan logout.
   */
  async logout(user: AuthUser, ctx: RequestContext): Promise<void> {
    await this.auditLogService.recordLogout(user, ctx, 'success');
  }
}
