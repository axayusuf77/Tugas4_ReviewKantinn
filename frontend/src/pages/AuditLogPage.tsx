import { Eye, ShieldCheck } from 'lucide-react'
import { useCallback, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AuditDetailDialog } from '../components/AuditDetailDialog'
import { Pagination } from '../components/Pagination'
import { Field, Spinner, StateMessage } from '../components/ui'
import { getAuditLogs } from '../lib/api'
import {
  ACTION_OPTIONS,
  TARGET_OPTIONS,
  actionLabel,
  actionTone,
  describeMetadata,
  formatDateTime,
} from '../lib/audit'
import { getFieldErrors } from '../lib/errors'
import { useQuery } from '../lib/useQuery'

const PAGE_SIZE = 10
const FILTER_KEYS = ['userId', 'targetId', 'action', 'targetTable', 'from', 'to'] as const
type FilterKey = (typeof FILTER_KEYS)[number]
type Draft = Record<FilterKey, string>

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : 1
}

export function AuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Filter yang sedang berlaku + halaman ada di URL (tahan refresh dan tombol back).
  const applied: Draft = {
    userId: searchParams.get('userId') ?? '',
    targetId: searchParams.get('targetId') ?? '',
    action: searchParams.get('action') ?? '',
    targetTable: searchParams.get('targetTable') ?? '',
    from: searchParams.get('from') ?? '',
    to: searchParams.get('to') ?? '',
  }
  const page = parsePage(searchParams.get('page'))
  const appliedKey = FILTER_KEYS.map((key) => applied[key]).join('|')

  // Isi form (draft) baru dikirim saat tombol Terapkan ditekan.
  const [draft, setDraft] = useState<Draft>(applied)
  const [syncedKey, setSyncedKey] = useState(appliedKey)
  if (syncedKey !== appliedKey) {
    setSyncedKey(appliedKey)
    setDraft(applied)
  }

  const [detailId, setDetailId] = useState<number | null>(null)

  const fetchLogs = useCallback(
    () =>
      getAuditLogs({
        page,
        pageSize: PAGE_SIZE,
        userId: applied.userId,
        targetId: applied.targetId,
        action: applied.action,
        targetTable: applied.targetTable,
        from: applied.from,
        to: applied.to,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, appliedKey],
  )
  const logs = useQuery(fetchLogs)

  const fieldErrors = logs.error ? getFieldErrors(logs.error) : {}
  const filtersActive = FILTER_KEYS.some((key) => applied[key] !== '')

  function updateParams(patch: Record<string, string | null>) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key)
        else next.set(key, value)
      }
      return next
    })
  }

  function applyFilters(event: FormEvent) {
    event.preventDefault()
    const patch: Record<string, string | null> = { page: null }
    for (const key of FILTER_KEYS) patch[key] = draft[key].trim() || null
    updateParams(patch)
    // Filter sama dengan sebelumnya tidak mengubah URL: muat ulang manual.
    if (FILTER_KEYS.every((key) => draft[key].trim() === applied[key]) && page === 1) logs.reload()
  }

  function resetFilters() {
    const patch: Record<string, string | null> = { page: null }
    for (const key of FILTER_KEYS) patch[key] = null
    setDraft({ userId: '', targetId: '', action: '', targetTable: '', from: '', to: '' })
    updateParams(patch)
  }

  function bind(key: FilterKey) {
    return {
      value: draft[key],
      onChange: (event: { target: { value: string } }) =>
        setDraft((current) => ({ ...current, [key]: event.target.value })),
    }
  }

  const pagination = logs.data?.pagination
  const items = logs.data?.items ?? []
  const firstShown = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.pageSize + 1 : 0
  const lastShown = firstShown > 0 ? firstShown + items.length - 1 : 0

  return (
    <>
      <section className="page-head">
        <h1 className="page-title">Riwayat audit</h1>
        <p className="lede">
          <ShieldCheck aria-hidden="true" size={18} className="audit-lede-icon" />
          Hanya admin. Catatan ini tidak bisa diubah atau dihapus dari aplikasi.
        </p>
      </section>

      <form className="audit-filters" onSubmit={applyFilters} aria-label="Filter audit log" noValidate>
        <Field id="f-userId" label="User ID" error={fieldErrors.userId}>
          {(control) => (
            <input
              {...control}
              {...bind('userId')}
              className="input"
              inputMode="numeric"
              placeholder="mis. 1"
            />
          )}
        </Field>
        <Field id="f-targetId" label="Target ID" error={fieldErrors.targetId}>
          {(control) => (
            <input
              {...control}
              {...bind('targetId')}
              className="input"
              inputMode="numeric"
              placeholder="mis. 1"
            />
          )}
        </Field>
        <Field id="f-action" label="Aksi" error={fieldErrors.action}>
          {(control) => (
            <select {...control} {...bind('action')} className="input">
              <option value="">Semua aksi</option>
              {ACTION_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="f-targetTable" label="Tabel target" error={fieldErrors.targetTable}>
          {(control) => (
            <select {...control} {...bind('targetTable')} className="input">
              <option value="">Semua tabel</option>
              {TARGET_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="f-from" label="Dari tanggal" error={fieldErrors.from}>
          {(control) => <input {...control} {...bind('from')} className="input" type="date" />}
        </Field>
        <Field id="f-to" label="Sampai tanggal" error={fieldErrors.to}>
          {(control) => <input {...control} {...bind('to')} className="input" type="date" />}
        </Field>

        <div className="audit-filter-actions">
          <button type="submit" className="btn btn-primary">
            Terapkan
          </button>
          <button type="button" className="btn" onClick={resetFilters} disabled={!filtersActive && FILTER_KEYS.every((k) => draft[k] === '')}>
            Reset
          </button>
        </div>
      </form>

      {logs.loading && (
        <div className="audit-loading">
          <Spinner label="Memuat riwayat audit" />
        </div>
      )}

      {logs.error && (
        <StateMessage
          tone="error"
          title={logs.error.status === 400 ? 'Filter tidak valid' : 'Riwayat audit belum bisa dimuat'}
          action={
            logs.error.status === 400 ? (
              <button type="button" className="btn" onClick={resetFilters}>
                Reset filter
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={logs.reload}>
                Coba lagi
              </button>
            )
          }
        >
          {logs.error.message}
          {logs.error.details.length > 0 && ` — ${logs.error.details.map((d) => d.message).join('; ')}`}
        </StateMessage>
      )}

      {logs.data && items.length === 0 && (
        <StateMessage
          tone="empty"
          title={filtersActive ? 'Tidak ada catatan yang cocok' : 'Belum ada catatan audit'}
          action={
            filtersActive ? (
              <button type="button" className="btn" onClick={resetFilters}>
                Reset filter
              </button>
            ) : undefined
          }
        >
          {filtersActive
            ? 'Coba ubah atau hapus sebagian filter.'
            : 'Catatan muncul setelah ada login, logout, atau perubahan data.'}
        </StateMessage>
      )}

      {logs.data && pagination && items.length > 0 && (
        <>
          <p className="count" aria-live="polite">
            Menampilkan {firstShown} sampai {lastShown} dari {pagination.total} catatan
          </p>

          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
                  <th scope="col">Aksi</th>
                  <th scope="col">Pengguna</th>
                  <th scope="col">Target</th>
                  <th scope="col">Ringkasan</th>
                  <th scope="col">
                    <span className="sr-only">Detail</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => (
                  <tr key={log.id}>
                    <td className="audit-nowrap">{formatDateTime(log.createdAt)}</td>
                    <td>
                      <span className={`audit-tag audit-tag-${actionTone(log.action)}`}>
                        {actionLabel(log.action)}
                      </span>
                    </td>
                    <td>
                      <strong>{log.userName ?? '-'}</strong>
                      <br />
                      <small className="muted">
                        {log.userEmail ?? '-'} · id {log.userId}
                      </small>
                    </td>
                    <td className="audit-nowrap">
                      {log.targetTable} <code>#{log.targetId}</code>
                    </td>
                    <td className="audit-summary">{describeMetadata(log)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn audit-detail-btn"
                        onClick={() => setDetailId(log.id)}
                        aria-label={`Lihat detail audit nomor ${log.id}`}
                      >
                        <Eye aria-hidden="true" size={16} />
                        Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            label="Halaman riwayat audit"
            onChange={(next) => updateParams({ page: next === 1 ? null : String(next) })}
          />
        </>
      )}

      {detailId !== null && (
        <AuditDetailDialog key={detailId} id={detailId} onClose={() => setDetailId(null)} />
      )}
    </>
  )
}
