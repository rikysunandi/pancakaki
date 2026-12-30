import { expect, it } from 'vitest'
import { redirectError } from '../src/auth/redirectError'

const page = 'https://contoh.test/pancakaki/'

it('membedakan login yang dibatalkan dari kegagalan lain', () => {
  expect(redirectError(`${page}?error=access_denied`)).toMatch(/dibatalkan/)
  expect(redirectError(`${page}#error=server_error`)).toMatch(/gagal/)
})

it('tidak menampilkan teks dari alamat dan mengabaikan alamat biasa', () => {
  expect(redirectError(`${page}?error=x&error_description=Hubungi+0812`)).not.toMatch(/0812/)
  expect(redirectError(`${page}?code=abc`)).toBeNull()
  expect(redirectError(`${page}#/pohon/1`)).toBeNull()
})
