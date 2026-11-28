import type { ComponentProps, ReactNode } from 'react'
import styles from './dialog.module.css'

export function Dialog({ className, ...props }: ComponentProps<'dialog'>) {
  return <dialog {...props} className={className ? `${styles.dialog} ${className}` : styles.dialog} />
}

export function DialogHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className={styles.dialogHeading}>
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  )
}
