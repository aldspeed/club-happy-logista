import type { Timestamp } from 'firebase/firestore';

export type AccessRole = 'loja' | 'master';

export interface AccessAccount {
  id: string;
  username: string;
  displayName: string;
  role: AccessRole;
  salt: string;
  passwordHash: string;
  active: boolean;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OperatorSession {
  username: string;
  displayName: string;
  role: AccessRole;
}

export interface Customer {
  id: string;
  codigo: string;
  nome: string;
  pontuacao: number;
  cpf: string;
  telefone: string;
  email: string;
  endereco: string;
  dataNascimento: string;
  observacoes: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  sourceCollection?: string;
  extraFields?: Array<{ key: string; value: string }>;
}

export interface CustomerInput {
  codigo: string;
  nome: string;
  pontuacao: number;
  cpf: string;
  telefone: string;
  email: string;
  endereco: string;
  dataNascimento: string;
  observacoes: string;
}

export interface PointsEntry {
  id: string;
  customerId: string;
  delta: number;
  newBalance: number;
  reason: string;
  operatorUsername: string;
  operatorRole: AccessRole;
  ownerId: string;
  createdAt?: Timestamp | null;
}
