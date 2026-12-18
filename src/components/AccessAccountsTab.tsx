import { useEffect, useState, type FormEvent } from 'react';
import { Plus, ShieldCheck, Store, Trash2 } from 'lucide-react';
import {
  createAccessAccount,
  deleteAccessAccount,
  listAccessAccounts,
  updateAccessAccount,
} from '../services/firestoreService';
import type { AccessAccount, AccessRole, OperatorSession } from '../types';
import { normalizeUsername, SCHEMA_LIMITS, validateUsername } from '../validation';

interface AccessAccountsTabProps {
  session: OperatorSession;
}

export function AccessAccountsTab({ session }: AccessAccountsTabProps) {
  const [accounts, setAccounts] = useState<AccessAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AccessRole>('loja');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function loadAccounts() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await listAccessAccounts();
      setAccounts(items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar usuários.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAccounts();
  }, []);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const userError = validateUsername(username);
    if (userError) {
      setErrorMsg(userError);
      return;
    }

    const cleanName = displayName.trim();
    if (
      cleanName.length < SCHEMA_LIMITS.accessAccount.displayNameMin ||
      cleanName.length > SCHEMA_LIMITS.accessAccount.displayNameMax
    ) {
      setErrorMsg('Informe o nome da loja ou responsável (mínimo 2 caracteres).');
      return;
    }

    if (
      password.length < SCHEMA_LIMITS.accessAccount.passwordMin ||
      password.length > SCHEMA_LIMITS.accessAccount.passwordMax
    ) {
      setErrorMsg(
        `A senha deve ter entre ${SCHEMA_LIMITS.accessAccount.passwordMin} e ${SCHEMA_LIMITS.accessAccount.passwordMax} caracteres.`
      );
      return;
    }

    const normalized = normalizeUsername(username);
    if (accounts.some((a) => a.id === normalized)) {
      setErrorMsg(`O usuário "${normalized}" já está cadastrado.`);
      return;
    }

    setCreating(true);
    try {
      const created = await createAccessAccount({
        username: normalized,
        displayName: cleanName,
        role,
        password,
      });
      setAccounts((prev) => [...prev, created]);
      setUsername('');
      setDisplayName('');
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar acesso.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(account: AccessAccount) {
    setErrorMsg(null);
    try {
      await updateAccessAccount(account.id, { active: !account.active });
      setAccounts((prev) =>
        prev.map((a) => (a.id === account.id ? { ...a, active: !account.active } : a))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar acesso.');
    }
  }

  async function handleDelete(accountId: string) {
    setErrorMsg(null);
    try {
      await deleteAccessAccount(accountId);
      setAccounts((prev) => prev.filter((a) => a.id !== accountId));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover acesso.');
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Acessos Loja e Master
          </h1>
          <p className="text-sm text-slate-600">
            Gerencie usuários e senhas que possuem permissão de acesso ao sistema.
          </p>
        </div>

        <form
          onSubmit={handleCreateSubmit}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-200"
        >
          <div className="sm:col-span-2">
            <label htmlFor="acc-role" className="block text-xs font-medium text-slate-600 mb-1.5">
              Perfil
            </label>
            <select
              id="acc-role"
              value={role}
              onChange={(e) => setRole(e.target.value as AccessRole)}
              className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              <option value="loja">Loja</option>
              <option value="master">Master</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="acc-user" className="block text-xs font-medium text-slate-600 mb-1.5">
              Usuário
            </label>
            <input
              id="acc-user"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.accessAccount.usernameMax}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ex: loja02"
              className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="acc-name" className="block text-xs font-medium text-slate-600 mb-1.5">
              Loja / Responsável
            </label>
            <input
              id="acc-name"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.accessAccount.displayNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Filial Shopping"
              className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="acc-pass" className="block text-xs font-medium text-slate-600 mb-1.5">
              Senha
            </label>
            <input
              id="acc-pass"
              type="password"
              required
              maxLength={SCHEMA_LIMITS.accessAccount.passwordMax}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mín. 4 dígitos"
              className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{creating ? 'Criando...' : 'Adicionar'}</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
          >
            {errorMsg}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-2 animate-pulse">
            <div className="h-10 bg-slate-100 rounded" />
            <div className="h-10 bg-slate-100 rounded" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Usuário</th>
                  <th className="py-3 px-4">Loja / Responsável</th>
                  <th className="py-3 px-4">Perfil</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {accounts.map((account) => {
                  const isSelf = account.username === session.username;
                  return (
                    <tr key={account.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {account.username}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{account.displayName}</td>
                      <td className="py-3 px-4 text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          {account.role === 'master' ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                          ) : (
                            <Store className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          )}
                          <span>{account.role === 'master' ? 'Master' : 'Loja'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={account.active ? 'text-emerald-700' : 'text-slate-500'}>
                          {account.active ? 'Ativo' : 'Desativado'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(account)}
                              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline-offset-4 hover:underline cursor-pointer"
                            >
                              {account.active ? 'Desativar' : 'Ativar'}
                            </button>
                          )}

                          {!isSelf &&
                            (confirmDeleteId === account.id ? (
                              <span className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(account.id)}
                                  className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(account.id)}
                                aria-label={`Remover ${account.username}`}
                                className="text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}

                          {isSelf && (
                            <span className="text-xs text-slate-400">Sessão atual</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
