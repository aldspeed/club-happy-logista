import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { LogOut, Maximize2, Minimize2 } from 'lucide-react';
import { auth } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InitialAccessTab } from './components/InitialAccessTab';
import { CustomerLookupTab } from './components/CustomerLookupTab';
import { HappyCoinsTab } from './components/HappyCoinsTab';
import { CustomersDirectoryTab } from './components/CustomersDirectoryTab';
import { AccessAccountsTab } from './components/AccessAccountsTab';
import type { OperatorSession } from './types';

type WorkspaceTab = 'consulta' | 'moedas' | 'clientes' | 'acessos';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('consulta');
  const [preselectedCode, setPreselectedCode] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const manualExitRef = useRef(false);

  async function tryEnterFullscreen() {
    if (manualExitRef.current || document.fullscreenElement) return;
    const el = document.documentElement;
    if (!el?.requestFullscreen) return;
    try {
      await el.requestFullscreen();
    } catch {
      // Browser security requires a user gesture before entering fullscreen
    }
  }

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

  useEffect(() => {
    let wasFullscreen = Boolean(document.fullscreenElement);

    function handleFullscreenChange() {
      const active = Boolean(document.fullscreenElement);
      if (wasFullscreen && !active) {
        manualExitRef.current = true;
      }
      wasFullscreen = active;
      setIsFullscreen(active);
    }

    function handleFirstInteraction() {
      if (!manualExitRef.current && !document.fullscreenElement) {
        void tryEnterFullscreen();
      }
    }

    void tryEnterFullscreen();
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, []);

  async function handleToggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        manualExitRef.current = false;
        await document.documentElement.requestFullscreen();
      } else {
        manualExitRef.current = true;
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if host iframe blocks browser fullscreen API
    }
  }

  function handleLoginSuccess(nextSession: OperatorSession) {
    setSession(nextSession);
    setActiveTab('consulta');
    void tryEnterFullscreen();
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
        <div className="min-h-screen w-full bg-logo-canvas flex flex-col">
          <header className="bg-[#041D56]/90 backdrop-blur-md border-b border-white/15">
            <div className="w-full px-4 sm:px-8 lg:px-10 h-16 flex items-center justify-between gap-8">
              <a
                href="#consulta"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab('consulta');
                }}
                className="inline-flex items-center gap-3 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
              >
                <img
                  src="/assets/aistudio/Happy_shop_db9d0c11.jpg"
                  alt="Logo Happy Shop"
                  className="w-9 h-9 rounded-full object-cover ring-2 ring-amber-400 shadow-sm shrink-0"
                />
                <span>Happy Shop</span>
              </a>

              <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab('consulta')}
                  className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'consulta'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Consulta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('moedas')}
                  className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'moedas'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Moedas Happy
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('clientes')}
                  className={`py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'clientes'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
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
                        ? 'border-amber-400 text-white'
                        : 'border-transparent text-slate-300 hover:text-white'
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
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#041D56] bg-amber-400 rounded-md hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full px-4 sm:px-8 lg:px-10 py-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Operador: <strong className="font-semibold text-white">{session.displayName}</strong>{' '}
                  · {session.role === 'master' ? 'Master' : 'Loja'}
                </span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-amber-300">{session.username}</span>
              </div>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Sair da tela cheia</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Tela cheia</span>
                  </>
                )}
              </button>
            </div>

            {activeTab === 'consulta' && (
              <CustomerLookupTab
                session={session}
                preselectedCode={preselectedCode}
                onClearPreselectedCode={() => setPreselectedCode(null)}
              />
            )}

            {activeTab === 'moedas' && <HappyCoinsTab session={session} />}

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
