import { useLayoutEffect, useRef } from 'react'

/** Membuka `<dialog>` sebagai modal. `close()` sebelum dilepas mengembalikan fokus ke tombol pembukanya. */
export function useModal() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return ref
}
