import type { ComponentProps } from 'react'
import { Icon } from './icon'
import styles from './buttons.module.css'

type ButtonProps = Omit<ComponentProps<'button'>, 'type'>

function Button({ baseClass, className, ...props }: ButtonProps & { baseClass: string }) {
  return <button {...props} type="button" className={className ? `${baseClass} ${className}` : baseClass} />
}

export function OutlineButton(props: ButtonProps) {
  return <Button {...props} baseClass={styles.outlineButton} />
}

export function PrimaryButton(props: ButtonProps) {
  return <Button {...props} baseClass={styles.primaryButton} />
}

export function PlainButton(props: ButtonProps) {
  return <Button {...props} baseClass={styles.plainButton} />
}

export function PlayButton({ children, ...props }: ButtonProps) {
  return <PrimaryButton {...props}><Icon name="play" /> {children}</PrimaryButton>
}
