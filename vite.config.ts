import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Harus sama dengan nama repositori agar aset ditemukan di GitHub Pages.
  base: '/pancakaki/',
  plugins: [react()],
})
