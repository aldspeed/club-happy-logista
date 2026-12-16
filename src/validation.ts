export const SCHEMA_LIMITS = {
  accessAccount: {
    usernameMin: 2,
    usernameMax: 32,
    usernamePattern: /^[a-zA-Z0-9_-]+$/,
    displayNameMin: 2,
    displayNameMax: 80,
    passwordMin: 4,
    passwordMax: 64,
  },
  customer: {
    codigoMin: 2,
    codigoMax: 32,
    codigoPattern: /^[A-Z0-9_-]+$/,
    nomeMin: 2,
    nomeMax: 120,
    pontuacaoMin: 0,
    pontuacaoMax: 10_000_000,
    cpfMax: 20,
    telefoneMax: 24,
    emailMax: 120,
    enderecoMax: 240,
    dataNascimentoMax: 20,
    observacoesMax: 500,
  },
  pointsEntry: {
    deltaMin: -1_000_000,
    deltaMax: 1_000_000,
    reasonMin: 1,
    reasonMax: 160,
  },
} as const;

export function normalizeCustomerCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-');
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateCustomerCode(code: string): string | null {
  const normalized = normalizeCustomerCode(code);
  if (
    normalized.length < SCHEMA_LIMITS.customer.codigoMin ||
    normalized.length > SCHEMA_LIMITS.customer.codigoMax
  ) {
    return `O código de cadastro deve ter entre ${SCHEMA_LIMITS.customer.codigoMin} e ${SCHEMA_LIMITS.customer.codigoMax} caracteres.`;
  }
  if (!SCHEMA_LIMITS.customer.codigoPattern.test(normalized)) {
    return 'Use apenas letras, números, hífen (-) ou sublinhado (_) no código de cadastro.';
  }
  return null;
}

export function validateUsername(username: string): string | null {
  const trimmed = username.trim();
  if (
    trimmed.length < SCHEMA_LIMITS.accessAccount.usernameMin ||
    trimmed.length > SCHEMA_LIMITS.accessAccount.usernameMax
  ) {
    return `O usuário deve ter entre ${SCHEMA_LIMITS.accessAccount.usernameMin} e ${SCHEMA_LIMITS.accessAccount.usernameMax} caracteres.`;
  }
  if (!SCHEMA_LIMITS.accessAccount.usernamePattern.test(trimmed)) {
    return 'O usuário deve conter apenas letras, números, hífen (-) ou sublinhado (_).';
  }
  return null;
}

export function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}
