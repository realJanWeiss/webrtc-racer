import { lazy, Suspense, useSyncExternalStore, type Ref } from 'react'
import type { LanSession } from './lan-session'
import type { LanView } from './lan-view'
import { Dialog, DialogHeading } from './ui/dialog'
import type { ViewStore } from './view-store'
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

type LanSectionProps = {
  store: ViewStore<LanView>
  getSession: () => LanSession | undefined
}

export function LanDialog({ ref, store, getSession }: LanSectionProps & {
  ref: Ref<HTMLDialogElement>
}) {
  return (
    <Dialog id="lan-dialog" className={styles.lanDialog} ref={ref} aria-labelledby="lan-title" onCancel={event => {
      event.preventDefault()
      void getSession()?.leave()
    }}>
      <LanNavigation store={store} getSession={getSession} />
      <LanDialogBody store={store} getSession={getSession} />
    </Dialog>
  )
}

export function GuestLobby({ store, getSession }: LanSectionProps) {
  const open = useSyncExternalStore(store.subscribe, () => store.getSnapshot().open)
  const phase = useSyncExternalStore(store.subscribe, () => store.getSnapshot().pairing.phase)
  if (!open) return null

  return (
    <section className={styles.guestLobby} aria-labelledby="lan-title">
      <LanDialogBody store={store} getSession={getSession} />
      {phase !== 'menu' && (
        <button type="button" className={styles.guestLeave} onClick={() => void getSession()?.leave()}>
          {phase === 'lobby' ? 'Lobby verlassen' : 'Beitritt abbrechen'}
        </button>
      )}
    </section>
  )
}

function LanNavigation({ store, getSession }: LanSectionProps) {
  const connectedWheel = useSyncExternalStore(store.subscribe, () => store.getSnapshot().pairing.phase === 'wheel')
  const inLobby = useSyncExternalStore(store.subscribe, () => !!store.getSnapshot().lobby)
  const canCancel = useSyncExternalStore(store.subscribe, () => {
    const { open, pairing } = store.getSnapshot()
    return open && (pairing.phase === 'invite-error' || pairing.phase === 'connecting' ||
      ((pairing.phase === 'preparing' || pairing.phase === 'code') && pairing.role === 'host'))
  })

  return (
    <div className={styles.lanNav}>
      <button type="button" id="pair-cancel" hidden={!canCancel} onClick={() => getSession()?.pairing.cancelInvite()}>
        <span aria-hidden="true">←</span> {inLobby ? 'Zur Lobby' : 'Einladung abbrechen'}
      </button>
      <button type="button" id="lan-leave" className={styles.lanLeave} onClick={() => void getSession()?.leave()}>
        {connectedWheel ? 'Verbindung trennen' : 'Schließen'} <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}

export function LanDialogBody({ store, getSession }: LanSectionProps) {
  const open = useSyncExternalStore(store.subscribe, () => store.getSnapshot().open)

  return (
    <div className={styles.lanDialogBody}>
      {open && (
        <Suspense fallback={<LanNotice>Lobby wird geladen …</LanNotice>}>
          <LanDialogContent store={store} getSession={getSession} />
        </Suspense>
      )}
    </div>
  )
}
