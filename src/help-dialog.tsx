import type { RefObject } from 'react'
import { ControlHelpRows } from './keyboard-controls'
import { OutlineButton } from './ui/buttons'
import { Dialog, DialogHeading } from './ui/dialog'
import { Icon } from './ui/icon'
import styles from './help-dialog.module.css'

export function HelpDialog({ ref, onClose }: { ref: RefObject<HTMLDialogElement | null>; onClose: () => void }) {
  return (
    <Dialog id="controls-dialog" className={styles.helpDialog} ref={ref} aria-labelledby="controls-title" onClose={onClose}>
      <DialogHeading id="controls-title" title="Steuerung">
        <OutlineButton id="close-help" className={styles.closeHelp} aria-label="Schließen"
          onClick={() => ref.current?.close()}><Icon name="close" /></OutlineButton>
      </DialogHeading>
      <p className={styles.touchHelp}>
        Setze den linken Daumen auf das Lenkfeld. Schiebe ihn vom Aufsetzpunkt aus nach links oder rechts.
        Kleine Bewegungen lenken leicht ein. Lass los, um die Lenkung zu zentrieren.
        Halte mit dem rechten Daumen Gas oder Bremse gedrückt. Tippe oben auf die Pausentaste, um das Rennen anzuhalten.
      </p>
      <dl>
        <ControlHelpRows />
      </dl>
      <p className={styles.controlTip}>Lenke in die Kurve ein und bremse vor engen Kurven.</p>
    </Dialog>
  )
}
