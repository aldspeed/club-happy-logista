import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Maximize2, Minimize2, ShieldCheck, Store, User, UserPlus } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { verifyPassword } from '../crypto';
import {
  createAccessAccount,
  getAccessAccountByUsername,
} from '../services/firestoreService';
import type { AccessAccount, AccessRole, OperatorSession } from '../types';
import { normalizeUsername, SCHEMA_LIMITS, validateUsername } from '../validation';

interface InitialAccessTabProps {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  onLoginSuccess: (session: OperatorSession) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed.error?.includes('Missing or insufficient permissions')) {
      return 'Permissão insuficiente no banco de dados. Verifique a conta Google conectada.';
    }
    return parsed.error || fallback;
  } catch {
    return err.message || fallback;
  }
}

export function InitialAccessTab({
  authReady,
  firebaseUser,
  onLoginSuccess,
  isFullscreen = false,
  onToggleFullscreen,
}: InitialAccessTabProps) {
  const [selectedRole, setSelectedRole] = useState<AccessRole>('loja');
  const [masterAction, setMasterAction] = useState<'acessar' | 'cadastrar'>('acessar');
  const [registerTargetRole, setRegisterTargetRole] = useState<AccessRole>('master');

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isRegisterView = selectedRole === 'master' && masterAction === 'cadastrar';

  async function handleGoogleSignIn() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao conectar conta Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg('Não foi possível autorizar a sessão Google. Tente novamente.');
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGoogleSignOut() {
    setErrorMsg(null);
    setSuccessMsg(null);
    await signOut(auth);
  }

  function handleSelectRole(role: AccessRole) {
    setSelectedRole(role);
    setErrorMsg(null);
    setSuccessMsg(null);
    if (role === 'loja') {
      setMasterAction('acessar');
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const userError = validateUsername(username);
    if (userError) {
      setErrorMsg(userError);
      return;
    }
    if (!password) {
      setErrorMsg('Informe a senha de acesso.');
      return;
    }

    setLoading(true);
    try {
      const account: AccessAccount | null = await getAccessAccountByUsername(username);
      if (!account) {
        setErrorMsg('Usuário não encontrado. Se for o primeiro acesso, cadastre um usuário em Master > Cadastrar.');
        return;
      }
      if (!account.active) {
        setErrorMsg('Este acesso está desativado. Contate o usuário Master.');
        return;
      }

      const valid = await verifyPassword(account.salt, password, account.passwordHash);
      if (!valid) {
        setErrorMsg('Usuário ou senha inválidos.');
        return;
      }

      if (selectedRole === 'master' && account.role !== 'master') {
        setErrorMsg('Este usuário pertence ao perfil Loja e não possui permissão Master.');
        return;
      }

      onLoginSuccess({
        username: account.username,
        displayName: account.displayName,
        role: account.role,
      });
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Erro ao validar acesso.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const userError = validateUsername(username);
    if (userError) {
      setErrorMsg(userError);
      return;
    }

    const normalized = normalizeUsername(username);
    const cleanName =
      displayName.trim() ||
      (registerTargetRole === 'master' ? `Master (${normalized})` : `Loja (${normalized})`);

    if (
      cleanName.length < SCHEMA_LIMITS.accessAccount.displayNameMin ||
      cleanName.length > SCHEMA_LIMITS.accessAccount.displayNameMax
    ) {
      setErrorMsg(
        `O nome de identificação deve ter entre ${SCHEMA_LIMITS.accessAccount.displayNameMin} e ${SCHEMA_LIMITS.accessAccount.displayNameMax} caracteres.`
      );
      return;
    }

    if (
      password.length < SCHEMA_LIMITS.accessAccount.passwordMin ||
      password.length > SCHEMA_LIMITS.accessAccount.passwordMax
    ) {
      setErrorMsg(
        `A senha deve ter entre ${SCHEMA_LIMITS.accessAccount.passwordMin} e ${SCHEMA_LIMITS.accessAccount.passwordMax} caracteres.`
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não conferem.');
      return;
    }

    setLoading(true);
    try {
      const created = await createAccessAccount({
        username: normalized,
        displayName: cleanName,
        role: registerTargetRole,
        password,
      });

      const roleLabel = created.role === 'master' ? 'Master' : 'Loja';
      setSuccessMsg(
        `Usuário ${roleLabel} "${created.username}" cadastrado com sucesso. Agora você já pode acessar.`
      );
      setPassword('');
      setConfirmPassword('');
      setDisplayName('');
      setMasterAction('acessar');
      setSelectedRole(created.role);
      setUsername(created.username);
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Não foi possível efetuar o cadastro do usuário.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-logo-canvas flex flex-col justify-between">
      <header className="w-full bg-[#041D56]/85 backdrop-blur-md border-b border-white/15">
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 shrink-0">
            <img
              src="/assets/aistudio/Happy_shop_db9d0c11.jpg"
              alt="Logo Happy Shop"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-2 ring-amber-400 shadow-sm shrink-0"
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              Happy Shop
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {firebaseUser && (
              <div className="flex items-center gap-2 text-xs text-slate-200 min-w-0">
                <span className="hidden sm:inline truncate max-w-[180px] md:max-w-[240px]">
                  {firebaseUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="text-amber-300 font-semibold hover:text-amber-200 underline-offset-4 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Trocar conta Google
                </button>
              </div>
            )}

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Sair da tela cheia</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Tela cheia</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex items-center min-w-0">
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-4 sm:space-y-5 text-white min-w-0">
            <div className="flex items-center gap-4">
              <img
                src="/assets/aistudio/Happy_shop_db9d0c11.jpg"
                alt="Happy Shop"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-4 ring-amber-400 shadow-xl shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-amber-300">
                  Gestão de Clientes e Pontos
                </p>
                <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white">
                  Happy Shop Fidelidade
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
              Consulte clientes pelo código de cadastro, acompanhe dados completos e faça a inclusão ou remoção de moedas Happy em tempo real.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-2 border-t border-white/15 text-sm">
              <div>
                <div className="font-semibold text-amber-300">Consulta rápida</div>
                <p className="text-xs text-slate-300 mt-0.5">Busca direta por código do cliente</p>
              </div>
              <div>
                <div className="font-semibold text-amber-300">Moedas Happy</div>
                <p className="text-xs text-slate-300 mt-0.5">Inclusão e remoção com histórico</p>
              </div>
              <div>
                <div className="font-semibold text-amber-300">Perfis Loja e Master</div>
                <p className="text-xs text-slate-300 mt-0.5">Controle de operadores e cadastros</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 w-full max-w-lg mx-auto lg:ml-auto min-w-0">
            <div className="bg-white border border-white/20 rounded-lg p-5 sm:p-6 space-y-4 shadow-xl">
              {!authReady ? (
                <div className="space-y-4 animate-pulse">
                  <div className="h-6 w-48 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-100 rounded" />
                  <div className="h-10 w-full bg-slate-200 rounded" />
                  <div className="h-10 w-full bg-slate-200 rounded" />
                </div>
              ) : !firebaseUser ? (
            <div className="space-y-5">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Acesso aos Cadastros
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Conecte sua conta Google autorizada para habilitar o acesso de{' '}
                  <strong className="font-semibold text-slate-900">Loja</strong> ou{' '}
                  <strong className="font-semibold text-slate-900">Master</strong> ao banco de clientes.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{authLoading ? 'Conectando...' : 'Conectar com Google'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  {isRegisterView ? 'Cadastrar Usuário' : 'Acesso ao Sistema'}
                </h1>
                <p className="text-sm text-slate-600">
                  {selectedRole === 'loja'
                    ? 'Entre com seu usuário e senha de Loja para consultar os cadastros.'
                    : isRegisterView
                      ? 'Escolha o perfil do novo usuário e defina usuário e senha.'
                      : 'Entre com usuário e senha Master ou cadastre um novo acesso.'}
                </p>
              </div>

              <div
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md"
                role="group"
                aria-label="Perfil de acesso"
              >
                <button
                  type="button"
                  onClick={() => handleSelectRole('loja')}
                  className={`min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    selectedRole === 'loja'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Loja</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectRole('master')}
                  className={`min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    selectedRole === 'master'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Master</span>
                </button>
              </div>

              {selectedRole === 'master' && (
                <div className="grid grid-cols-2 gap-3" role="group" aria-label="Ação Master">
                  <button
                    type="button"
                    onClick={() => {
                      setMasterAction('acessar');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      masterAction === 'acessar'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Acessar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMasterAction('cadastrar');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      masterAction === 'cadastrar'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Cadastrar</span>
                  </button>
                </div>
              )}

              {isRegisterView ? (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="register-target-role"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Tipo de novo usuário
                    </label>
                    <select
                      id="register-target-role"
                      value={registerTargetRole}
                      onChange={(e) => setRegisterTargetRole(e.target.value as AccessRole)}
                      className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                    >
                      <option value="master">Novo usuário Master</option>
                      <option value="loja">Novo usuário Loja</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="register-username"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Usuário
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-username"
                        type="text"
                        required
                        autoComplete="username"
                        maxLength={SCHEMA_LIMITS.accessAccount.usernameMax}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={registerTargetRole === 'master' ? 'ex: master' : 'ex: loja01'}
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-display-name"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Nome ou Loja <span className="text-slate-400 font-normal">(opcional)</span>
                    </label>
                    <input
                      id="register-display-name"
                      type="text"
                      maxLength={SCHEMA_LIMITS.accessAccount.displayNameMax}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={
                        registerTargetRole === 'master' ? 'Administração Geral' : 'Loja Centro'
                      }
                      className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="register-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Senha
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        maxLength={SCHEMA_LIMITS.accessAccount.passwordMax}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 4 caracteres"
                        className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-confirm-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirmar Senha
                    </label>
                    <input
                      id="register-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      maxLength={SCHEMA_LIMITS.accessAccount.passwordMax}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita a senha"
                      className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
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

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loading ? 'Cadastrando...' : 'Cadastrar'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-username"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Usuário
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-username"
                        type="text"
                        required
                        autoFocus
                        autoComplete="username"
                        maxLength={SCHEMA_LIMITS.accessAccount.usernameMax}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={selectedRole === 'master' ? 'Usuário Master' : 'Usuário da Loja'}
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Senha
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        maxLength={SCHEMA_LIMITS.accessAccount.passwordMax}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Digite sua senha"
                        className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
                    >
                      {errorMsg}
                    </div>
                  )}

                  {successMsg && (
                    <div
                      role="status"
                      className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5"
                    >
                      {successMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loading ? 'Verificando...' : 'Acessar'}
                  </button>
                </form>
              )}
            </div>
          )}
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full px-4 sm:px-8 lg:px-10 py-4 border-t border-white/10 text-center text-xs text-slate-300/80">
        Acesso restrito a operadores autorizados
      </footer>
    </div>
  );
}
