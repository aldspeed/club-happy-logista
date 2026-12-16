import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { auth } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InitialAccessTab } from './components/InitialAccessTab';
import { CustomerLookupTab } from './components/CustomerLookupTab';
import { CustomersDirectoryTab } from './components/CustomersDirectoryTab';
import { AccessAccountsTab } from './components/AccessAccountsTab';
import type { OperatorSession } from './types';

type WorkspaceTab = 'consulta' | 'clientes' | 'acessos';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('consulta');
  const [preselectedCode, setPreselectedCode] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setSession(null);
      }
    });
    return unsubscribe;
  }, []);

  function handleLoginSuccess(nextSession: OperatorSession) {
    setSession(nextSession);
    setActiveTab('consulta');
  }

  function handleLogoutOperator() {
    setSession(null);
    setActiveTab('consulta');
    setPreselectedCode(null);
  }

  function handleSelectCustomerFromDirectory(code: string) {
    setPreselectedCode(code);
    setActiveTab('consulta');
  }

  return (
    <ErrorBoundary>
      {!session || !firebaseUser ? (
        <InitialAccessTab
          authReady={authReady}
          firebaseUser={firebaseUser}
          onLoginSuccess={handleLoginSuccess}
        />
      ) : (
        <div className="min-h-screen bg-slate-50 flex flex-col">
          <header className="bg-white border-b border-slate-200">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
              <a
                href="#consulta"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab('consulta');
                }}
                className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
              >
                Portal de Fidelidade
              </a>

              <nav className="flex items-center gap-6 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => setActiveTab('consulta')}
                  className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'consulta'
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Consulta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('clientes')}
                  className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'clientes'
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Clientes
                </button>
                {session.role === 'master' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('acessos')}
                    className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === 'acessos'
                        ? 'border-blue-700 text-slate-900'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Acessos
                  </button>
                )}
              </nav>

              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={handleLogoutOperator}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Operador: <strong className="font-medium text-slate-800">{session.displayName}</strong>{' '}
                · {session.role === 'master' ? 'Master' : 'Loja'}
              </span>
              <span className="font-mono">{session.username}</span>
            </div>

            {activeTab === 'consulta' && (
              <CustomerLookupTab
                session={session}
                preselectedCode={preselectedCode}
                onClearPreselectedCode={() => setPreselectedCode(null)}
              />
            )}

            {activeTab === 'clientes' && (
              <CustomersDirectoryTab onSelectCustomerCode={handleSelectCustomerFromDirectory} />
            )}

            {activeTab === 'acessos' && session.role === 'master' && (
              <AccessAccountsTab session={session} />
            )}
          </main>
        </div>
      )}
    </ErrorBoundary>
  );
}
