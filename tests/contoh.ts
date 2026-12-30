import type { Family, ParentType, Person, UnionStatus } from '../src/domain/types'

function builder() {
  const family: Family = { persons: [], unions: [], parentChild: [] }
  return {
    family,
    person(id: string, fullName: string, gender: 'L' | 'P' | null, birthYear?: number, deathYear?: number, extra: Partial<Person> = {}) {
      family.persons.push({
        id, fullName, gender,
        lifeStatus: deathYear ? 'wafat' : 'hidup',
        ...(birthYear ? { birthYear } : {}),
        ...(deathYear ? { deathYear } : {}),
        ...extra,
      })
      return id
    },
    union(a: string, b: string, status: UnionStatus = 'menikah') {
      family.unions.push({ id: `${a}~${b}`, partnerIds: [a, b], status })
    },
    child(childId: string, parentIds: string[], type: ParentType = 'kandung') {
      for (const parentId of parentIds) family.parentChild.push({ id: `${parentId}>${childId}`, parentId, childId, type })
    },
  }
}

/** Keluarga fiktif yang memuat semua kasus uji dari bagian 10 PRD. */
export function keluargaUji(): Family {
  const f = builder()
  f.person('karta', 'Karta Wiranata', 'L', 1928, 1996)
  f.person('enok', 'Enok Rukmini', 'P', 1934, 2011)
  f.union('karta', 'enok', 'cerai-mati')

  f.person('dadang', 'Dadang Wiranata', 'L', 1954)
  f.person('yayah', 'Yayah Komariah', 'P', 1957, 1989)
  f.person('lilis', 'Lilis Suhaeti', 'P', 1963)
  f.person('tuti', 'Tuti Maryati', 'P', 1959)
  f.person('asep', 'Asep Wiranata', 'L', 1960)
  f.person('imas', 'Imas Kurniasih', 'P', 1962)
  f.person('euis', 'Euis Wiranata', 'P', 1965)
  f.person('bambang', 'Bambang Prasetyo', 'L', 1961)
  f.child('dadang', ['karta', 'enok'])
  f.child('asep', ['karta', 'enok'])
  f.child('euis', ['karta', 'enok'])
  // Tiga pernikahan pada satu orang.
  f.union('dadang', 'yayah', 'cerai-mati')
  f.union('dadang', 'lilis')
  f.union('dadang', 'tuti', 'cerai-hidup')
  f.union('asep', 'imas')
  f.union('euis', 'bambang')

  f.person('rina', 'Rina Wiranata', 'P', 1981)
  f.person('yudi', 'Yudi Wiranata', 'L', 1984)
  f.person('sari', 'Sari Wiranata', 'P', 1996)
  f.person('gilang', 'Gilang Wiranata', 'L', 1992)
  f.child('rina', ['dadang', 'yayah'])
  f.child('yudi', ['dadang', 'yayah'])
  f.child('sari', ['dadang', 'lilis'])
  f.child('gilang', ['dadang', 'tuti'])
  // Anak bawaan Lilis: kandung bagi ibunya, tiri bagi Dadang.
  f.person('hendra', 'Hendra Saputra', 'L', 1987)
  f.child('hendra', ['lilis'])
  f.child('hendra', ['dadang'], 'tiri')

  f.person('deni', 'Deni Wiranata', 'L', 1986)
  f.person('nina', 'Nina Wiranata', 'P', 1990)
  f.child('deni', ['asep', 'imas'])
  // Anak angkat.
  f.child('nina', ['asep', 'imas'], 'angkat')

  f.person('maya', 'Maya Prasetyo', 'P', 1988)
  f.person('arif', 'Arif Prasetyo', 'L', 1991)
  f.child('maya', ['euis', 'bambang'])
  f.child('arif', ['euis', 'bambang'])
  // Pernikahan antarkerabat: Yudi dan Maya bersepupu.
  f.union('yudi', 'maya')
  f.person('raka', 'Raka Wiranata', 'L', 2014)
  f.person('kirana', 'Kirana Wiranata', 'P', 2018)
  f.child('raka', ['yudi', 'maya'])
  f.child('kirana', ['yudi', 'maya'])

  // Salah satu orang tua belum diketahui.
  f.person('ayah-fajar', 'Belum diketahui', null, undefined, undefined, { isPlaceholder: true, lifeStatus: 'tidak-diketahui' })
  f.union('rina', 'ayah-fajar', 'tidak-diketahui')
  f.person('fajar', 'Fajar Ramadhan', 'L', 2004)
  f.child('fajar', ['rina', 'ayah-fajar'])

  // Belum terhubung dengan siapa pun.
  f.person('oyoh', 'Oyoh', 'P', undefined, undefined, { lifeStatus: 'tidak-diketahui' })
  return f.family
}

