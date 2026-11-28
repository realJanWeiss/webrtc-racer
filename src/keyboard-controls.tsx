import { Fragment } from 'react'
import styles from './keyboard-controls.module.css'

const keyboardControls = [
  { keys: ['↑'], label: 'Gas', helpLabel: 'Gas geben' },
  { keys: ['↓'], label: 'Bremse', helpLabel: 'Bremsen' },
  { keys: ['←', '→'], label: 'Lenken' },
  { keys: ['Esc'], label: 'Pause' },
]

function ShortcutKeys({ keys }: { keys: readonly string[] }) {
  return keys.map((key, index) => (
    <Fragment key={key}>{index > 0 && ' '}<kbd className={styles.key}>{key}</kbd></Fragment>
  ))
}

export function KeyboardBar() {
  return (
    <footer className={styles.keybar} aria-label="Tastaturbelegung">
      {keyboardControls.map(({ keys, label }) => <span key={label}><ShortcutKeys keys={keys} /> {label}</span>)}
    </footer>
  )
}

export function ControlHelpRows() {
  return keyboardControls.map(({ keys, label, helpLabel }) => (
    <div key={label}><dt>{helpLabel ?? label}</dt><dd><ShortcutKeys keys={keys} /></dd></div>
  ))
}
