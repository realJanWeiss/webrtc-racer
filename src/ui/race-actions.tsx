import type { ReactNode } from 'react'
import styles from './race-actions.module.css'

export function RaceActions({ children }: { children: ReactNode }) {
  return <div className={styles.raceActions}>{children}</div>
}