const LAKI = ['Agus', 'Budi', 'Cecep', 'Dian', 'Eko', 'Fikri', 'Gunawan', 'Hadi', 'Iwan', 'Jajang', 'Kurnia', 'Luthfi', 'Maman', 'Nandang', 'Rizki', 'Surya', 'Tatang', 'Ujang', 'Wahyu', 'Yusuf']
const PEREMPUAN = ['Ani', 'Dewi', 'Elis', 'Fitri', 'Gita', 'Hani', 'Ika', 'Kokom', 'Lina', 'Mira', 'Neneng', 'Popon', 'Ratna', 'Siti', 'Tini', 'Uum', 'Wulan', 'Yanti', 'Zahra', 'Cucu']
const BELAKANG = ['Hidayat', 'Permana', 'Sutisna', 'Nugraha', 'Kusuma', 'Setiawan', 'Mulyana', 'Santika', 'Suryadi', 'Gumilar', 'Firmansyah', 'Wijaya']

/** Keluarga fiktif berukuran `size`; `seed` yang sama selalu memberi hasil yang sama. */
export function keluargaBesar(size: number, seed = 7): Family {
  let state = seed
  const random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]!
  const f = builder()
  const count = () => f.family.persons.length
  const add = (gender: 'L' | 'P', birth: number) => {
    const age = 55 + Math.floor(random() * 30)
    const death = birth < 1950 && birth + age <= 2026 ? birth + age : undefined
    return f.person(`o${count()}`, `${pick(gender === 'L' ? LAKI : PEREMPUAN)} ${pick(BELAKANG)}`, gender, birth, death)
  }

  let generation: { id: string; gender: 'L' | 'P'; birth: number; family: number }[] = []
  const founder = add('L', 1890)
  generation.push({ id: founder, gender: 'L', birth: 1890, family: -1 })

  while (count() < size && generation.length > 0) {
    const next: typeof generation = []
    const married = new Set<string>()
    for (const [index, member] of generation.entries()) {
      if (count() >= size) break
      if (married.has(member.id) || (generation.length > 4 && random() < 0.12)) continue
      const cousin = random() < 0.05
        ? generation.slice(index + 1).find((o) => o.gender !== member.gender && o.family !== member.family && !married.has(o.id))
        : undefined
      const spouses = [cousin?.id ?? add(member.gender === 'L' ? 'P' : 'L', member.birth + 2)]
      if (cousin) married.add(cousin.id)
      if (!cousin && random() < 0.08 && count() < size) spouses.push(add(member.gender === 'L' ? 'P' : 'L', member.birth + 6))
      married.add(member.id)
      spouses.forEach((spouse, i) => {
        f.union(member.id, spouse, i < spouses.length - 1 ? 'cerai-hidup' : 'menikah')
        const children = 2 + Math.floor(random() * 3)
        for (let n = 0; n < children && count() < size; n++) {
          const gender = random() < 0.5 ? 'L' : 'P'
          const birth = member.birth + 24 + n * 3 + i * 6
          const id = add(gender, birth)
          f.child(id, [member.id, spouse], random() < 0.04 ? 'angkat' : 'kandung')
          next.push({ id, gender, birth, family: index })
        }
      })
    }
    generation = next
  }
  return f.family
}
