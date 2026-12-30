import { SignIn } from './auth/SignIn'
import { useSession } from './auth/useSession'
import { TreeList } from './pages/TreeList'
import { TreePage } from './pages/TreePage'
import { treeIdFrom, useRoute } from './router'

export function App() {
  const session = useSession()
  const treeId = treeIdFrom(useRoute())
  if (session === undefined) return <p className="pesan" role="status">Memeriksa login…</p>
  if (session === null) return <SignIn />
  const email = session.user.email ?? 'Akun Google'
  return treeId
    ? <TreePage key={`${session.user.id}/${treeId}`} treeId={treeId} email={email} />
    : <TreeList key={session.user.id} email={email} />
}
