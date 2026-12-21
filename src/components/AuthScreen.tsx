import React, { useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  ConfirmationResult,
  EmailAuthProvider,
  getRedirectResult,
  linkWithCredential,
  RecaptchaVerifier,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff, Lock, Phone, ShieldCheck, User as UserIcon } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { useScript } from '../i18n/scriptContext';

const USERNAME_DOMAIN = 'bito.app';

export function normalizeLoginToEmail(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  const safe = clean.replace(/[^a-z0-9._-]/g, '');
  return safe ? `${safe}@${USERNAME_DOMAIN}` : '';
}

export function formatLoginForDisplay(email?: string | null): string {
  if (!email) return '';
  if (email.toLowerCase().endsWith(`@${USERNAME_DOMAIN}`)) {
    return email.slice(0, -(USERNAME_DOMAIN.length + 1));
  }
  return email;
}

function formatUzPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 9);
  const p1 = digits.slice(0, 2);
  const p2 = digits.slice(2, 5);
  const p3 = digits.slice(5, 7);
  const p4 = digits.slice(7, 9);
  return [p1, p2, p3, p4].filter(Boolean).join(' ');
}

interface AuthScreenProps {
  /** When set, user already verified phone SMS and must now set Name + Login + Password. */
  setupUser?: User | null;
  onCredentialsCompleted?: (displayName: string) => void;
}

