import { useEffect, useRef, useState } from 'react'
import { LanDialogBody } from './lan-dialog'
import { LanSession } from './lan-session'
import { initialLanView, type LanView } from './lan-view'
import { createViewStore } from './view-store'
import styles from './phone-wheel.module.css'

export default function PhoneControllerPage() {
  const [store] = useState(() => createViewStore<LanView>({ ...initialLanView, controllerOnly: true }))
  const session = useRef<LanSession | undefined>(undefined)

  useEffect(() => {
    const controller = new LanSession(store)
    session.current = controller
    controller.openInvitation()
    const close = () => { void controller.leave() }
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      controller.dispose()
      session.current = undefined
    }
  }, [store])

  return (
    <main className={styles.page} aria-labelledby="lan-title">
      <LanDialogBody store={store} getSession={() => session.current} />
    </main>
  )
}
