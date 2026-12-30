/**
 * Pengganti Supabase untuk pengembangan: Postgres di memori dengan migrasi asli.
 * Token tidak diverifikasi, jadi server hanya menerima koneksi dari komputer ini.
 * Jalankan: npm run server:lokal, lalu npm run dev -- --mode lokal
 */
import { createServer } from 'node:http'
import { callAs, createDatabase } from '../tests/db.ts'

const db = await createDatabase()

createServer((request, response) => {
  const reply = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' })
    response.end(JSON.stringify(body))
  }
  if (request.method === 'OPTIONS') return reply(200, null)
  const name = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(request.url ?? '')?.[1]
  if (!name) return reply(404, null)
  let text = ''
  request.on('data', (chunk) => (text += chunk))
  request.on('end', async () => {
    try {
      const payload = request.headers.authorization?.split('.')[1]
      const user = payload ? (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub: string }).sub : null
      if (user) await db.query('insert into auth.users values ($1) on conflict do nothing', [user])
      reply(200, await callAs(db, user, name, text ? JSON.parse(text) : {}))
    } catch (error) {
      const { code, message } = error as { code?: string; message: string }
      reply(400, { code, message })
    }
  })
}).listen(54321, '127.0.0.1', () => console.log('Server lokal siap di http://127.0.0.1:54321'))
