/**
 * Pengganti Supabase untuk pengembangan: Postgres di memori dengan migrasi asli.
 * Token tidak diverifikasi, jadi server hanya menerima koneksi dari komputer ini.
 * Jalankan: npm run server:lokal, lalu npm run dev -- --mode lokal
 */
import { createServer } from 'node:http'
import { callAs, createDatabase, runAs } from '../tests/db.ts'

const db = await createDatabase()
const files = new Map<string, Buffer>()

/** Meniru bagian Supabase Storage yang dipakai aplikasi; aksesnya tetap diputuskan RLS. */
async function storage(method: string, path: string, type: string, body: Buffer, user: string | null): Promise<unknown> {
  if (method === 'DELETE') {
    const { prefixes } = JSON.parse(body.toString()) as { prefixes: string[] }
    const gone = await runAs<{ name: string }>(db, user, "delete from storage.objects where bucket_id = 'foto' and name = any($1) returning name", [prefixes])
    for (const { name } of gone) files.delete(name)
    return gone
  }
  const sign = async (name: string) => {
    const seen = await runAs(db, user, "select 1 from storage.objects where bucket_id = 'foto' and name = $1", [name])
    return seen.length ? `/object/sign/foto/${name}?token=lokal` : null
  }
  if (path === '/object/sign/foto') {
    const { paths } = JSON.parse(body.toString()) as { paths: string[] }
    return Promise.all(paths.map(async (name) => ({ path: name, signedURL: await sign(name), error: null })))
  }
  const signed = /^\/object\/sign\/foto\/(.+)$/.exec(path)?.[1]
  if (signed) {
    const signedURL = await sign(signed)
    if (!signedURL) throw new Error('Object not found')
    return { signedURL }
  }
  const name = path.replace('/object/foto/', '')
  const form = await new Response(new Uint8Array(body), { headers: { 'content-type': type } }).formData()
  const file = [...form.values()].find((value) => typeof value !== 'string')!
  await runAs(db, user, "insert into storage.objects (bucket_id, name) values ('foto', $1)", [name])
  files.set(name, Buffer.from(await file.arrayBuffer()))
  return { Id: name, Key: `foto/${name}` }
}

createServer((request, response) => {
  const reply = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' })
    response.end(JSON.stringify(body))
  }
  if (request.method === 'OPTIONS') return reply(200, null)
  const path = (request.url ?? '').split('?')[0]!
  const file = request.method === 'GET' && files.get(path.replace('/storage/v1/object/sign/foto/', ''))
  if (file) return void response.writeHead(200, { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' }).end(file)
  const name = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(request.url ?? '')?.[1]
  const stored = path.startsWith('/storage/v1/object/')
  if (!name && !stored) return reply(404, null)
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', async () => {
    try {
      const payload = request.headers.authorization?.split('.')[1]
      const user = payload ? (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub: string }).sub : null
      if (user) await db.query('insert into auth.users values ($1) on conflict do nothing', [user])
      const body = Buffer.concat(chunks)
      if (name) reply(200, await callAs(db, user, name, body.length ? JSON.parse(body.toString()) : {}))
      else reply(200, await storage(request.method!, path.replace('/storage/v1', ''), request.headers['content-type'] ?? '', body, user))
    } catch (error) {
      const { code, message } = error as { code?: string; message: string }
      reply(400, { code, message })
    }
  })
}).listen(54321, '127.0.0.1', () => console.log('Server lokal siap di http://127.0.0.1:54321'))
