import { useEffect, useState, type FormEvent } from 'react';
import { Award, Minus, Pencil, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import {
  adjustCustomerPoints,
  deleteCustomer,
  getCustomerByCode,
  listPointsHistory,
} from '../services/firestoreService';
import type { Customer, OperatorSession, PointsEntry } from '../types';
import {
  normalizeCustomerCode,
  SCHEMA_LIMITS,
} from '../validation';
import { CustomerFormModal } from './CustomerFormModal';

interface CustomerLookupTabProps {
  session: OperatorSession;
  preselectedCode?: string | null;
  onClearPreselectedCode?: () => void;
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed.error?.includes('Missing or insufficient permissions')) {
      return 'Permissão insuficiente para consultar este cadastro. Verifique a conta Google conectada.';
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

export function CustomerLookupTab({
  session,
  preselectedCode,
  onClearPreselectedCode,
}: CustomerLookupTabProps) {
  const [codeInput, setCodeInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchedCode, setSearchedCode] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [showCadastro, setShowCadastro] = useState(false);

  const [history, setHistory] = useState<PointsEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [showPointsForm, setShowPointsForm] = useState(false);
  const [pointsDelta, setPointsDelta] = useState('');
  const [pointsMode, setPointsMode] = useState<'add' | 'redeem'>('add');
  const [pointsReason, setPointsReason] = useState('');
  const [savingPoints, setSavingPoints] = useState(false);

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function executeLookup(rawCode: string) {
    setErrorMsg(null);
    setConfirmDelete(false);
    setShowCadastro(false);
    setShowPointsForm(false);
    setHistory([]);

    const trimmed = rawCode.trim();
    if (!trimmed || trimmed.length > 128) {
      setErrorMsg('Informe um código de cadastro válido para consultar.');
      return;
    }

    const normalized = normalizeCustomerCode(rawCode);
    setCodeInput(trimmed.toUpperCase());
    setSearching(true);
    setSearchedCode(normalized);

    try {
      const found = await getCustomerByCode(trimmed);
      setCustomer(found);
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Erro ao consultar código.'));
      setCustomer(null);
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    if (preselectedCode) {
      void executeLookup(preselectedCode);
      onClearPreselectedCode?.();
    }
  }, [preselectedCode, onClearPreselectedCode]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    await executeLookup(codeInput);
  }

  async function handleOpenCadastro() {
    if (!customer) return;
    const nextState = !showCadastro;
    setShowCadastro(nextState);
    if (nextState) {
      setLoadingHistory(true);
      try {
        const entries = await listPointsHistory(customer.id, customer.sourceCollection);
        setHistory(entries);
      } catch (err) {
        setErrorMsg(formatErrorMessage(err, 'Erro ao carregar histórico.'));
      } finally {
        setLoadingHistory(false);
      }
    }
  }

  async function handlePointsSubmit(e: FormEvent) {
    e.preventDefault();
    if (!customer) return;
    setErrorMsg(null);

    const amount = Number.parseInt(pointsDelta, 10);
    if (Number.isNaN(amount) || amount <= 0) {
      setErrorMsg('Informe uma quantidade positiva de pontos.');
      return;
    }

    const signedDelta = pointsMode === 'add' ? amount : -amount;
    setSavingPoints(true);
    try {
      const updated = await adjustCustomerPoints({
        customer,
        delta: signedDelta,
        reason:
          pointsReason.trim() ||
          (pointsMode === 'add' ? 'Crédito de pontuação' : 'Resgate de pontuação'),
        operator: session,
      });
      setCustomer(updated);
      setPointsDelta('');
      setPointsReason('');
      setShowPointsForm(false);
      if (showCadastro) {
        const entries = await listPointsHistory(updated.id, updated.sourceCollection);
        setHistory(entries);
      }
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Erro ao atualizar pontuação.'));
    } finally {
      setSavingPoints(false);
    }
  }

  async function handleDeleteCustomer() {
    if (!customer) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await deleteCustomer(customer.codigo);
      setCustomer(null);
      setSearchedCode(null);
      setCodeInput('');
      setShowCadastro(false);
      setConfirmDelete(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir cliente.');
    } finally {
      setDeleting(false);
    }
  }

  const isMaster = session.role === 'master';

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Consulta por Código de Cadastro
            </h1>
            <p className="text-sm text-slate-600">
              Digite o código do cliente para visualizar a pontuação e acessar o cadastro completo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode('create')}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>Novo Cliente</span>
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="codigo-cadastro" className="block text-sm font-medium text-slate-700 mb-1.5">
              Código de cadastro
            </label>
            <input
              id="codigo-cadastro"
              type="text"
              autoFocus
              maxLength={SCHEMA_LIMITS.customer.codigoMax}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Digite o código (ex: CLI-001)"
              className="w-full min-h-[46px] px-4 py-2.5 font-mono text-base text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
            />
          </div>
          <div className="sm:self-end">
            <button
              type="submit"
              disabled={searching}
              className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{searching ? 'Consultando...' : 'Consultar'}</span>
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

      {searching && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-4 animate-pulse">
          <div className="h-4 w-48 bg-slate-200 rounded" />
          <div className="h-12 w-36 bg-slate-200 rounded" />
          <div className="h-10 w-32 bg-slate-100 rounded" />
        </div>
      )}

      {!searching && searchedCode && !customer && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Cliente não encontrado
            </h2>
            <p className="text-sm text-slate-600">
              Não há registro cadastrado para o código{' '}
              <span className="font-mono font-medium text-slate-900">{searchedCode}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode('create')}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>Cadastrar com este código</span>
          </button>
        </section>
      )}

      {!searching && customer && (
        <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-800">{customer.codigo}</span>
                  <span aria-hidden="true">·</span>
                  <span>{customer.nome}</span>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-5xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {customer.pontuacao.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-base font-medium text-slate-500">pontos</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPointsForm((prev) => !prev)}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Award className="w-4 h-4" aria-hidden="true" />
                <span>{showPointsForm ? 'Fechar lançamento' : 'Movimentar pontos'}</span>
              </button>
            </div>

            {showPointsForm && (
              <form
                onSubmit={handlePointsSubmit}
                className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-3">
                  <span className="block text-xs font-medium text-slate-600 mb-1.5">Operação</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setPointsMode('add')}
                      className={`min-h-[36px] inline-flex items-center justify-center gap-1 px-2 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                        pointsMode === 'add'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Adicionar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPointsMode('redeem')}
                      className={`min-h-[36px] inline-flex items-center justify-center gap-1 px-2 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                        pointsMode === 'redeem'
                          ? 'bg-white text-amber-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Resgatar</span>
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="points-amount"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Quantidade
                  </label>
                  <input
                    id="points-amount"
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.pointsEntry.deltaMax}
                    required
                    value={pointsDelta}
                    onChange={(e) => setPointsDelta(e.target.value)}
                    placeholder="Ex: 100"
                    className="w-full min-h-[42px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="points-reason"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Motivo / Referência
                  </label>
                  <input
                    id="points-reason"
                    type="text"
                    maxLength={SCHEMA_LIMITS.pointsEntry.reasonMax}
                    value={pointsReason}
                    onChange={(e) => setPointsReason(e.target.value)}
                    placeholder="Compra na loja, bonificação..."
                    className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={savingPoints}
                    className="w-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {savingPoints ? 'Salvando...' : 'Aplicar'}
                  </button>
                </div>
              </form>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handleOpenCadastro}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                Cadastro
              </button>
            </div>
          </div>

          {showCadastro && (
            <div className="p-6 sm:p-8 space-y-8 bg-slate-50/40">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Dados do Cliente
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atualizado em {formatTimestamp(customer.updatedAt)}
                    {customer.sourceCollection ? ` · Coleção: ${customer.sourceCollection}` : ''}
                  </p>
                </div>

                {isMaster && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalMode('edit')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editar dados</span>
                    </button>

                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Excluir</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={handleDeleteCustomer}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 border-t border-slate-200 pt-6">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Código de cadastro</dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                    {customer.codigo}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Nome completo</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">{customer.nome}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Pontuação atual</dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {customer.pontuacao.toLocaleString('pt-BR')} pontos
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">CPF / CNPJ</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-800">
                    {customer.cpf || 'Não informado'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Telefone / WhatsApp</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-800">
                    {customer.telefone || 'Não informado'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">E-mail</dt>
                  <dd className="mt-1 text-sm text-slate-800 break-all">
                    {customer.email || 'Não informado'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Data de nascimento</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-800">
                    {customer.dataNascimento || 'Não informada'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-slate-500">Endereço</dt>
                  <dd className="mt-1 text-sm text-slate-800">
                    {customer.endereco || 'Não informado'}
                  </dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs font-medium text-slate-500">Observações</dt>
                  <dd className="mt-1 text-sm text-slate-800 whitespace-pre-line">
                    {customer.observacoes || 'Sem observações registradas.'}
                  </dd>
                </div>

                {customer.extraFields &&
                  customer.extraFields.length > 0 &&
                  customer.extraFields.map((field) => (
                    <div key={field.key}>
                      <dt className="text-xs font-medium text-slate-500">{field.key}</dt>
                      <dd className="mt-1 text-sm text-slate-800 break-words">{field.value}</dd>
                    </div>
                  ))}
              </dl>

              <div className="border-t border-slate-200 pt-6 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Histórico recente de pontuação
                </h3>
                {loadingHistory ? (
                  <p className="text-sm text-slate-500">Carregando movimentações...</p>
                ) : history.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Nenhuma movimentação registrada após o cadastro inicial.
                  </p>
                ) : (
                  <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-3">Data</th>
                          <th className="py-2.5 px-3">Motivo</th>
                          <th className="py-2.5 px-3">Operador</th>
                          <th className="py-2.5 px-3 text-right">Movimento</th>
                          <th className="py-2.5 px-3 text-right">Saldo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {history.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {formatTimestamp(entry.createdAt)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">{entry.reason}</td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                              {entry.operatorUsername} ·{' '}
                              {entry.operatorRole === 'master' ? 'Master' : 'Loja'}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-mono text-xs font-semibold text-right whitespace-nowrap ${
                                entry.delta > 0 ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-900 text-right whitespace-nowrap">
                              {entry.newBalance.toLocaleString('pt-BR')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {modalMode && (
        <CustomerFormModal
          mode={modalMode}
          initialCode={modalMode === 'create' ? searchedCode ?? codeInput : undefined}
          customer={modalMode === 'edit' ? customer : undefined}
          onClose={() => setModalMode(null)}
          onSaved={(saved) => {
            setModalMode(null);
            setCustomer(saved);
            setSearchedCode(saved.codigo);
            setCodeInput(saved.codigo);
            setShowCadastro(true);
          }}
        />
      )}
    </div>
  );
}
