import { useRef, useState } from 'react'
import { Button, Modal, Textarea } from '../ui'

const COPY_MESSAGES = { copied: 'Copied.', failed: 'Press Ctrl+C to copy.' }

// D101: plain text built in the browser; the clipboard API needs a secure context, so selection is the fallback.
export default function WhatsAppDialog({ text, onClose }) {
  const textareaRef = useRef(null)
  const [copyState, setCopyState] = useState('')

  function copyBySelection() {
    const field = textareaRef.current
    if (!field) return false
    field.focus()
    field.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    }
  }

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
    } catch {
      setCopyState(copyBySelection() ? 'copied' : 'failed')
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="WhatsApp message"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={handleCopy}>Copy</Button>
        </>
      }
    >
      <Textarea
        ref={textareaRef}
        label="Message"
        hint="Plain text with the drive link. Paste it into the WhatsApp group."
        value={text}
        readOnly
        rows={10}
        onFocus={(event) => event.target.select()}
      />
      <p aria-live="polite" className="mt-2 min-h-6 text-sm text-gray-700">
        {COPY_MESSAGES[copyState] ?? ''}
      </p>
    </Modal>
  )
}
