import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type QuerySnapshot,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { generateSalt, hashPassword } from '../crypto';
import type {
  AccessAccount,
  AccessRole,
  Customer,
  CustomerInput,
  OperatorSession,
  PointsEntry,
} from '../types';
import {
  normalizeCustomerCode,
  normalizeUsername,
  sanitizeString,
  SCHEMA_LIMITS,
} from '../validation';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sessão Google não autenticada.');
  }
  return uid;
}

export async function listAccessAccounts(): Promise<AccessAccount[]> {
  const uid = requireUid();
  const path = 'accessAccounts';
  try {
    const colRef = collection(db, path);
    const q = query(colRef, where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AccessAccount, 'id'>),
      }))
      .sort((a, b) => a.username.localeCompare(b.username));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getAccessAccountByUsername(username: string): Promise<AccessAccount | null> {
  requireUid();
  const id = normalizeUsername(username);
  if (!id) return null;
  const path = `accessAccounts/${id}`;
  try {
    const snap = await getDoc(doc(db, 'accessAccounts', id));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<AccessAccount, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createAccessAccount(params: {
  username: string;
  displayName: string;
  role: AccessRole;
  password: string;
}): Promise<AccessAccount> {
  const uid = requireUid();
  const normalizedId = normalizeUsername(params.username);
  const path = `accessAccounts/${normalizedId}`;
  const salt = generateSalt(16);
  const passwordHash = await hashPassword(salt, params.password);
  const cleanUsername = sanitizeString(normalizedId, SCHEMA_LIMITS.accessAccount.usernameMax);
  const cleanDisplayName = sanitizeString(
    params.displayName || cleanUsername,
    SCHEMA_LIMITS.accessAccount.displayNameMax
  );

  try {
    const docRef = doc(db, 'accessAccounts', normalizedId);
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      throw new Error(`O usuário "${normalizedId}" já está cadastrado.`);
    }

    await setDoc(docRef, {
      username: cleanUsername,
      displayName: cleanDisplayName,
      role: params.role,
      salt,
      passwordHash,
      active: true,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await getDoc(docRef);
    return {
      id: created.id,
      ...(created.data() as Omit<AccessAccount, 'id'>),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('já está cadastrado')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccessAccount(
  accountId: string,
  updates: {
    displayName?: string;
    role?: AccessRole;
    active?: boolean;
    newPassword?: string;
  }
): Promise<void> {
  requireUid();
  const normalizedId = normalizeUsername(accountId);
  const path = `accessAccounts/${normalizedId}`;

  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.displayName === 'string') {
      payload.displayName = sanitizeString(
        updates.displayName,
        SCHEMA_LIMITS.accessAccount.displayNameMax
      );
    }
    if (updates.role) {
      payload.role = updates.role;
    }
    if (typeof updates.active === 'boolean') {
      payload.active = updates.active;
    }
    if (updates.newPassword && updates.newPassword.length > 0) {
      const salt = generateSalt(16);
      payload.salt = salt;
      payload.passwordHash = await hashPassword(salt, updates.newPassword);
    }
    await updateDoc(doc(db, 'accessAccounts', normalizedId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessAccount(accountId: string): Promise<void> {
  requireUid();
  const normalizedId = normalizeUsername(accountId);
  const path = `accessAccounts/${normalizedId}`;
  try {
    await deleteDoc(doc(db, 'accessAccounts', normalizedId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function isTokenAdminEmail(): boolean {
  return auth.currentUser?.email === 'aldspeed@gmail.com' && auth.currentUser?.emailVerified === true;
}

async function fetchQueryFresh(q: Query<DocumentData>): Promise<QuerySnapshot<DocumentData>> {
  try {
    return await getDocsFromServer(q);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('offline') || msg.includes('unavailable')) {
      return await getDocs(q);
    }
    throw err;
  }
}

function normalizeFieldKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function formatAnyValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate?: unknown }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    } catch {
      return '';
    }
  }
  return '';
}

function flattenEntries(
  data: Record<string, unknown>,
  prefix = ''
): Array<{ rawKey: string; normKey: string; value: unknown }> {
  const result: Array<{ rawKey: string; normKey: string; value: unknown }> = [];
  for (const [k, v] of Object.entries(data)) {
    const label = prefix ? `${prefix}.${k}` : k;
    if (
      v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      !('toDate' in v)
    ) {
      result.push(...flattenEntries(v as Record<string, unknown>, label));
    } else {
      result.push({
        rawKey: label,
        normKey: normalizeFieldKey(k),
        value: v,
      });
    }
  }
  return result;
}

function pickString(
  entries: Array<{ rawKey: string; normKey: string; value: unknown }>,
  candidates: string[],
  usedKeys: Set<string>
): string {
  for (const candidate of candidates) {
    const match = entries.find((e) => e.normKey === candidate);
    if (match) {
      const str = formatAnyValue(match.value);
      if (str) {
        usedKeys.add(match.rawKey);
        return str;
      }
    }
  }
  return '';
}

function pickNumber(
  entries: Array<{ rawKey: string; normKey: string; value: unknown }>,
  candidates: string[],
  usedKeys: Set<string>
): number {
  for (const candidate of candidates) {
    const match = entries.find((e) => e.normKey === candidate);
    if (match) {
      if (typeof match.value === 'number' && Number.isFinite(match.value)) {
        usedKeys.add(match.rawKey);
        return Math.max(0, Math.trunc(match.value));
      }
      if (typeof match.value === 'string' && match.value.trim() !== '') {
        const parsed = Number(match.value.trim().replace(',', '.'));
        if (Number.isFinite(parsed)) {
          usedKeys.add(match.rawKey);
          return Math.max(0, Math.trunc(parsed));
        }
      }
    }
  }
  return 0;
}

function pickStringBySubstring(
  entries: Array<{ rawKey: string; normKey: string; value: unknown }>,
  substrings: string[],
  excludedNormKeys: string[],
  usedKeys: Set<string>
): string {
  for (const sub of substrings) {
    const match = entries.find(
      (e) =>
        !usedKeys.has(e.rawKey) &&
        !excludedNormKeys.some((ex) => e.normKey.includes(ex)) &&
        e.normKey.includes(sub)
    );
    if (match) {
      const str = formatAnyValue(match.value);
      if (str) {
        usedKeys.add(match.rawKey);
        return str;
      }
    }
  }
  return '';
}

function pickNumberBySubstring(
  entries: Array<{ rawKey: string; normKey: string; value: unknown }>,
  substrings: string[],
  usedKeys: Set<string>
): number {
  for (const sub of substrings) {
    const match = entries.find((e) => !usedKeys.has(e.rawKey) && e.normKey.includes(sub));
    if (match) {
      if (typeof match.value === 'number' && Number.isFinite(match.value)) {
        usedKeys.add(match.rawKey);
        return Math.max(0, Math.trunc(match.value));
      }
      if (typeof match.value === 'string' && match.value.trim() !== '') {
        const parsed = Number(match.value.trim().replace(',', '.'));
        if (Number.isFinite(parsed)) {
          usedKeys.add(match.rawKey);
          return Math.max(0, Math.trunc(parsed));
        }
      }
    }
  }
  return 0;
}

function mapDocToCustomer(
  id: string,
  data: Record<string, unknown>,
  sourceCollection: string
): Customer {
  const entries = flattenEntries(data);
  const usedKeys = new Set<string>(['ownerId', 'createdAt', 'updatedAt']);

  const codigo =
    pickString(
      entries,
      [
        'codigo',
        'registrationnumber',
        'registration_number',
        'regnumber',
        'codigocadastro',
        'codigodecadastro',
        'codigocliente',
        'codigodocliente',
        'codigounico',
        'codigofidelidade',
        'codcadastro',
        'codcliente',
        'cod',
        'code',
        'customercode',
        'customernumber',
        'clientcode',
        'registrationcode',
        'registration',
        'loyaltycode',
        'cardcode',
        'membercode',
        'membernumber',
        'referralcode',
        'matricula',
        'numerocadastro',
        'numcadastro',
        'numerocliente',
        'numerodocliente',
        'numerocartao',
        'cartao',
        'idcadastro',
        'idcliente',
        'customerid',
        'clientid',
        'memberid',
        'fidelidadeid',
        'shortcode',
        'shortid',
        'pin',
        'chave',
        'tag',
        'identificador',
      ],
      usedKeys
    ) ||
    pickStringBySubstring(
      entries,
      ['cod', 'code', 'registration', 'matri', 'cartao', 'card', 'fidelidade', 'identific'],
      ['owner', 'salt', 'password', 'postal', 'cep', 'zip', 'created', 'updated'],
      usedKeys
    ) ||
    id;

  let nome = pickString(
    entries,
    [
      'nome',
      'nomecompleto',
      'nomecliente',
      'nomedocliente',
      'nomesocial',
      'nomefantasia',
      'fullname',
      'displayname',
      'name',
      'cliente',
      'customername',
      'clientname',
      'razaosocial',
      'titular',
      'responsavel',
      'apelido',
      'usuario',
      'username',
    ],
    usedKeys
  );

  if (!nome) {
    const first = pickString(entries, ['primeironome', 'firstname'], usedKeys);
    const last = pickString(entries, ['sobrenome', 'lastname'], usedKeys);
    nome = [first, last].filter(Boolean).join(' ').trim();
  }

  if (!nome) {
    nome = pickStringBySubstring(
      entries,
      ['nome', 'name', 'cliente', 'titular', 'apelido'],
      ['username', 'owner', 'file', 'store', 'loja'],
      usedKeys
    );
  }

  const pontuacao =
    pickNumber(
      entries,
      [
        'pontuacao',
        'happycoins',
        'coins',
        'moedas',
        'pontos',
        'points',
        'saldo',
        'saldopontos',
        'totalpontos',
        'totaldepontos',
        'pontuacaoatual',
        'qtdpontos',
        'score',
        'balance',
        'cashback',
        'credito',
        'creditos',
        'fidelidade',
      ],
      usedKeys
    ) || pickNumberBySubstring(entries, ['pont', 'point', 'coin', 'moeda', 'saldo', 'score'], usedKeys);

  const cpf = pickString(entries, ['cpf', 'cpfcnpj', 'documento', 'doc', 'cnpj', 'rg'], usedKeys);
  const telefone = pickString(
    entries,
    ['telefone', 'tel', 'celular', 'cel', 'whatsapp', 'fone', 'phone', 'phonenumber', 'contato'],
    usedKeys
  );
  const email = pickString(entries, ['email', 'mail', 'correioeletronico'], usedKeys);

  let endereco = pickString(
    entries,
    ['endereco', 'address', 'logradouro', 'residencia'],
    usedKeys
  );
  if (!endereco) {
    const rua = pickString(entries, ['rua', 'street', 'avenida'], usedKeys);
    const numero = pickString(entries, ['numero', 'num'], usedKeys);
    const bairro = pickString(entries, ['bairro'], usedKeys);
    const cidade = pickString(entries, ['cidade', 'city'], usedKeys);
    const uf = pickString(entries, ['estado', 'uf', 'state'], usedKeys);
    const cep = pickString(entries, ['cep', 'zipcode'], usedKeys);
    endereco = [rua, numero, bairro, cidade, uf, cep].filter(Boolean).join(', ');
  }

  const dataNascimento = pickString(
    entries,
    ['datanascimento', 'nascimento', 'dtnascimento', 'birthdate', 'dob', 'aniversario'],
    usedKeys
  );

  const observacoes = pickString(
    entries,
    ['observacoes', 'observacao', 'obs', 'notes', 'note', 'descricao', 'comentarios'],
    usedKeys
  );

  const extraFields: Array<{ key: string; value: string }> = [];
  for (const entry of entries) {
    if (usedKeys.has(entry.rawKey)) continue;
    if (entry.normKey === 'salt' || entry.normKey === 'passwordhash') continue;
    const formatted = Array.isArray(entry.value)
      ? entry.value.map((item) => formatAnyValue(item)).filter(Boolean).join(', ')
      : formatAnyValue(entry.value);
    if (formatted) {
      extraFields.push({ key: entry.rawKey, value: formatted });
    }
  }

  const rawCreatedAt =
    data.createdAt ?? data.created_at ?? data.dataCadastro ?? data.data_cadastro ?? data.timestamp ?? null;
  const rawUpdatedAt =
    data.updatedAt ?? data.updated_at ?? rawCreatedAt ?? null;

  return {
    id,
    codigo,
    nome: nome || 'Sem nome',
    pontuacao,
    cpf,
    telefone,
    email,
    endereco,
    dataNascimento,
    observacoes,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    createdAt: (rawCreatedAt as Customer['createdAt']) ?? null,
    updatedAt: (rawUpdatedAt as Customer['updatedAt']) ?? null,
    sourceCollection,
    extraFields,
  };
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts === 'object') {
    if ('toMillis' in ts && typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
      try {
        return (ts as { toMillis: () => number }).toMillis();
      } catch {
        return 0;
      }
    }
    if ('seconds' in ts && typeof (ts as { seconds?: unknown }).seconds === 'number') {
      return (ts as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function sortCustomersNewestFirst(items: Customer[]): Customer[] {
  return [...items].sort((a, b) => {
    const ta = Math.max(getTimestampMillis(a.updatedAt), getTimestampMillis(a.createdAt));
    const tb = Math.max(getTimestampMillis(b.updatedAt), getTimestampMillis(b.createdAt));
    if (tb !== ta) return tb - ta;
    return a.codigo.localeCompare(b.codigo);
  });
}

const LEGACY_ADMIN_COLLECTIONS = [
  'clientes',
  'cadastros',
  'clients',
  'fidelidade',
  'usuarios',
  'users',
  'profiles',
  'members',
  'membros',
  'participantes',
  'registrations',
  'loyaltyUsers',
  'loyalty_users',
  'accounts',
  'happy',
  'happyCoins',
  'happy_coins',
  'registros',
  'contas',
  'pessoas',
] as const;

async function findCustomerInCollection(
  collectionName: string,
  rawCode: string,
  normalizedCode: string,
  uid: string
): Promise<Customer | null> {
  const trimmed = rawCode.trim();
  const candidateIds = Array.from(
    new Set([normalizedCode, trimmed, trimmed.toLowerCase(), trimmed.toUpperCase()])
  ).filter(Boolean);

  for (const candidateId of candidateIds) {
    if (candidateId.includes('/')) continue;
    try {
      const ref = doc(db, collectionName, candidateId);
      let snap;
      try {
        snap = await getDocFromServer(ref);
      } catch {
        snap = await getDoc(ref);
      }
      if (snap.exists()) {
        return mapDocToCustomer(snap.id, snap.data() as Record<string, unknown>, collectionName);
      }
    } catch {
      // Ignore collection permission errors on optional legacy collections
    }
  }

  const colRef = collection(db, collectionName);
  const admin = isTokenAdminEmail();
  const codeFields = [
    'codigo',
    'registrationNumber',
    'registration_number',
    'code',
    'codigoCadastro',
    'codigo_cadastro',
    'codigoCliente',
    'cod',
  ];
  for (const fieldName of codeFields) {
    for (const candidateVal of candidateIds) {
      try {
        const q = admin
          ? query(colRef, where(fieldName, '==', candidateVal), limit(1))
          : query(colRef, where('ownerId', '==', uid), where(fieldName, '==', candidateVal), limit(1));
        const res = await fetchQueryFresh(q);
        if (!res.empty) {
          const d = res.docs[0];
          return mapDocToCustomer(d.id, d.data() as Record<string, unknown>, collectionName);
        }
      } catch {
        // Continue checking fallback scan
      }
    }
  }

  try {
    const fallbackQuery = admin
      ? query(colRef, limit(1000))
      : query(colRef, where('ownerId', '==', uid), limit(1000));
    const fallbackSnap = await fetchQueryFresh(fallbackQuery);
    const targetNorm = normalizeCustomerCode(rawCode);
    const targetLower = trimmed.toLowerCase();
    for (const d of fallbackSnap.docs) {
      const mapped = mapDocToCustomer(d.id, d.data() as Record<string, unknown>, collectionName);
      const matchesPrimary =
        normalizeCustomerCode(mapped.codigo) === targetNorm ||
        normalizeCustomerCode(mapped.id) === targetNorm ||
        (mapped.cpf.replace(/\D/g, '') === trimmed.replace(/\D/g, '') && trimmed.replace(/\D/g, '').length >= 6);
      const matchesExtra = mapped.extraFields?.some(
        (f) => f.value.trim().toLowerCase() === targetLower || normalizeCustomerCode(f.value) === targetNorm
      );
      if (matchesPrimary || matchesExtra) {
        return mapped;
      }
    }
  } catch {
    // Ignore optional collection scan errors
  }

  return null;
}

export async function getCustomerByCode(code: string): Promise<Customer | null> {
  const uid = requireUid();
  const normalizedCode = normalizeCustomerCode(code);
  if (!normalizedCode) return null;
  const path = `customers/${normalizedCode}`;
  try {
    const foundInCustomers = await findCustomerInCollection('customers', code, normalizedCode, uid);
    if (foundInCustomers) return foundInCustomers;

    const collectionsToCheck = isTokenAdminEmail()
      ? LEGACY_ADMIN_COLLECTIONS
      : (['clientes'] as const);
    for (const col of collectionsToCheck) {
      const found = await findCustomerInCollection(col, code, normalizedCode, uid);
      if (found) return found;
    }

    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToCustomers(
  onData: (items: Customer[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const uid = requireUid();
  const admin = isTokenAdminEmail();
  const collectionsToWatch: string[] = admin
    ? ['customers', ...LEGACY_ADMIN_COLLECTIONS]
    : ['customers', 'clientes'];

  const bucketByCollection = new Map<string, Customer[]>();
  const unsubscribes: Unsubscribe[] = [];

  const emitMerged = () => {
    const merged: Customer[] = [];
    for (const col of collectionsToWatch) {
      const colItems = bucketByCollection.get(col);
      if (colItems) {
        merged.push(...colItems);
      }
    }
    onData(sortCustomersNewestFirst(merged));
  };

  for (const colName of collectionsToWatch) {
    const ref = collection(db, colName);
    const q = admin ? query(ref, limit(1000)) : query(ref, where('ownerId', '==', uid), limit(1000));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        bucketByCollection.set(
          colName,
          snapshot.docs.map((d) => mapDocToCustomer(d.id, d.data() as Record<string, unknown>, colName))
        );
        emitMerged();
      },
      (err) => {
        if (colName === 'customers') {
          onError?.(err);
        } else {
          bucketByCollection.set(colName, []);
          emitMerged();
        }
      }
    );
    unsubscribes.push(unsub);
  }

  return () => {
    for (const unsub of unsubscribes) {
      unsub();
    }
  };
}

export async function listCustomers(): Promise<Customer[]> {
  const uid = requireUid();
  const path = 'customers';
  const admin = isTokenAdminEmail();
  try {
    const customersRef = collection(db, 'customers');
    const customersQuery = admin
      ? query(customersRef, limit(1000))
      : query(customersRef, where('ownerId', '==', uid), limit(1000));
    const customersSnap = await fetchQueryFresh(customersQuery);
    const items = customersSnap.docs.map((d) =>
      mapDocToCustomer(d.id, d.data() as Record<string, unknown>, 'customers')
    );

    const extraCollections = admin ? LEGACY_ADMIN_COLLECTIONS : (['clientes'] as const);
    for (const colName of extraCollections) {
      try {
        const ref = collection(db, colName);
        const q = admin ? query(ref, limit(1000)) : query(ref, where('ownerId', '==', uid), limit(1000));
        const snap = await fetchQueryFresh(q);
        for (const d of snap.docs) {
          if (!items.some((item) => item.id === d.id && item.sourceCollection === colName)) {
            items.push(mapDocToCustomer(d.id, d.data() as Record<string, unknown>, colName));
          }
        }
      } catch {
        // Ignore optional collection errors
      }
    }

    return sortCustomersNewestFirst(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCustomer(input: CustomerInput): Promise<Customer> {
  const uid = requireUid();
  const normalizedCode = normalizeCustomerCode(input.codigo);
  const path = `customers/${normalizedCode}`;

  try {
    const docRef = doc(db, 'customers', normalizedCode);
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      throw new Error(`Já existe um cliente cadastrado com o código ${normalizedCode}.`);
    }

    const safePoints = Math.max(
      SCHEMA_LIMITS.customer.pontuacaoMin,
      Math.min(SCHEMA_LIMITS.customer.pontuacaoMax, Math.trunc(input.pontuacao))
    );

    await setDoc(docRef, {
      codigo: normalizedCode,
      nome: sanitizeString(input.nome, SCHEMA_LIMITS.customer.nomeMax),
      pontuacao: safePoints,
      cpf: sanitizeString(input.cpf, SCHEMA_LIMITS.customer.cpfMax),
      telefone: sanitizeString(input.telefone, SCHEMA_LIMITS.customer.telefoneMax),
      email: sanitizeString(input.email, SCHEMA_LIMITS.customer.emailMax),
      endereco: sanitizeString(input.endereco, SCHEMA_LIMITS.customer.enderecoMax),
      dataNascimento: sanitizeString(
        input.dataNascimento,
        SCHEMA_LIMITS.customer.dataNascimentoMax
      ),
      observacoes: sanitizeString(input.observacoes, SCHEMA_LIMITS.customer.observacoesMax),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const created = await getDoc(docRef);
    return {
      id: created.id,
      ...(created.data() as Omit<Customer, 'id'>),
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Já existe um cliente')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomerDetails(
  codigoOrCustomer: string | Customer,
  updates: Omit<CustomerInput, 'codigo' | 'pontuacao'>
): Promise<Customer> {
  requireUid();
  const targetCollection =
    typeof codigoOrCustomer === 'string'
      ? 'customers'
      : codigoOrCustomer.sourceCollection || 'customers';
  const targetId =
    typeof codigoOrCustomer === 'string'
      ? normalizeCustomerCode(codigoOrCustomer)
      : codigoOrCustomer.id;
  const path = `${targetCollection}/${targetId}`;

  try {
    const docRef = doc(db, targetCollection, targetId);
    await updateDoc(docRef, {
      nome: sanitizeString(updates.nome, SCHEMA_LIMITS.customer.nomeMax),
      cpf: sanitizeString(updates.cpf, SCHEMA_LIMITS.customer.cpfMax),
      telefone: sanitizeString(updates.telefone, SCHEMA_LIMITS.customer.telefoneMax),
      email: sanitizeString(updates.email, SCHEMA_LIMITS.customer.emailMax),
      endereco: sanitizeString(updates.endereco, SCHEMA_LIMITS.customer.enderecoMax),
      dataNascimento: sanitizeString(
        updates.dataNascimento,
        SCHEMA_LIMITS.customer.dataNascimentoMax
      ),
      observacoes: sanitizeString(updates.observacoes, SCHEMA_LIMITS.customer.observacoesMax),
      updatedAt: serverTimestamp(),
    });
    const updated = await getDoc(docRef);
    return mapDocToCustomer(
      updated.id,
      (updated.data() as Record<string, unknown>) ?? {},
      targetCollection
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustCustomerPoints(params: {
  customer: Customer;
  delta: number;
  reason: string;
  operator: OperatorSession;
}): Promise<Customer> {
  const uid = requireUid();
  const normalizedCode = normalizeCustomerCode(params.customer.codigo);
  const safeDelta = Math.trunc(params.delta);
  const newBalance = params.customer.pontuacao + safeDelta;

  if (newBalance < SCHEMA_LIMITS.customer.pontuacaoMin) {
    throw new Error('A pontuação não pode ficar negativa.');
  }
  if (newBalance > SCHEMA_LIMITS.customer.pontuacaoMax) {
    throw new Error('Limite máximo de pontuação atingido.');
  }
  if (safeDelta === 0) {
    throw new Error('Informe uma quantidade de pontos diferente de zero.');
  }

  const targetCollection = params.customer.sourceCollection || 'customers';
  const targetId = params.customer.id || normalizedCode;
  const isStrictPortalDoc = targetCollection === 'customers' && targetId === normalizedCode;

  if (!isStrictPortalDoc) {
    const path = `${targetCollection}/${targetId}`;
    try {
      const targetRef = doc(db, targetCollection, targetId);
      const snap = await getDoc(targetRef);
      const rawData = (snap.data() as Record<string, unknown> | undefined) ?? {};
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if ('happyCoins' in rawData) {
        payload.happyCoins = newBalance;
      } else if ('pontuacao' in rawData) {
        payload.pontuacao = newBalance;
      } else if ('pontos' in rawData) {
        payload.pontos = newBalance;
      } else if ('points' in rawData) {
        payload.points = newBalance;
      } else {
        payload.happyCoins = newBalance;
      }
      await updateDoc(targetRef, payload);
      const updated = await getDoc(targetRef);
      return mapDocToCustomer(
        updated.id,
        (updated.data() as Record<string, unknown>) ?? {},
        targetCollection
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const path = `customers/${normalizedCode}/pointsHistory`;
  try {
    const batch = writeBatch(db);
    const customerRef = doc(db, 'customers', normalizedCode);
    const historyRef = doc(collection(db, 'customers', normalizedCode, 'pointsHistory'));

    batch.update(customerRef, {
      pontuacao: newBalance,
      updatedAt: serverTimestamp(),
    });

    batch.set(historyRef, {
      customerId: normalizedCode,
      delta: safeDelta,
      newBalance,
      reason: sanitizeString(params.reason, SCHEMA_LIMITS.pointsEntry.reasonMax) || 'Ajuste de pontuação',
      operatorUsername: sanitizeString(
        params.operator.username,
        SCHEMA_LIMITS.accessAccount.usernameMax
      ),
      operatorRole: params.operator.role,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    const updated = await getDoc(customerRef);
    return {
      id: updated.id,
      ...(updated.data() as Omit<Customer, 'id'>),
      sourceCollection: 'customers',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listPointsHistory(
  customerIdOrCode: string,
  sourceCollection?: string
): Promise<PointsEntry[]> {
  requireUid();
  if (sourceCollection && sourceCollection !== 'customers') {
    return [];
  }
  const cleanId = customerIdOrCode.trim();
  if (!cleanId || cleanId.includes('/')) {
    return [];
  }
  const path = `customers/${cleanId}/pointsHistory`;
  try {
    const q = query(
      collection(db, 'customers', cleanId, 'pointsHistory'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PointsEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCustomer(customerCode: string): Promise<void> {
  requireUid();
  const normalizedCode = normalizeCustomerCode(customerCode);
  const path = `customers/${normalizedCode}`;
  try {
    await deleteDoc(doc(db, 'customers', normalizedCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
