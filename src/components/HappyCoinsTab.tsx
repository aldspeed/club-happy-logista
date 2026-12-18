import { useEffect, useState, type FormEvent } from 'react';
import { Coins, Minus, Plus, Search } from 'lucide-react';
import {
  adjustCustomerPoints,
  getCustomerByCode,
  listPointsHistory,
  subscribeToCustomers,
} from '../services/firestoreService';
import type { Customer, OperatorSession, PointsEntry } from '../types';
import { SCHEMA_LIMITS } from '../validation';

interface HappyCoinsTabProps {
  session: OperatorSession;
}

const PRESET_AMOUNTS = [10, 25, 50, 100, 250] as const;

function formatErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed.error?.includes('Missing or insufficient permissions')) {
      return 'Permissão insuficiente no banco de dados. Verifique a conta Google conectada.';
    }
    return parsed.error || fallback;
  } catch {
    return err.message || fallback;
  }
}

function formatTimestamp(ts?: { toDate: () => Date } | null): string {
  if (!ts) return '—';
  try {
    return ts.toDate().toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return '—';
  }
}

export function HappyCoinsTab({ session }: HappyCoinsTabProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [searchingCode, setSearchingCode] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [history, setHistory] = useState<PointsEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoadingList(true);
    const unsubscribe = subscribeToCustomers(
      (items) => {
        setCustomers(items);
        setLoadingList(false);
        setSelectedCustomer((prev) => {
          if (!prev && items.length === 1) {
            return items[0];
          }
          if (!prev) return null;
          const updated = items.find(
            (item) =>
              item.id === prev.id &&
              (item.sourceCollection ?? 'customers') === (prev.sourceCollection ?? 'customers')
          );
          return updated ?? prev;
        });
      },
      (err) => {
        setErrorMsg(formatErrorMessage(err, 'Erro ao carregar clientes.'));
        setLoadingList(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!selectedCustomer) {
      setHistory([]);
      return;
    }
    let active = true;
    setLoadingHistory(true);
    listPointsHistory(selectedCustomer.id, selectedCustomer.sourceCollection)
      .then((entries) => {
        if (active) setHistory(entries);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCustomer?.id, selectedCustomer?.sourceCollection, selectedCustomer?.pontuacao]);

  const filteredCustomers = customers.filter((c) => {
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      c.codigo.toLowerCase().includes(q) ||
      c.nome.toLowerCase().includes(q) ||
      c.telefone.toLowerCase().includes(q) ||
      c.cpf.toLowerCase().includes(q)
    );
  });

  async function handleDirectCodeSearch(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const trimmed = searchText.trim();
    if (!trimmed) return;

    setSearchingCode(true);
    try {
      const found = await getCustomerByCode(trimmed);
      if (found) {
        setSelectedCustomer(found);
      } else if (filteredCustomers.length === 1) {
        setSelectedCustomer(filteredCustomers[0]);
      } else {
        setErrorMsg(`Nenhum cliente encontrado com o código "${trimmed.toUpperCase()}".`);
      }
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Erro ao buscar código no banco de dados.'));
    } finally {
      setSearchingCode(false);
    }
  }

  const parsedAmount = Number.parseInt(amountInput, 10);
  const validPositiveAmount = !Number.isNaN(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const projectedBalance = selectedCustomer
    ? mode === 'add'
      ? selectedCustomer.pontuacao + validPositiveAmount
      : selectedCustomer.pontuacao - validPositiveAmount
    : 0;

  async function handleSubmitCoins(e: FormEvent) {
    e.preventDefault();
    if (!selectedCustomer) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (validPositiveAmount <= 0) {
      setErrorMsg('Informe uma quantidade positiva de moedas Happy.');
      return;
    }

    const signedDelta = mode === 'add' ? validPositiveAmount : -validPositiveAmount;
    if (selectedCustomer.pontuacao + signedDelta < 0) {
      setErrorMsg('O cliente não possui saldo suficiente de moedas Happy para essa remoção.');
      return;
    }

    setSaving(true);
    try {
      const updated = await adjustCustomerPoints({
        customer: selectedCustomer,
        delta: signedDelta,
        reason:
          reason.trim() ||
          (mode === 'add' ? 'Inclusão de moedas Happy' : 'Remoção de moedas Happy'),
        operator: session,
      });
      setSelectedCustomer(updated);
      setAmountInput('');
      setReason('');
      setSuccessMsg(
        mode === 'add'
          ? `+${validPositiveAmount.toLocaleString('pt-BR')} moedas Happy incluídas para ${updated.codigo}. Novo saldo: ${updated.pontuacao.toLocaleString('pt-BR')}.`
          : `-${validPositiveAmount.toLocaleString('pt-BR')} moedas Happy removidas de ${updated.codigo}. Novo saldo: ${updated.pontuacao.toLocaleString('pt-BR')}.`
      );
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Não foi possível atualizar as moedas Happy.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch min-w-0">
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 sm:p-6 flex flex-col space-y-4 min-w-0">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Moedas Happy
          </h1>
          <p className="text-sm text-slate-600">
            Selecione um cliente ou busque pelo código para incluir ou remover moedas Happy.
          </p>
        </div>

        <form onSubmit={handleDirectCodeSearch} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Código, nome ou telefone..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <button
            type="submit"
            disabled={searchingCode}
            className="min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {searchingCode ? 'Buscando...' : 'Buscar'}
          </button>
        </form>

        <div className="flex-1 min-h-[180px] max-h-[calc(100dvh-310px)] overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-200">
          {loadingList ? (
            <div className="p-4 space-y-2 animate-pulse">
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-12 bg-slate-100 rounded" />
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Nenhum cliente encontrado.
            </div>
          ) : (
            filteredCustomers.map((item) => {
              const isSelected =
                selectedCustomer?.id === item.id &&
                (selectedCustomer?.sourceCollection ?? 'customers') ===
                  (item.sourceCollection ?? 'customers');
              return (
                <button
                  key={`${item.sourceCollection ?? 'customers'}-${item.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(item);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-amber-50/90' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-800 shrink-0">
                        {item.codigo}
                      </span>
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {item.nome}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono truncate">
                      {item.telefone || 'Sem telefone'}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {item.pontuacao.toLocaleString('pt-BR')}
                    </div>
                    <div className="text-[11px] text-amber-700 font-medium">moedas</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 sm:p-6 flex flex-col justify-between space-y-5 min-w-0">
        {!selectedCustomer ? (
          <div className="my-auto py-16 text-center space-y-2">
            <Coins className="w-8 h-8 text-amber-500 mx-auto" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Selecione um cliente ao lado
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Escolha um cadastro na lista ou digite o código do cliente para incluir ou remover
              moedas Happy.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-800">
                    {selectedCustomer.codigo}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700">{selectedCustomer.nome}</span>
                  {selectedCustomer.telefone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{selectedCustomer.telefone}</span>
                    </>
                  )}
                </div>
                <div className="flex items-baseline gap-2.5 pt-1">
                  <span className="font-mono text-5xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {selectedCustomer.pontuacao.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-base font-semibold text-amber-700">moedas Happy</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMode('add');
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'add'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Incluir</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('remove');
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'remove'
                      ? 'bg-white text-amber-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Minus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Remover</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitCoins} className="space-y-5">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600">Atalhos de quantidade</span>
                <div className="flex flex-wrap gap-2">
                  {PRESET_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInput(String(preset))}
                      className="min-h-[38px] px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-amber-100 hover:text-amber-900 border border-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {mode === 'add' ? `+${preset}` : `-${preset}`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="happy-coins-amount"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Quantidade de moedas Happy
                  </label>
                  <input
                    id="happy-coins-amount"
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.pointsEntry.deltaMax}
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Ex: 50"
                    className="w-full min-h-[44px] px-3.5 py-2 font-mono text-base text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="happy-coins-reason"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Motivo / Observação
                  </label>
                  <input
                    id="happy-coins-reason"
                    type="text"
                    maxLength={SCHEMA_LIMITS.pointsEntry.reasonMax}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={
                      mode === 'add' ? 'Compra na loja, bonificação...' : 'Resgate de prêmio...'
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="text-sm text-slate-600">
                  Saldo previsto:{' '}
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      projectedBalance < 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {projectedBalance.toLocaleString('pt-BR')} moedas Happy
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={saving || validPositiveAmount <= 0 || projectedBalance < 0}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white rounded-md disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'add'
                      ? 'bg-blue-700 hover:bg-blue-800'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {mode === 'add' ? (
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Minus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {saving
                      ? 'Salvando...'
                      : mode === 'add'
                        ? 'Incluir Moedas Happy'
                        : 'Remover Moedas Happy'}
                  </span>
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

            {successMsg && (
              <div
                role="status"
                className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5"
              >
                {successMsg}
              </div>
            )}

            {history.length > 0 && (
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Últimas movimentações registradas
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-2 px-3">Data</th>
                        <th className="py-2 px-3">Motivo</th>
                        <th className="py-2 px-3 text-right">Movimento</th>
                        <th className="py-2 px-3 text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {loadingHistory ? (
                        <tr>
                          <td colSpan={4} className="py-3 px-3 text-slate-500">
                            Carregando histórico...
                          </td>
                        </tr>
                      ) : (
                        history.slice(0, 5).map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                              {formatTimestamp(entry.createdAt)}
                            </td>
                            <td className="py-2 px-3 text-slate-800">{entry.reason}</td>
                            <td
                              className={`py-2 px-3 font-mono font-semibold text-right whitespace-nowrap ${
                                entry.delta > 0 ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                            </td>
                            <td className="py-2 px-3 font-mono font-medium text-slate-900 text-right whitespace-nowrap">
                              {entry.newBalance.toLocaleString('pt-BR')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
