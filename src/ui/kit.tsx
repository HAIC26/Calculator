import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { useI18n, issueText } from '../i18n'
import type { Issue, Status } from '../engine'

export const Card = ({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) => (
  <section className="card">{(title || right) && <div className="row" style={{ marginBottom: 10 }}><h2 className="grow" style={{ margin: 0 }}>{title}</h2>{right}</div>}{children}</section>
)
export const Button = ({ variant, small, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'danger'; small?: boolean }) => (
  <button type="button" {...p} className={`btn ${variant ?? ''} ${small ? 'small' : ''} ${p.className ?? ''}`} />
)
export const Field = ({ label, children }: { label: ReactNode; children: ReactNode }) => <label className="field">{label}{children}</label>
export const NumInput = ({ value, onChange, ...p }: { value: number | ''; onChange: (v: number | '') => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => (
  <input type="number" inputMode="decimal" step="any" {...p} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
)
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} />
export const StatusBadge = ({ status }: { status: Status }) => { const { t } = useI18n(); return <span className={`badge ${status}`}>{t(`status.${status}`)}</span> }
export function Issues({ issues }: { issues: Issue[] }) {
  const { t } = useI18n()
  return <>{issues.map((i, k) => <div key={k} className={`note ${i.severity}`}>{issueText(t, i)}</div>)}</>
}
export function Modal({ children, onClose, title }: { children: ReactNode; onClose: () => void; title?: string }) {
  const { t } = useI18n()
  return <div className="modal-back" role="dialog" aria-modal="true" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
    <div className="row" style={{ marginBottom: 10 }}><h2 className="grow" style={{ margin: 0 }}>{title}</h2><Button small onClick={onClose}>{t('common.close')}</Button></div>{children}</div></div>
}
export const fmt = (n: number | undefined | null, d = 3) => (n == null || !Number.isFinite(n) ? '—' : (Math.round(n * 10 ** d) / 10 ** d).toString())
export function downloadBlob(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) }
