import type { AuditLog } from '../types'

const ACTION_LABEL: Record<string, string> = {
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  CREATE_STALL: 'Tambah warung',
  UPDATE_STALL: 'Ubah warung',
  DELETE_STALL: 'Hapus warung',
  CREATE_REVIEW: 'Tambah ulasan',
}

export const ACTION_OPTIONS = Object.keys(ACTION_LABEL)
export const TARGET_OPTIONS = ['USERS', 'STALLS', 'REVIEWS']

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action
}

export type ActionTone = 'auth' | 'create' | 'update' | 'delete' | 'neutral'

export function actionTone(action: string): ActionTone {
  if (action === 'LOGIN' || action === 'LOGOUT') return 'auth'
  if (action.startsWith('CREATE_')) return 'create'
  if (action.startsWith('UPDATE_')) return 'update'
  if (action.startsWith('DELETE_')) return 'delete'
  return 'neutral'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** Field penting untuk LOGIN/LOGOUT yang tersimpan di metadata. */
export function authMeta(log: Pick<AuditLog, 'metadata'>) {
  const meta = asRecord(log.metadata)
  return {
    role: textOf(meta?.role),
    ipAddress: textOf(meta?.ip_address),
    userAgent: textOf(meta?.user_agent),
    result: textOf(meta?.result),
  }
}

/** Ringkasan satu baris untuk tabel. */
export function describeMetadata(log: AuditLog): string {
  const meta = asRecord(log.metadata)
  if (!meta) return '-'

  if (log.action === 'LOGIN' || log.action === 'LOGOUT') {
    const { role, result, ipAddress } = authMeta(log)
    return [role && `Role ${role}`, result, ipAddress].filter(Boolean).join(' · ') || '-'
  }

  if (Array.isArray(meta.changed)) {
    return meta.changed.length > 0 ? `Field: ${meta.changed.join(', ')}` : 'Tidak ada field berubah'
  }

  for (const key of ['after', 'before']) {
    const part = asRecord(meta[key])
    const name = textOf(part?.name)
    if (name) return name
  }

  return 'Lihat detail'
}

export function formatMetadata(metadata: unknown): string {
  if (metadata === null || metadata === undefined) return 'Tidak ada metadata.'
  if (typeof metadata === 'string') return metadata

  try {
    return JSON.stringify(metadata, null, 2)
  } catch {
    return String(metadata)
  }
}

const dateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'medium',
})

/** Waktu disimpan UTC di database; di layar ditampilkan dalam zona waktu browser. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTime.format(date)
}
