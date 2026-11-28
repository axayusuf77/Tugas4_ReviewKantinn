export interface AuditLogResponseDto {
  id: number;
  userId: number;
  /** Diambil dari tabel USERS lewat JOIN saat dibaca, tidak disimpan di AUDIT_LOGS. */
  userName: string | null;
  userEmail: string | null;
  action: string;
  targetTable: string;
  targetId: number;
  metadata: unknown;
  /** ISO 8601, UTC. */
  createdAt: string;
}

export interface AuditLogPageDto {
  items: AuditLogResponseDto[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
