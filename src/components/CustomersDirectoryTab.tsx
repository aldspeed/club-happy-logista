import { useEffect, useState } from 'react';
import { RefreshCw, Search, UserPlus } from 'lucide-react';
import { auth } from '../firebase';
import {
  isTokenAdminEmail,
  listCustomers,
  subscribeToCustomers,
} from '../services/firestoreService';
import type { Customer } from '../types';
import { CustomerFormModal } from './CustomerFormModal';

interface CustomersDirectoryTabProps {
  onSelectCustomerCode: (code: string) => void;
}

export function CustomersDirectoryTab({ onSelectCustomerCode }: CustomersDirectoryTabProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterText, setFilterText] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function extractErrorMessage(err: unknown): string {
    let msg = 'Erro ao listar clientes.';
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        msg = parsed.error?.includes('Missing or insufficient permissions')
          ? 'Permissão insuficiente para listar os clientes. Verifique a conta Google conectada.'
          : parsed.error || msg;
      } catch {
        msg = err.message || msg;
      }
    }
    return msg;
  }

  async function loadCustomers() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await listCustomers();
      setCustomers(items);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    const unsubscribe = subscribeToCustomers(
      (items) => {
        setCustomers(items);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(extractErrorMessage(err));
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const filtered = customers.filter((c) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      c.codigo.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q) ||
      c.nome.toLowerCase().includes(q) ||
      c.cpf.toLowerCase().includes(q) ||
      c.telefone.toLowerCase().includes(q) ||
      (c.extraFields?.some((f) => f.value.toLowerCase().includes(q)) ?? false)
    );
  });

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Clientes Cadastrados
          </h1>
          <p className="text-sm text-slate-600">
            Selecione um cliente para consultar pontuação e abrir os dados completos.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadCustomers()}
            aria-label="Atualizar lista"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>Novo Cliente</span>
          </button>
        </div>
      </div>

      <div className="relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filtrar por código, nome, CPF ou telefone..."
          className="w-full min-h-[42px] pl-10 pr-4 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
        />
      </div>

      {!isTokenAdminEmail() && (
        <div
          role="status"
          className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5"
        >
          Conta Google conectada ({auth.currentUser?.email || 'não identificada'}) não é a conta principal
          (aldspeed@gmail.com); apenas cadastros vinculados a essa conta serão listados.
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-10 bg-slate-100 rounded" />
          <div className="h-10 bg-slate-100 rounded" />
          <div className="h-10 bg-slate-100 rounded" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center space-y-3 border border-dashed border-slate-200 rounded-md">
          <p className="text-sm text-slate-600">
            {customers.length === 0
              ? 'Nenhum cliente cadastrado ainda.'
              : 'Nenhum cliente corresponde ao filtro informado.'}
          </p>
          {customers.length === 0 && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>Cadastrar Primeiro Cliente</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Nome</th>
                <th className="py-3 px-4">Telefone</th>
                <th className="py-3 px-4 text-right">Pontuação</th>
                <th className="py-3 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.map((item) => (
                <tr key={`${item.sourceCollection ?? 'customers'}-${item.id}`} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap align-top">
                    {item.codigo}
                  </td>
                  <td className="py-3 px-4 align-top">
                    <div className="font-medium text-slate-900">{item.nome}</div>
                    {(() => {
                      const visibleExtra = (item.extraFields ?? []).filter(
                        (f) => f.key.toLowerCase() !== 'uid'
                      );
                      if (visibleExtra.length === 0) return null;
                      return (
                        <div className="mt-1 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
                          {visibleExtra.map((f, idx) => (
                            <span key={f.key}>
                              {idx > 0 && (
                                <span className="mr-2 text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                              )}
                              {f.key}: <span className="text-slate-700 font-mono">{f.value}</span>
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap align-top">
                    {item.telefone || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 text-right whitespace-nowrap align-top">
                    {item.pontuacao.toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                    <button
                      type="button"
                      onClick={() => onSelectCustomerCode(item.codigo)}
                      className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline cursor-pointer"
                    >
                      Abrir consulta
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreateModal && (
        <CustomerFormModal
          mode="create"
          onClose={() => setShowCreateModal(false)}
          onSaved={(created) => {
            setShowCreateModal(false);
            setCustomers((prev) => [created, ...prev]);
            onSelectCustomerCode(created.codigo);
          }}
        />
      )}
    </div>
  );
}
