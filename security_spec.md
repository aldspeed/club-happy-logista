# Especificação de Segurança Firestore (Phase 0 TDD)

## 1. Data Invariants
1. **Autenticação Verificada**: Nenhuma leitura ou escrita é permitida sem `request.auth != null && request.auth.token.email_verified == true`.
2. **Isolamento de PII**: Documentos de `/customers/{customerId}` contêm dados pessoais (`nome`, `cpf`, `telefone`, `email`, `endereco`). Somente o proprietário autenticado (`resource.data.ownerId == request.auth.uid`) ou um administrador verificado (`isAdmin()`) pode ler, listar ou gravar.
3. **Integridade Referencial e Master Gate**: Registros de `/customers/{customerId}/pointsHistory/{entryId}` não podem existir sem que o documento pai `/customers/{customerId}` exista e pertença ao usuário autorizado.
4. **Atomicidade de Pontuação**: Toda criação em `pointsHistory` deve ocorrer atomicamente no mesmo `writeBatch` que atualiza `pontuacao` e `updatedAt` do documento pai `/customers/{customerId}`, validado via `getAfter(...)`.
5. **Imutabilidade Temporal e de Autoria**: `ownerId` e `createdAt` são imutáveis após a criação; `createdAt` e `updatedAt` devem corresponder estritamente a `request.time`.
6. **Prevenção de Shadow Fields & ID Poisoning**: Todos os IDs de caminho usam `isValidId()`, e todas as criações exigem `keys().hasAll(...) && keys().hasOnly(...)`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Customer Read**: `get(/customers/CLI-001)` com `auth == null` -> DENIED.
2. **Unverified Email Write**: `set(/customers/CLI-001, validPayload)` com `email_verified: false` -> DENIED.
3. **Spoofed OwnerId on Create**: `set(/customers/CLI-001, { ...validPayload, ownerId: 'other-uid' })` -> DENIED.
4. **Ghost / Shadow Field Injection**: `set(/customers/CLI-001, { ...validPayload, isVip: true })` -> DENIED.
5. **Oversized ID Poisoning**: `set(/customers/${'A'.repeat(200)}, validPayload)` -> DENIED.
6. **Negative Points Poisoning**: `set(/customers/CLI-001, { ...validPayload, pontuacao: -50 })` -> DENIED.
7. **Type Confusion on Points**: `update(/customers/CLI-001, { pontuacao: "1000", updatedAt: serverTimestamp() })` -> DENIED.
8. **Client-Forged Timestamp**: `set(/customers/CLI-001, { ...validPayload, createdAt: Timestamp.fromDate(new Date('2020-01-01')) })` -> DENIED.
9. **Immutable OwnerId Mutation**: `update(/customers/CLI-001, { ownerId: 'attacker', updatedAt: serverTimestamp() })` -> DENIED.
10. **PII Cross-Tenant Read**: Usuário B autenticado tentando `get(/customers/CLI-001)` pertencente ao Usuário A -> DENIED.
11. **Orphaned Points History Entry**: `set(/customers/NONEXISTENT/pointsHistory/p1, validEntry)` -> DENIED.
12. **Non-Atomic Points History Desync**: `set(/customers/CLI-001/pointsHistory/p1, { ...validEntry, newBalance: 9999 })` sem atualizar `customers/CLI-001.pontuacao` para `9999` no mesmo batch -> DENIED.

## 3. Test Runner Reference (`firestore.rules.test.ts`)
```ts
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import fs from 'node:fs';

async function runDirtyDozen() {
  const env = await initializeTestEnvironment({
    projectId: 'gen-lang-client-0282499255',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
  });

  const unauth = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(unauth, 'customers', 'CLI-001')));

  const unverified = env.authenticatedContext('u1', { email: 'u1@test.com', email_verified: false }).firestore();
  await assertFails(setDoc(doc(unverified, 'customers', 'CLI-001'), { codigo: 'CLI-001', nome: 'Teste', pontuacao: 10, cpf: '', telefone: '', email: '', endereco: '', dataNascimento: '', observacoes: '', ownerId: 'u1', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));

  const userA = env.authenticatedContext('userA', { email: 'a@test.com', email_verified: true }).firestore();
  const userB = env.authenticatedContext('userB', { email: 'b@test.com', email_verified: true }).firestore();

  await assertFails(setDoc(doc(userA, 'customers', 'CLI-001'), { codigo: 'CLI-001', nome: 'Teste', pontuacao: 10, cpf: '', telefone: '', email: '', endereco: '', dataNascimento: '', observacoes: '', ownerId: 'userB', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(userA, 'customers', 'CLI-001'), { codigo: 'CLI-001', nome: 'Teste', pontuacao: 10, cpf: '', telefone: '', email: '', endereco: '', dataNascimento: '', observacoes: '', isVip: true, ownerId: 'userA', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(userA, 'customers', 'A'.repeat(200)), { codigo: 'CLI-001', nome: 'Teste', pontuacao: 10, cpf: '', telefone: '', email: '', endereco: '', dataNascimento: '', observacoes: '', ownerId: 'userA', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(userA, 'customers', 'CLI-001'), { codigo: 'CLI-001', nome: 'Teste', pontuacao: -1, cpf: '', telefone: '', email: '', endereco: '', dataNascimento: '', observacoes: '', ownerId: 'userA', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(userA, 'customers', 'CLI-001'), { pontuacao: '100', updatedAt: serverTimestamp() }));
  await assertFails(getDoc(doc(userB, 'customers', 'CLI-001')));
  await env.cleanup();
}
```