type RegStep = 'phone' | 'otp' | 'profile';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  setupUser = null,
  onCredentialsCompleted,
}) => {
  const { script, setScript } = useScript();
  const [mode, setMode] = useState<'login' | 'register'>(setupUser ? 'register' : 'login');
  const [regStep, setRegStep] = useState<RegStep>(setupUser ? 'profile' : 'phone');

  // Phone + SMS state
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Login / Profile credentials state
  const [fullName, setFullName] = useState('');
  const [loginInput, setLoginInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (setupUser) {
      setMode('register');
      setRegStep('profile');
      setErrorMsg(null);
    }
  }, [setupUser]);

  useEffect(() => {
    setPersistence(auth, browserLocalPersistence).catch(() => {
      // ignore persistence fallback
    });
    getRedirectResult(auth).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg) {
        setErrorMsg(`Google orqali kirishda xatolik: ${msg}`);
      }
    });

    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const cleanDigits = phoneDigits.replace(/\D/g, '');
  const fullPhone = `+998${cleanDigits}`;

  const resetRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // ignore
      }
      recaptchaRef.current = null;
    }
    const container = document.getElementById('bito-recaptcha-container');
    if (container) container.innerHTML = '';
  };

  const mapAuthError = (err: unknown): string => {
    const code =
      (err as { code?: string })?.code ||
      (err instanceof Error ? err.message : String(err));

    if (code.includes('operation-not-allowed')) {
      return 'Bu kirish usuli Firebase Console → Authentication → Sign-in method bo‘limida yoqilmagan (Phone / Email-Password ni yoqing).';
    }
    if (code.includes('billing-not-enabled') || code.includes('quota-exceeded')) {
      return 'Haqiqiy SMS yuborish uchun Firebase loyihada Blaze (billing) yoqilishi kerak. Hozircha «Kirish» yoki «Google orqali kirish» dan foydalaning.';
    }
    if (code.includes('email-already-in-use') || code.includes('credential-already-in-use')) {
      return 'Bu login allaqachon band! Boshqa login tanlang yoki «Kirish» bo‘limidan kiring.';
    }
    if (
      code.includes('invalid-credential') ||
      code.includes('wrong-password') ||
      code.includes('user-not-found')
    ) {
      return 'Login yoki parol noto‘g‘ri. Tekshirib qayta kiriting.';
    }
    if (code.includes('weak-password')) {
      return 'Parol juda qisqa. Kamida 6 ta belgi kiriting.';
    }
    if (code.includes('invalid-email')) {
      return 'Login formati noto‘g‘ri. Lotin harflari va raqamlardan foydalaning (masalan: shavkat90).';
    }
    if (code.includes('invalid-phone-number')) {
      return 'Telefon raqam formati noto‘g‘ri. Masalan: 90 123 45 67';
    }
    if (code.includes('invalid-verification-code')) {
      return 'SMS kod noto‘g‘ri kiritildi. Qayta tekshiring.';
    }
    if (code.includes('code-expired')) {
      return 'SMS kod muddati tugadi. «Kodni qayta yuborish» ni bosing.';
    }
    if (code.includes('too-many-requests')) {
      return 'Juda ko‘p urinish. Biroz kutib qayta urinib ko‘ring.';
    }
    if (code.includes('unauthorized-domain')) {
      return 'Bu sayt domeni Firebase Console → Authentication → Settings → Authorized domains ro‘yxatiga qo‘shilmagan.';
    }
    if (code.includes('network-request-failed')) {
      return 'Internet aloqasini tekshiring va qayta urinib ko‘ring.';
    }
    if (code.includes('popup-closed-by-user')) {
      return 'Kirish oynasi yopildi. Davom etish uchun akkauntni tanlang.';
    }
    return `Xatolik: ${code}`;
  };

  // Step 0: Existing user login with Login + Password
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = normalizeLoginToEmail(loginInput);
    if (!email || loginInput.trim().length < 3) {
      setErrorMsg('Login kiriting (kamida 3 ta belgi).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: unknown) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // Step 1 of Registration: Send SMS OTP to phone number
  const handleSendSms = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (cleanDigits.length !== 9) {
      setErrorMsg('Telefon raqamni to‘liq kiriting (9 ta raqam).');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      resetRecaptcha();
      const verifier = new RecaptchaVerifier(auth, 'bito-recaptcha-container', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, fullPhone, verifier);
      setConfirmation(result);
      setOtpCode('');
      setRegStep('otp');
      setResendTimer(60);
    } catch (err: unknown) {
      resetRecaptcha();
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // Step 2 of Registration: Verify 6-digit SMS code
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation || otpCode.trim().length < 6) {
      setErrorMsg('SMS orqali kelgan 6 xonali kodni kiriting.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await confirmation.confirm(otpCode.trim());
      setRegStep('profile');
    } catch (err: unknown) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // Step 3 of Registration: Save Name + permanent Login + Password linked to the SAME phone account
  const handleCreateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentUser = setupUser || auth.currentUser;
    if (!currentUser) {
      setErrorMsg('Avval telefon raqamingizni SMS orqali tasdiqlang.');
      setRegStep('phone');
      return;
    }

    const trimmedName = fullName.trim();
    const email = normalizeLoginToEmail(loginInput);

    if (trimmedName.length < 2) {
      setErrorMsg('Ism va familiyangizni kiriting.');
      return;
    }
    if (!email || loginInput.trim().length < 3) {
      setErrorMsg('Login yarating (kamida 3 ta belgi, masalan: shavkat90).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (password !== confirmPass) {
      setErrorMsg('Parollar bir xil emas! Qayta tekshiring.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const cred = EmailAuthProvider.credential(email, password);
      await linkWithCredential(currentUser, cred);
      await updateProfile(currentUser, { displayName: trimmedName });
      onCredentialsCompleted?.(trimmedName);
    } catch (err: unknown) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSetup = async () => {
    setErrorMsg(null);
    try {
      await signOut(auth);
      setMode('register');
      setRegStep('phone');
      setFullName('');
      setLoginInput('');
      setPassword('');
      setConfirmPass('');
    } catch (err: unknown) {
      setErrorMsg(mapAuthError(err));
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('popup-blocked') ||
        msg.includes('operation-not-supported') ||
        msg.includes('cancelled-popup-request')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          setErrorMsg(mapAuthError(redirErr));
        }
      } else {
        setErrorMsg(mapAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const subtitle = setupUser
    ? 'Profil, login va parol yarating'
    : mode === 'login'
    ? 'Login va parol bilan kirish'
    : regStep === 'phone'
    ? '1/3 — Telefon raqamingizni kiriting'
    : regStep === 'otp'
    ? '2/3 — SMS kodni tasdiqlang'
    : '3/3 — Ism, login va parol yarating';

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[400px] bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-xs relative">
        {/* Latin / Cyrillic Language Toggle */}
        <div
          className="absolute top-4 right-4 inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-semibold"
          data-no-translit="true"
        >
          <button
            type="button"
            onClick={() => setScript('latn')}
            className={`px-2 py-1 cursor-pointer transition-colors ${
              script === 'latn' ? 'bg-[#0A3EFF] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            O‘z
          </button>
          <button
            type="button"
            onClick={() => setScript('cyrl')}
            className={`px-2 py-1 cursor-pointer transition-colors ${
              script === 'cyrl' ? 'bg-[#0A3EFF] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Ўз
          </button>
        </div>

        {/* Brand Header */}
        <div className="flex flex-col items-center text-center pt-1">
          <img
            src="/src/assets/images/bito_shavkat_blue_logo_1795701198980.jpg"
            alt="BITO SHAVKAT"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl object-cover border border-blue-100"
          />
          <h1 className="mt-3.5 text-xl font-bold tracking-tight text-slate-900">BITO SHAVKAT</h1>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>

        {/* Mode Switcher (hidden while completing mandatory Step 3 profile setup) */}
        {!setupUser && (
          <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg cursor-pointer transition-colors ${
                mode === 'login' ? 'bg-white text-[#0A3EFF] shadow-xs' : 'text-slate-600'
              }`}
            >
              Kirish
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setRegStep('phone');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg cursor-pointer transition-colors ${
                mode === 'register' ? 'bg-white text-[#0A3EFF] shadow-xs' : 'text-slate-600'
              }`}
            >
              Ro‘yxatdan o‘tish
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
            {errorMsg}
          </div>
        )}

        {/* LOGIN FORM (Login + Password) */}
        {!setupUser && mode === 'login' && (
          <form onSubmit={handleLogin} className="mt-5 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Login (yoki Email)
              </label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors px-3">
                <UserIcon className="w-4 h-4 text-[#0A3EFF] shrink-0" />
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Masalan: shavkat90"
                  value={loginInput}
                  onChange={(e) => {
                    setLoginInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full px-2.5 py-3 text-sm text-slate-900 bg-transparent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Parol
              </label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors px-3">
                <Lock className="w-4 h-4 text-[#0A3EFF] shrink-0" />
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Parolingizni kiriting"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full px-2.5 py-3 text-sm text-slate-900 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label="Parolni ko‘rsatish"
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {loading ? 'Kirilmoqda...' : 'Kirish'}
            </button>
          </form>
        )}

        {/* REGISTRATION STEP 1: PHONE NUMBER */}
        {!setupUser && mode === 'register' && regStep === 'phone' && (
          <form onSubmit={handleSendSms} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Telefon raqamingiz
              </label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors overflow-hidden">
                <span className="pl-3.5 pr-2 py-3 text-sm font-semibold text-slate-700 select-none flex items-center gap-1.5 border-r border-slate-200 bg-slate-100/70">
                  <Phone className="w-4 h-4 text-[#0A3EFF]" />
                  +998
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="90 123 45 67"
                  value={formatUzPhoneDigits(phoneDigits)}
                  onChange={(e) => {
                    setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 9));
                    setErrorMsg(null);
                  }}
                  className="w-full px-3.5 py-3 text-sm font-mono font-medium text-slate-900 bg-transparent focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || cleanDigits.length < 9}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {loading ? 'SMS yuborilmoqda...' : 'SMS kod olish'}
            </button>
          </form>
        )}

        {/* REGISTRATION STEP 2: VERIFY SMS OTP */}
        {!setupUser && mode === 'register' && regStep === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            <div className="flex items-center justify-between text-xs bg-blue-50/70 border border-blue-100 rounded-xl px-3.5 py-2.5">
              <span className="font-mono font-semibold text-slate-800">
                +998 {formatUzPhoneDigits(cleanDigits)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setRegStep('phone');
                  setOtpCode('');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 text-[#0A3EFF] font-medium hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                O‘zgartirish
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                SMS kod (6 ta raqam)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                placeholder="• • • • • •"
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setErrorMsg(null);
                }}
                className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-[#0A3EFF] focus:outline-none text-center font-mono text-lg font-bold tracking-[0.45em] text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 6}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loading ? 'Tekshirilmoqda...' : 'Tasdiqlash'}</span>
            </button>

            <div className="text-center">
              {resendTimer > 0 ? (
                <p className="text-xs text-slate-400 font-mono">
                  Qayta yuborish: 00:{resendTimer.toString().padStart(2, '0')}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendSms()}
                  disabled={loading}
                  className="text-xs font-medium text-[#0A3EFF] hover:underline cursor-pointer"
                >
                  SMS kodni qayta yuborish
                </button>
              )}
            </div>
          </form>
        )}

        {/* REGISTRATION STEP 3: NAME + LOGIN + PASSWORD */}
        {(setupUser || (mode === 'register' && regStep === 'profile')) && (
          <form onSubmit={handleCreateCredentials} className="mt-5 space-y-3.5">
            {setupUser?.phoneNumber && (
              <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3.5 py-2.5">
                <span className="font-mono font-semibold">{setupUser.phoneNumber}</span>
                <span className="font-semibold">Tasdiqlandi ✓</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ism va familiya
              </label>
              <input
                type="text"
                autoComplete="name"
                autoFocus
                placeholder="Masalan: Shavkatjon Safarov"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3.5 py-3 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-[#0A3EFF] focus:outline-none text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Login yarating (yoki Email)
              </label>
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Masalan: shavkat90"
                value={loginInput}
                onChange={(e) => {
                  setLoginInput(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3.5 py-3 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-[#0A3EFF] focus:outline-none text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Parol yarating
              </label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors px-3">
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Kamida 6 ta belgi"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full py-3 text-sm text-slate-900 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Parolni takrorlang
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Parolni qayta kiriting"
                value={confirmPass}
                onChange={(e) => {
                  setConfirmPass(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3.5 py-3 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-[#0A3EFF] focus:outline-none text-sm text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#0A3EFF] hover:bg-[#0832D6] disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {loading ? 'Saqlanmoqda...' : 'Profilni saqlash va kirish'}
            </button>

            <button
              type="button"
              onClick={handleCancelSetup}
              className="w-full py-2 text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Boshqa raqam bilan boshlash
            </button>
          </form>
        )}

        {!setupUser && (
          <>
            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs text-slate-400">yoki</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>Google orqali kirish</span>
            </button>
          </>
        )}

        <div id="bito-recaptcha-container" />
      </div>
    </div>
  );
};
