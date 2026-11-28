import { lazy, memo, Suspense, type Ref } from 'react'
import type { LanSession } from './lan-session'
import type { LanView } from './lan-view'

const LanDialogContent = lazy(() => import('./lan-dialog-content').catch(error => {
  console.error(error)
  return { default: LanLoadError }
}))

function LanLoadError() {
  return (
    <>
      <div className="dialog-heading"><h2 id="lan-title">LAN-Multiplayer</h2></div>
      <p id="lan-status" role="alert">Die Lobby konnte nicht geladen werden. Lade die Seite neu.</p>
    </>
  )
}

export const LanDialog = memo(function LanDialog({ dialogRef, view, getSession }: {
  dialogRef: Ref<HTMLDialogElement>
  view: LanView
  getSession: () => LanSession | undefined
}) {
  const { pairing } = view
  const canCancel = pairing.phase === 'invite-error' || pairing.phase === 'connecting' ||
    ('role' in pairing && pairing.role === 'host')

  return (
    <dialog id="lan-dialog" ref={dialogRef} aria-labelledby="lan-title" onCancel={event => {
      event.preventDefault()
      void getSession()?.leave()
    }}>
      <div className="lan-nav">
        <button type="button" id="pair-cancel" hidden={!canCancel} onClick={() => getSession()?.pairing.cancelInvite()}>
          <span aria-hidden="true">←</span> Zur Lobby
        </button>
        <button type="button" id="lan-leave" onClick={() => void getSession()?.leave()}>Schließen <span aria-hidden="true">×</span></button>
      </div>
      <div className="lan-dialog-body">
        {view.open && (
          <Suspense fallback={(
            <>
              <div className="dialog-heading"><h2 id="lan-title">LAN-Multiplayer</h2></div>
              <p id="lan-status" role="status">Lobby wird geladen …</p>
            </>
          )}>
            <LanDialogContent key={view.pairingRevision} view={view} getSession={getSession} />
          </Suspense>
        )}
      </div>
    </dialog>
  )
})
