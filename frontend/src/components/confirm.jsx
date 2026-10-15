import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { Modal } from './ui'

const ConfirmContext = createContext(() => Promise.resolve(false))

/** In-app replacement for window.confirm(): `const confirm = useConfirm(); if (!await confirm({ title, message, confirmLabel, tone })) return` */
export const useConfirm = () => useContext(ConfirmContext)

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const resolver = useRef(null)

  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve
    setDialog(opts)
  }), [])

  const close = useCallback((answer) => {
    resolver.current?.(answer)
    resolver.current = null
    setDialog(null)
  }, [])
  const cancel = useCallback(() => close(false), [close])

  const danger = (dialog?.tone || 'danger') === 'danger'
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <Modal title={dialog.title || 'Please confirm'} onClose={cancel} size="sm"
          footer={<>
            <button className="btn btn-light" onClick={cancel}>{dialog.cancelLabel || 'Cancel'}</button>
            <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>{dialog.confirmLabel || 'Confirm'}</button>
          </>}>
          <div className="d-flex gap-3">
            <div className={`px-confirm-icon ${danger ? 'danger' : ''}`}><i className={`bi ${dialog.icon || (danger ? 'bi-trash3' : 'bi-question-circle')}`} /></div>
            <div className="min-w-0">
              <div>{dialog.message}</div>
              {dialog.detail && <div className="small text-muted mt-2">{dialog.detail}</div>}
            </div>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  )
}
