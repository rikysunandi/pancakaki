import { useSyncExternalStore } from 'react'

const subscribe = (notify: () => void) => {
  addEventListener('hashchange', notify)
  return () => removeEventListener('hashchange', notify)
}

/** Bagian alamat setelah `#`. Hash dipakai karena GitHub Pages tidak mengenal rute aplikasi. */
export const useRoute = () => useSyncExternalStore(subscribe, () => location.hash.slice(1) || '/')

export const treeHref = (id: string) => `#/pohon/${id}`
export const treeIdFrom = (route: string) => /^\/pohon\/([0-9a-f-]{36})$/.exec(route)?.[1]
