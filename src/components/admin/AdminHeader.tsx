import { useState } from 'react'
import { Menu, LogOut, User, KeyRound } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui'
import { userRoles } from '@/config'

interface AdminHeaderProps {
  onMenuClick: () => void
}

export function AdminHeader({ onMenuClick }: AdminHeaderProps) {
  const { user, logout } = useAuth()
  const roleLabel = user?.role ? userRoles[user.role] || user.role : 'Admin'

  const [pwdOpen, setPwdOpen] = useState(false)
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [pwdLoading, setPwdLoading] = useState(false)
  const [pwdMsg, setPwdMsg] = useState<string | null>(null)

  const handleChangePassword = async () => {
    setPwdMsg(null)
    if (newPwd.length < 6) { setPwdMsg('A senha deve ter pelo menos 6 caracteres.'); return }
    if (newPwd !== confirmPwd) { setPwdMsg('As senhas não conferem.'); return }
    if (!user?.id) { setPwdMsg('Usuário não identificado.'); return }
    setPwdLoading(true)
    try {
      const res = await fetch('/api/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: user.id, password: newPwd }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Erro ao alterar senha')
      setPwdMsg('Senha alterada com sucesso!')
      setNewPwd('')
      setConfirmPwd('')
    } catch (err) {
      setPwdMsg(err instanceof Error ? err.message : 'Erro ao alterar senha')
    } finally {
      setPwdLoading(false)
    }
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 lg:px-6">
      <button
        onClick={onMenuClick}
        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:text-brand-white lg:hidden"
      >
        <Menu size={20} />
      </button>

      <div className="flex-1" />

      <div className="flex items-center gap-3">
        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium text-brand-white">{user?.name || 'Admin'}</p>
          <p className="text-xs text-muted">{roleLabel}</p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/20 text-accent">
          <User size={18} />
        </div>
        <Button variant="ghost" size="sm" onClick={() => { setPwdOpen(true); setPwdMsg(null) }} title="Alterar senha">
          <KeyRound size={16} />
        </Button>
        <Button variant="ghost" size="sm" onClick={logout}>
          <LogOut size={16} />
        </Button>
      </div>

      {pwdOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setPwdOpen(false)}>
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-base font-semibold text-brand-white">Alterar senha</h3>
            <div className="space-y-3">
              <input
                type="password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Nova senha (mín. 6 caracteres)"
                className="w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white"
              />
              <input
                type="password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Confirmar nova senha"
                className="w-full rounded-lg border border-border bg-surface-hover px-3 py-2.5 text-sm text-brand-white"
              />
            </div>
            {pwdMsg && (
              <p className={`mt-3 text-xs ${pwdMsg.includes('sucesso') ? 'text-green-400' : 'text-red-400'}`}>{pwdMsg}</p>
            )}
            <div className="mt-4 flex gap-2">
              <Button variant="ghost" className="flex-1 text-sm h-10" onClick={() => setPwdOpen(false)}>
                Cancelar
              </Button>
              <Button className="flex-1 text-sm h-10" onClick={handleChangePassword} disabled={pwdLoading}>
                {pwdLoading ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
