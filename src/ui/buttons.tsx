import type { ComponentProps } from 'react'
import { Icon } from './icon'
import styles from './buttons.module.css'

type ButtonProps = Omit<ComponentProps<'button'>, 'type'>

export function OutlineButton({ className, ...props }: ButtonProps) {
  return <button {...props} type="button" className={className ? `${styles.outlineButton} ${className}` : styles.outlineButton} />
}

export function PrimaryButton({ className, ...props }: ButtonProps) {
  return <button {...props} type="button" className={className ? `${styles.primaryButton} ${className}` : styles.primaryButton} />
}

export function PlainButton({ className, ...props }: ButtonProps) {
  return <button {...props} type="button" className={className ? `${styles.plainButton} ${className}` : styles.plainButton} />
}

export function PlayButton({ children, ...props }: ButtonProps) {
  return <PrimaryButton {...props}><Icon name="play" /> {children}</PrimaryButton>
}
