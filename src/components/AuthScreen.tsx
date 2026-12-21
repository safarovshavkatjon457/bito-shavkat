import React, { useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  getRedirectResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { ArrowLeft, Phone, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase';

function formatUzPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 9);
  const p1 = digits.slice(0, 2);
  const p2 = digits.slice(2, 5);
  const p3 = digits.slice(5, 7);
  const p4 = digits.slice(7, 9);
  return [p1, p2, p3, p4].filter(Boolean).join(' ');
}

export const AuthScreen: React.FC = () => {
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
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

  const handleSendSms = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (cleanDigits.length !== 9) {
      setErrorMsg('Telefon raqamni to‘liq kiriting (9 ta raqam).');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      resetRecaptcha();
      const verifier = new RecaptchaVerifier(auth, 'bito-recaptcha-container', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, fullPhone, verifier);
      setConfirmation(result);
      setOtpCode('');
      setStep('otp');
      setResendTimer(60);
    } catch (err: unknown) {
      resetRecaptcha();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'SMS orqali kirish Firebase Console → Authentication → Sign-in method → Phone bo‘limida yoqilmagan. Hozircha pastdagi «Google orqali kirish» tugmasidan foydalaning.'
        );
      } else if (msg.includes('billing-not-enabled') || msg.includes('quota-exceeded')) {
        setErrorMsg(
          'SMS yuborish limiti yoki hisob sozlanmagan. Kirish uchun «Google orqali kirish» tugmasini bosing.'
        );
      } else if (msg.includes('too-many-requests')) {
        setErrorMsg('Juda ko‘p urinish. Biroz kutib qayta urinib ko‘ring.');
      } else if (msg.includes('invalid-phone-number')) {
        setErrorMsg('Telefon raqam formati noto‘g‘ri. Masalan: 90 123 45 67');
      } else {
        setErrorMsg(`SMS yuborishda xatolik: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('invalid-verification-code')) {
        setErrorMsg('Kod noto‘g‘ri kiritildi. SMS kodni tekshirib qayta kiriting.');
      } else if (msg.includes('code-expired')) {
        setErrorMsg('Kod muddati tugadi. «Kodni qayta yuborish» ni bosing.');
      } else {
        setErrorMsg(`Tasdiqlashda xatolik: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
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
          const rmsg = redirErr instanceof Error ? redirErr.message : String(redirErr);
          setErrorMsg(`Google orqali kirishda xatolik: ${rmsg}`);
        }
      } else if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Kirish oynasi yopildi. Davom etish uchun akkauntni tanlang.');
      } else {
        setErrorMsg(`Kirishda xatolik: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[400px] bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
        {/* Clean BITO Brand Header */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/src/assets/images/bito_shavkat_blue_logo_1795701198980.jpg"
            alt="BITO SHAVKAT"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl object-cover border border-blue-100"
          />
          <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900">BITO SHAVKAT</h1>
          <p className="mt-1 text-xs text-slate-500">
            {step === 'phone' ? 'Tizimga kirish' : 'SMS kodni tasdiqlash'}
          </p>
        </div>

        {errorMsg && (
          <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
            {errorMsg}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendSms} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Telefon raqam
              </label>
              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50/70 focus-within:border-blue-600 focus-within:bg-white transition-colors overflow-hidden">
                <span className="pl-3.5 pr-2 py-3 text-sm font-semibold text-slate-700 select-none flex items-center gap-1.5 border-r border-slate-200 bg-slate-100/70">
                  <Phone className="w-4 h-4 text-blue-600" />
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
              {loading ? 'SMS yuborilmoqda...' : 'Davom etish'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
            <div className="flex items-center justify-between text-xs bg-blue-50/70 border border-blue-100 rounded-xl px-3.5 py-2.5">
              <span className="font-mono font-semibold text-slate-800">
                +998 {formatUzPhoneDigits(cleanDigits)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setOtpCode('');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 text-blue-600 font-medium hover:underline cursor-pointer"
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
                className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:border-blue-600 focus:outline-none text-center font-mono text-lg font-bold tracking-[0.45em] text-slate-900"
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
                  className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  SMS kodni qayta yuborish
                </button>
              )}
            </div>
          </form>
        )}

        <div className="my-5 flex items-center gap-3">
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

        <div id="bito-recaptcha-container" />
      </div>
    </div>
  );
};
