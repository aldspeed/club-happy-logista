import { useEffect, useRef, useState, type TouchEvent } from 'react';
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
  const swipeStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);
  const tabRefs = useRef<Partial<Record<WorkspaceTab, HTMLButtonElement | null>>>({});

  async function tryEnterFullscreen() {
    if (manualExitRef.current || document.fullscreenElement) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!el) return;
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
      }
    } catch {
      // Ignore browser gesture/iframe restriction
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

    function handleUserActivation() {
      if (!manualExitRef.current && !document.fullscreenElement) {
        void tryEnterFullscreen();
      }
    }

    void tryEnterFullscreen();
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('click', handleUserActivation, { capture: true, passive: true });
    window.addEventListener('touchend', handleUserActivation, { capture: true, passive: true });
    window.addEventListener('keydown', handleUserActivation, { capture: true, passive: true });

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('click', handleUserActivation, { capture: true });
      window.removeEventListener('touchend', handleUserActivation, { capture: true });
      window.removeEventListener('keydown', handleUserActivation, { capture: true });
    };
  }, []);

  async function handleToggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        manualExitRef.current = false;
        await tryEnterFullscreen();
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

  useEffect(() => {
    const activeBtn = tabRefs.current[activeTab];
    activeBtn?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [activeTab]);

  function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    let current: HTMLElement | null = target;
    while (current && current !== document.body) {
      const style = window.getComputedStyle(current);
      if (
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        current.scrollWidth > current.clientWidth + 4
      ) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }

  function handleTouchStart(e: TouchEvent<HTMLElement>) {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      ignored: shouldIgnoreSwipeTarget(e.target),
    };
  }

  function handleTouchEnd(e: TouchEvent<HTMLElement>) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignored || e.changedTouches.length !== 1 || !session) return;

    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) < Math.abs(deltaY) * 1.4) {
      return;
    }

    const tabs: WorkspaceTab[] =
      session.role === 'master'
        ? ['consulta', 'moedas', 'clientes', 'acessos']
        : ['consulta', 'moedas', 'clientes'];
    const currentIndex = tabs.indexOf(activeTab);
    if (currentIndex === -1) return;

    if (deltaX < 0 && currentIndex < tabs.length - 1) {
      setActiveTab(tabs[currentIndex + 1]);
    } else if (deltaX > 0 && currentIndex > 0) {
      setActiveTab(tabs[currentIndex - 1]);
    }
  }

  return (
    <ErrorBoundary>
      {!session || !firebaseUser ? (
        <InitialAccessTab
          authReady={authReady}
          firebaseUser={firebaseUser}
          onLoginSuccess={handleLoginSuccess}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
        />
      ) : (
        <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-logo-canvas flex flex-col">
          <header className="w-full bg-[#041D56]/90 backdrop-blur-md border-b border-white/15">
            <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
              <a
                href="#consulta"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab('consulta');
                }}
                className="inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
              >
                <img
                  src="/assets/aistudio/Happy_shop_db9d0c11.jpg"
                  alt="Logo Happy Shop"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-2 ring-amber-400 shadow-sm shrink-0"
                />
                <span>Happy Shop</span>
              </a>

              <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto min-w-0">
                <button
                  ref={(el) => {
                    tabRefs.current.consulta = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab('consulta')}
                  className={`py-4 sm:py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'consulta'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Consulta
                </button>
                <button
                  ref={(el) => {
                    tabRefs.current.moedas = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab('moedas')}
                  className={`py-4 sm:py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'moedas'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Moedas Happy
                </button>
                <button
                  ref={(el) => {
                    tabRefs.current.clientes = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab('clientes')}
                  className={`py-4 sm:py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'clientes'
                      ? 'border-amber-400 text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Clientes
                </button>
                {session.role === 'master' && (
                  <button
                    ref={(el) => {
                      tabRefs.current.acessos = el;
                    }}
                    type="button"
                    onClick={() => setActiveTab('acessos')}
                    className={`py-4 sm:py-5 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs font-semibold text-[#041D56] bg-amber-400 rounded-md hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          <main
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={() => {
              swipeStartRef.current = null;
            }}
            className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-4 min-w-0 touch-pan-y"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="truncate">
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
                className="min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
