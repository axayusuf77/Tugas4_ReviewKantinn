import { useCallback, useEffect, useRef } from 'react'
import { actionLabel, actionTone, authMeta, formatDateTime, formatMetadata } from '../lib/audit'
import { getAuditLog } from '../lib/api'
import { useQuery } from '../lib/useQuery'
import { Spinner, StateMessage } from './ui'

interface AuditDetailDialogProps {
  /** id catatan yang dibuka. Komponen ini dipasang ulang (key) setiap id berganti. */
  id: number
  onClose: () => void
}

/**
 * Modal detail: memanggil GET /api/audit-logs/:id (bukan memakai data dari tabel),
 * lalu menampilkan metadata, ip_address, dan user_agent.
 */
export function AuditDetailDialog({ id, onClose }: AuditDetailDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const fetchDetail = useCallback(() => getAuditLog(id), [id])
  const { loading, data, error, reload } = useQuery(fetchDetail)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const meta = data ? authMeta(data) : null

  return (
    <dialog
      ref={ref}
      className="dialog audit-dialog"
      aria-labelledby="audit-detail-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div className="dialog-body">
        <h2 id="audit-detail-title">Detail audit #{id}</h2>

        {loading && <Spinner label="Memuat detail" />}

        {error && (
          <StateMessage
            tone="error"
            title={error.status === 404 ? 'Catatan tidak ditemukan' : 'Detail belum bisa dimuat'}
            action={
              error.status === 404 ? undefined : (
                <button type="button" className="btn btn-primary" onClick={reload}>
                  Coba lagi
                </button>
              )
            }
          >
            {error.message}
          </StateMessage>
        )}

        {data && meta && (
          <>
            <dl className="audit-facts">
              <div>
                <dt>Waktu</dt>
                <dd>
                  {formatDateTime(data.createdAt)}
                  <small className="muted"> ({data.createdAt})</small>
                </dd>
              </div>
              <div>
                <dt>Aksi</dt>
                <dd>
                  <span className={`audit-tag audit-tag-${actionTone(data.action)}`}>
                    {actionLabel(data.action)}
                  </span>{' '}
                  <code>{data.action}</code>
                </dd>
              </div>
              <div>
                <dt>Pengguna</dt>
                <dd>
                  {data.userName ?? '-'} <small className="muted">(id {data.userId})</small>
                  <br />
                  <small className="muted">{data.userEmail ?? '-'}</small>
                </dd>
              </div>
              <div>
                <dt>Target</dt>
                <dd>
                  {data.targetTable} <code>#{data.targetId}</code>
                </dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{meta.role ?? '-'}</dd>
              </div>
              <div>
                <dt>Hasil</dt>
                <dd>{meta.result ?? '-'}</dd>
              </div>
              <div>
                <dt>ip_address</dt>
                <dd>
                  <code>{meta.ipAddress ?? '-'}</code>
                </dd>
              </div>
              <div className="audit-fact-wide">
                <dt>user_agent</dt>
                <dd>
                  <code className="break">{meta.userAgent ?? '-'}</code>
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="audit-subtitle">Metadata</h3>
              <pre className="audit-json" tabIndex={0}>
                {formatMetadata(data.metadata)}
              </pre>
            </div>
          </>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Tutup
          </button>
        </div>
      </div>
    </dialog>
  )
}
