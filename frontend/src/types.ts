export type UserRole = 'admin' | 'owner' | 'customer'

export interface User {
  id: number
  name: string
  email: string
  role: UserRole
}

export interface Stall {
  id: number
  ownerId: number
  name: string
  category: string | null
  location: string | null
  description: string | null
  avgRating: number
  reviewCount: number
  isPopular: boolean
}

export interface PageMeta {
  page: number
  limit: number
  total: number
}

export interface StallQuery {
  search?: string
  category?: string
  page?: number
  limit?: number
}

/** Isi body POST/PUT /stalls. ownerId sengaja tidak ada: server mengambilnya dari token. */
export interface StallPayload {
  name: string
  category: string | null
  location: string | null
  description: string | null
}

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
}

export interface LoginResult {
  token: string
  tokenType: 'Bearer'
  expiresIn: string
  user: User
}

/* ----------------------------- Audit log ----------------------------- */

/** Satu catatan audit. userName dan userEmail berasal dari JOIN ke USERS di backend. */
export interface AuditLog {
  id: number
  userId: number
  userName: string | null
  userEmail: string | null
  action: string
  targetTable: string
  targetId: number
  /** Objek JSON; LOGIN/LOGOUT berisi role, ip_address, user_agent, result. */
  metadata: unknown
  createdAt: string
}

export interface AuditPagination {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface AuditLogList {
  items: AuditLog[]
  pagination: AuditPagination
}

export interface AuditLogFilters {
  page?: number
  pageSize?: number
  action?: string
  targetTable?: string
  targetId?: string
  userId?: string
  from?: string
  to?: string
}
