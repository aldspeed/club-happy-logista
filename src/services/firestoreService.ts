import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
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

export async function getCustomerByCode(code: string): Promise<Customer | null> {
  requireUid();
  const normalizedCode = normalizeCustomerCode(code);
  if (!normalizedCode) return null;
  const path = `customers/${normalizedCode}`;
  try {
    const snap = await getDoc(doc(db, 'customers', normalizedCode));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<Customer, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listCustomers(): Promise<Customer[]> {
  const uid = requireUid();
  const path = 'customers';
  try {
    const colRef = collection(db, path);
    const q = query(colRef, where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Customer, 'id'>),
      }))
      .sort((a, b) => {
        const ta = a.updatedAt?.toMillis() ?? 0;
        const tb = b.updatedAt?.toMillis() ?? 0;
        return tb - ta;
      });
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
  codigo: string,
  updates: Omit<CustomerInput, 'codigo' | 'pontuacao'>
): Promise<Customer> {
  requireUid();
  const normalizedCode = normalizeCustomerCode(codigo);
  const path = `customers/${normalizedCode}`;

  try {
    const docRef = doc(db, 'customers', normalizedCode);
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
    return {
      id: updated.id,
      ...(updated.data() as Omit<Customer, 'id'>),
    };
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
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listPointsHistory(customerCode: string): Promise<PointsEntry[]> {
  requireUid();
  const normalizedCode = normalizeCustomerCode(customerCode);
  const path = `customers/${normalizedCode}/pointsHistory`;
  try {
    const q = query(
      collection(db, 'customers', normalizedCode, 'pointsHistory'),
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
