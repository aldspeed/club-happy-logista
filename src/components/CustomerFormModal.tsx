import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { createCustomer, updateCustomerDetails } from '../services/firestoreService';
import type { Customer } from '../types';
import {
  normalizeCustomerCode,
  SCHEMA_LIMITS,
  validateCustomerCode,
} from '../validation';

interface CustomerFormModalProps {
  mode: 'create' | 'edit';
  initialCode?: string;
  customer?: Customer | null;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
}

export function CustomerFormModal({
  mode,
  initialCode = '',
  customer,
  onClose,
  onSaved,
}: CustomerFormModalProps) {
  const [codigo, setCodigo] = useState(
    mode === 'edit' && customer ? customer.codigo : normalizeCustomerCode(initialCode)
  );
  const [nome, setNome] = useState(mode === 'edit' && customer ? customer.nome : '');
  const [pontuacao, setPontuacao] = useState(
    mode === 'edit' && customer ? String(customer.pontuacao) : '0'
  );
  const [cpf, setCpf] = useState(mode === 'edit' && customer ? customer.cpf : '');
  const [telefone, setTelefone] = useState(mode === 'edit' && customer ? customer.telefone : '');
  const [email, setEmail] = useState(mode === 'edit' && customer ? customer.email : '');
  const [dataNascimento, setDataNascimento] = useState(
    mode === 'edit' && customer ? customer.dataNascimento : ''
  );
  const [endereco, setEndereco] = useState(mode === 'edit' && customer ? customer.endereco : '');
  const [observacoes, setObservacoes] = useState(
    mode === 'edit' && customer ? customer.observacoes : ''
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const codeError = validateCustomerCode(codigo);
    if (codeError) {
      setErrorMsg(codeError);
      return;
    }

    const cleanNome = nome.trim();
    if (
      cleanNome.length < SCHEMA_LIMITS.customer.nomeMin ||
      cleanNome.length > SCHEMA_LIMITS.customer.nomeMax
    ) {
      setErrorMsg(
        `O nome deve ter entre ${SCHEMA_LIMITS.customer.nomeMin} e ${SCHEMA_LIMITS.customer.nomeMax} caracteres.`
      );
      return;
    }

    const parsedPoints = Number.parseInt(pontuacao || '0', 10);
    if (
      mode === 'create' &&
      (Number.isNaN(parsedPoints) ||
        parsedPoints < SCHEMA_LIMITS.customer.pontuacaoMin ||
        parsedPoints > SCHEMA_LIMITS.customer.pontuacaoMax)
    ) {
      setErrorMsg('Informe uma pontuação inicial válida (0 ou maior).');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'create') {
        const created = await createCustomer({
          codigo,
          nome: cleanNome,
          pontuacao: parsedPoints,
          cpf,
          telefone,
          email,
          endereco,
          dataNascimento,
          observacoes,
        });
        onSaved(created);
      } else if (customer) {
        const updated = await updateCustomerDetails(customer, {
          nome: cleanNome,
          cpf,
          telefone,
          email,
          endereco,
          dataNascimento,
          observacoes,
        });
        onSaved(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar cadastro.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6 space-y-4 my-auto">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <h2 id="customer-modal-title" className="font-display text-xl font-bold text-slate-900">
            {mode === 'create' ? 'Novo Cadastro de Cliente' : `Editar Cadastro · ${customer?.codigo}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="form-codigo" className="block text-sm font-medium text-slate-700 mb-1">
                Código de cadastro *
              </label>
              <input
                id="form-codigo"
                type="text"
                required
                disabled={mode === 'edit'}
                maxLength={SCHEMA_LIMITS.customer.codigoMax}
                value={codigo}
                onChange={(e) => setCodigo(normalizeCustomerCode(e.target.value))}
                placeholder="ex: CLI-001"
                className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            {mode === 'create' ? (
              <div>
                <label
                  htmlFor="form-pontuacao"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Pontuação inicial *
                </label>
                <input
                  id="form-pontuacao"
                  type="number"
                  min={0}
                  max={SCHEMA_LIMITS.customer.pontuacaoMax}
                  required
                  value={pontuacao}
                  onChange={(e) => setPontuacao(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="form-cpf" className="block text-sm font-medium text-slate-700 mb-1">
                  CPF / CNPJ
                </label>
                <input
                  id="form-cpf"
                  type="text"
                  maxLength={SCHEMA_LIMITS.customer.cpfMax}
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="form-nome" className="block text-sm font-medium text-slate-700 mb-1">
              Nome completo *
            </label>
            <input
              id="form-nome"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.customer.nomeMax}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo do cliente"
              className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {mode === 'create' && (
              <div>
                <label htmlFor="form-cpf-create" className="block text-sm font-medium text-slate-700 mb-1">
                  CPF / CNPJ
                </label>
                <input
                  id="form-cpf-create"
                  type="text"
                  maxLength={SCHEMA_LIMITS.customer.cpfMax}
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            )}

            <div>
              <label htmlFor="form-telefone" className="block text-sm font-medium text-slate-700 mb-1">
                Telefone / WhatsApp
              </label>
              <input
                id="form-telefone"
                type="text"
                maxLength={SCHEMA_LIMITS.customer.telefoneMax}
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="form-nascimento"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Data de nascimento
              </label>
              <input
                id="form-nascimento"
                type="text"
                maxLength={SCHEMA_LIMITS.customer.dataNascimentoMax}
                value={dataNascimento}
                onChange={(e) => setDataNascimento(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="w-full min-h-[40px] px-3 py-2 font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label htmlFor="form-email" className="block text-sm font-medium text-slate-700 mb-1">
                E-mail
              </label>
              <input
                id="form-email"
                type="email"
                maxLength={SCHEMA_LIMITS.customer.emailMax}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@email.com"
                className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="form-endereco" className="block text-sm font-medium text-slate-700 mb-1">
              Endereço
            </label>
            <input
              id="form-endereco"
              type="text"
              maxLength={SCHEMA_LIMITS.customer.enderecoMax}
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              placeholder="Rua, número, bairro, cidade - UF"
              className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="form-observacoes"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Observações
            </label>
            <textarea
              id="form-observacoes"
              rows={2}
              maxLength={SCHEMA_LIMITS.customer.observacoesMax}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Anotações sobre preferências ou histórico do cliente"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Salvando...' : mode === 'create' ? 'Cadastrar Cliente' : 'Salvar Alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
