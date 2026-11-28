import { lazy, memo, Suspense, type Ref } from 'react'
import type { LanSession } from './lan-session'
import type { LanView } from './lan-view'
import { Dialog, DialogHeading } from './ui/dialog'
import styles from './lan-dialog.module.css'

const LanDialogContent = lazy(() => import('./lan-dialog-content').catch(error => {
  console.error(error)
  return { default: LanLoadError }
}))

function LanLoadError() {
  return <LanNotice role="alert">Die Lobby konnte nicht geladen werden. Lade die Seite neu.</LanNotice>
}

function LanNotice({ children, role = 'status' }: { children: string; role?: 'status' | 'alert' }) {
  return (
    <>
      <DialogHeading id="lan-title" title="LAN-Multiplayer" />
      <p id="lan-status" className={styles.lanStatus} role={role}>{children}</p>
    </>
  )
}

export const LanDialog = memo(function LanDialog({ ref, view, getSession }: {
  ref: Ref<HTMLDialogElement>
  view: LanView
  getSession: () => LanSession | undefined
}) {
  const { pairing } = view
  const canCancel = pairing.phase === 'invite-error' || pairing.phase === 'connecting' ||
    ('role' in pairing && pairing.role === 'host')

  return (
    <Dialog id="lan-dialog" className={styles.lanDialog} ref={ref} aria-labelledby="lan-title" onCancel={event => {
      event.preventDefault()
      void getSession()?.leave()
    }}>
      <div className={styles.lanNav}>
        <button type="button" id="pair-cancel" hidden={!canCancel} onClick={() => getSession()?.pairing.cancelInvite()}>
          <span aria-hidden="true">←</span> Zur Lobby
        </button>
        <button type="button" id="lan-leave" className={styles.lanLeave} onClick={() => void getSession()?.leave()}>Schließen <span aria-hidden="true">×</span></button>
      </div>
      <div className={styles.lanDialogBody}>
        {view.open && (
          <Suspense fallback={<LanNotice>Lobby wird geladen …</LanNotice>}>
            <LanDialogContent view={view} getSession={getSession} />
          </Suspense>
        )}
      </div>
    </Dialog>
  )
})
