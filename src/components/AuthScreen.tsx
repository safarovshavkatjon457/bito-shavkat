import React, { useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getRedirectResult,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, Lock, Phone, User as UserIcon } from 'lucide-react';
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

export interface RegisteredProfileDraft {
  displayName: string;
  phone: string;
}

interface AuthScreenProps {
  onRegisteredProfile?: (profile: RegisteredProfileDraft) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onRegisteredProfile }) => {
  const { script, setScript } = useScript();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [phoneDigits, setPhoneDigits] = useState('');
  const [fullName, setFullName] = useState('');
  const [loginInput, setLoginInput] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerDisabled, setProviderDisabled] = useState(false);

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
  }, []);

  const cleanDigits = phoneDigits.replace(/\D/g, '');
  const fullPhone = `+998${cleanDigits}`;

  const mapAuthError = (err: unknown): string => {
    const code =
      (err as { code?: string })?.code ||
      (err instanceof Error ? err.message : String(err));

    setProviderDisabled(code.includes('operation-not-allowed'));

    if (code.includes('operation-not-allowed')) {
      return 'Login va parol bilan kirishni yoqish uchun server sozlamasida «Email/Password» tugmasi hali yoqilmagan.';
    }
    if (code.includes('email-already-in-use')) {
      return 'Bu login allaqachon band! Boshqa login yozing yoki «Kirish» bo‘limidan kiring.';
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
    if (code.includes('too-many-requests')) {
      return 'Juda ko‘p urinish. Biroz kutib qayta urinib ko‘ring.';
    }
    if (code.includes('unauthorized-domain')) {
      return 'Bu havola domeni Firebase ruxsat etilgan domenlar ro‘yxatiga qo‘shilmagan.';
    }
    if (code.includes('network-request-failed')) {
      return 'Internet aloqasini tekshiring va qayta urinib ko‘ring.';
    }
    if (code.includes('popup-closed-by-user')) {
      return 'Kirish oynasi yopildi. Davom etish uchun akkauntni tanlang.';
    }
    return `Xatolik: ${code}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = normalizeLoginToEmail(loginInput);

    if (mode === 'register') {
      if (cleanDigits.length !== 9) {
        setErrorMsg('Telefon raqamni to‘liq kiriting (9 ta raqam).');
        return;
      }
      if (fullName.trim().length < 2) {
        setErrorMsg('Ism va familiyangizni kiriting.');
        return;
      }
    }

    if (!email || loginInput.trim().length < 3) {
      setErrorMsg('Login kiriting (kamida 3 ta belgi, masalan: shavkat90).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setProviderDisabled(false);
    try {
      await setPersistence(auth, browserLocalPersistence);
      if (mode === 'register') {
        const trimmedName = fullName.trim();
        onRegisteredProfile?.({ displayName: trimmedName, phone: fullPhone });
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: trimmedName });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err: unknown) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    setProviderDisabled(false);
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
          <p className="mt-1 text-xs text-slate-500">
            {mode === 'login' ? 'Login va parol bilan kirish' : 'Yangi profil yaratish'}
          </p>
        </div>

        {/* 2 Clean Tabs: Kirish | Ro‘yxatdan o‘tish */}
        <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
              setProviderDisabled(false);
            }}
            className={`py-2.5 rounded-lg cursor-pointer transition-colors ${
              mode === 'login' ? 'bg-white text-[#0A3EFF] shadow-xs' : 'text-slate-600'
            }`}
          >
            Kirish
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
              setProviderDisabled(false);
            }}
            className={`py-2.5 rounded-lg cursor-pointer transition-colors ${
              mode === 'register' ? 'bg-white text-[#0A3EFF] shadow-xs' : 'text-slate-600'
            }`}
          >
            Ro‘yxatdan o‘tish
          </button>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed space-y-2">
            <p>{errorMsg}</p>
            {providerDisabled && (
              <p className="text-[11px] text-rose-600">
                Admin uchun: Firebase → Sign-in method → <strong>Email/Password</strong> ni yoqing.
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Telefon raqam
                </label>
                <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors overflow-hidden">
                  <span className="pl-3 pr-2 py-3 text-sm font-semibold text-slate-700 select-none flex items-center gap-1.5 border-r border-slate-200 bg-slate-100/70">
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
                    className="w-full px-3 py-3 text-sm font-mono font-medium text-slate-900 bg-transparent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ism va familiya
                </label>
                <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors px-3">
                  <UserIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder="Masalan: Shavkatjon Safarov"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full px-2.5 py-3 text-sm text-slate-900 bg-transparent focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {mode === 'register' ? 'Yangi login yarating' : 'Login'}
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
              {mode === 'register' ? 'Yangi parol yarating' : 'Parol'}
            </label>
            <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-[#0A3EFF] focus-within:bg-white transition-colors px-3">
              <Lock className="w-4 h-4 text-[#0A3EFF] shrink-0" />
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="Kamida 6 ta belgi"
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
            {loading
              ? 'Yuklanmoqda...'
              : mode === 'login'
              ? 'Kirish'
              : 'Ro‘yxatdan o‘tish'}
          </button>
        </form>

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

        <p className="mt-4 text-center text-[11px] text-slate-500 leading-relaxed">
          Boshqa qurilmadan ham shu login va parol bilan kirsangiz, barcha ma‘lumotlaringiz darhol sinxronlanadi.
        </p>
      </div>
    </div>
  );
};
