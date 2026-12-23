import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Phone,
  RefreshCw,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { getStoredRefCode, normalizeReferralCode } from '../utils/referral';
import {
  completePasswordResetWithOtp,
  completeSignUpAccount,
  DUPLICATE_ACCOUNT_ERROR,
  INVALID_SIGN_IN_ERROR,
  normalizePhone,
  sendGmailOtp,
  sendPasswordResetOtp,
  signInWithPhonePassword,
  verifyGmailOtp,
} from '../lib/supabaseStore';
import type { UserAccount } from '../types/store';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (account: UserAccount, cloudWalletBalance?: number) => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot';

const RESEND_COOLDOWN_SECONDS = 60;

export function AuthModal({ isOpen, onClose, onSuccess, onNotify }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [signUpStep, setSignUpStep] = useState<1 | 2>(1);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);

  // Sign In fields (Phone + Password ONLY)
  const [signInPhone, setSignInPhone] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Sign Up fields (Name + Phone + Gmail + Password -> 6-digit Email OTP)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [referralCodeInput, setReferralCodeInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isSubmittingSignUp, setIsSubmittingSignUp] = useState(false);

  // Forgot Password fields (Phone + Gmail -> OTP -> New Password + Confirm)
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtpInput, setForgotOtpInput] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [isSubmittingForgot, setIsSubmittingForgot] = useState(false);

  const [inlineError, setInlineError] = useState('');
  const [inlineStatus, setInlineStatus] = useState('');
  const [showSwitchToSignInHint, setShowSwitchToSignInHint] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSignUpStep(1);
      setForgotStep(1);
      setSignInPassword('');
      setShowSignInPassword(false);
      setIsSigningIn(false);
      setPassword('');
      setShowSignUpPassword(false);
      setOtpInput('');
      setForgotOtpInput('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setShowForgotNewPassword(false);
      setShowForgotConfirmPassword(false);
      setIsSubmittingForgot(false);
      setResendCooldown(0);
      setIsSendingOtp(false);
      setIsSubmittingSignUp(false);
      setInlineError('');
      setInlineStatus('');
      setShowSwitchToSignInHint(false);
    } else {
      const storedRef = getStoredRefCode();
      if (storedRef) {
        setReferralCodeInput((prev) => prev || storedRef);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthMode, prefillPhone?: string) => {
    setMode(nextMode);
    setSignUpStep(1);
    setForgotStep(1);
    setInlineError('');
    setInlineStatus('');
    setShowSwitchToSignInHint(false);
    setOtpInput('');
    setForgotOtpInput('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    if (prefillPhone) {
      if (nextMode === 'signin') {
        setSignInPhone(prefillPhone);
      } else if (nextMode === 'forgot') {
        setForgotPhone(prefillPhone);
      } else {
        setPhone(prefillPhone);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // SIGN IN (Phone Number + Password ONLY — no OTP)
  // ---------------------------------------------------------------------------
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn) return;

    setInlineError('');
    setInlineStatus('');
    setShowSwitchToSignInHint(false);

    const normalized = normalizePhone(signInPhone);
    if (!/^09\d{7,10}$/.test(normalized) || !signInPassword) {
      setInlineError(INVALID_SIGN_IN_ERROR);
      onNotify(INVALID_SIGN_IN_ERROR, 'warn');
      return;
    }

    if (!isSupabaseConfigured) {
      const msg =
        'အကောင့်ဝင်ရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
      return;
    }

    setIsSigningIn(true);
    try {
      const result = await signInWithPhonePassword({
        phone: normalized,
        password: signInPassword,
      });

      onSuccess(result.account, result.walletBalance);
      onNotify('အကောင့်ဝင်ရောက်ခြင်း အောင်မြင်ပါသည်။', 'success');
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : INVALID_SIGN_IN_ERROR;
      setInlineError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  // ---------------------------------------------------------------------------
  // SIGN UP STEP 1 (Validate + Duplicate Block + Send 6-Digit Gmail OTP)
  // ---------------------------------------------------------------------------
  const handleSendSignUpOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingOtp) return;

    setInlineError('');
    setInlineStatus('');
    setShowSwitchToSignInHint(false);

    const cleanName = name.trim();
    const normalizedPhone = normalizePhone(phone);
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    if (cleanName.length < 2) {
      const msg = 'ကျေးဇူးပြု၍ အမည် အပြည့်အစုံ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (!/^09\d{7,10}$/.test(normalizedPhone)) {
      const msg = '09 ဖြင့်စသော ဖုန်းနံပါတ် မှန်ကန်စွာ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (!/^[^\s@]+@gmail\.com$/i.test(cleanEmail) || cleanEmail.length < 11) {
      const msg = '@gmail.com အကောင့် မှန်ကန်စွာ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (cleanPassword.trim().length < 6) {
      const msg = 'စကားဝှက် (Password) သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (!isSupabaseConfigured) {
      const msg =
        'Gmail OTP ပေးပို့ရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
      return;
    }

    setIsSendingOtp(true);
    try {
      await sendGmailOtp({
        name: cleanName,
        phone: normalizedPhone,
        email: cleanEmail,
      });
      setPhone(normalizedPhone);
      setOtpInput('');
      setSignUpStep(2);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const sentMsg = `${cleanEmail} ထံသို့ 6-digit verification code ပေးပို့ပြီးပါပြီ။ Gmail Inbox နှင့် Spam folder ကို စစ်ဆေးပါ။`;
      setInlineStatus(sentMsg);
      onNotify(`${cleanEmail} သို့ 6-digit verification code ပေးပို့ပြီးပါပြီ။`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gmail OTP ပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      setShowSwitchToSignInHint(msg === DUPLICATE_ACCOUNT_ERROR);
      onNotify(msg, 'error');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleResendSignUpOtp = async () => {
    if (resendCooldown > 0 || isSendingOtp) return;

    setInlineError('');
    setInlineStatus('');
    setShowSwitchToSignInHint(false);
    setIsSendingOtp(true);

    const cleanName = name.trim();
    const normalizedPhone = normalizePhone(phone);
    const cleanEmail = email.trim().toLowerCase();

    try {
      await sendGmailOtp({
        name: cleanName,
        phone: normalizedPhone,
        email: cleanEmail,
      });
      setOtpInput('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const resentMsg = `Verification code အသစ်ကို ${cleanEmail} ထံသို့ ထပ်မံပေးပို့ပြီးပါပြီ။`;
      setInlineStatus(resentMsg);
      onNotify(resentMsg, 'info');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Verification code ထပ်မံပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      setShowSwitchToSignInHint(msg === DUPLICATE_ACCOUNT_ERROR);
      onNotify(msg, 'error');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // ---------------------------------------------------------------------------
  // SIGN UP STEP 2 (Verify 6-digit OTP + Set Auth Password + Save Profile)
  // ---------------------------------------------------------------------------
  const handleVerifySignUpOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingSignUp) return;

    setInlineError('');
    setInlineStatus('');

    const cleanName = name.trim();
    const normalizedPhone = normalizePhone(phone);
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otpInput.trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      const msg = '6-digit verification code (ဂဏန်း ၆ လုံး) အပြည့်အစုံ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }

    setIsSubmittingSignUp(true);
    try {
      const { authUserId } = await verifyGmailOtp({
        email: cleanEmail,
        token: cleanOtp,
      });

      const result = await completeSignUpAccount({
        authUserId,
        name: cleanName,
        phone: normalizedPhone,
        email: cleanEmail,
        password,
        referralCode: normalizeReferralCode(referralCodeInput) || undefined,
      });

      setInlineStatus('Gmail OTP အတည်ပြုပြီး အကောင့်သစ် ဖွင့်လှစ်ခြင်း အောင်မြင်ပါသည်။');
      onSuccess(result.account, result.walletBalance);
      onNotify('အကောင့်သစ် ဖွင့်လှစ်ခြင်း အောင်မြင်ပါသည်။', 'success');
      if (result.referralApplyError) {
        onNotify(result.referralApplyError, 'warn');
      }
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Verification code စစ်ဆေးရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSubmittingSignUp(false);
    }
  };

  // ---------------------------------------------------------------------------
  // FORGOT PASSWORD FLOW (Verify Phone + Gmail -> 6-Digit OTP -> New Password)
  // ---------------------------------------------------------------------------
  const handleSendForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingOtp) return;

    setInlineError('');
    setInlineStatus('');

    const normalizedPhone = normalizePhone(forgotPhone);
    const cleanEmail = forgotEmail.trim().toLowerCase();

    if (!/^09\d{7,10}$/.test(normalizedPhone)) {
      const msg = '09 ဖြင့်စသော ဖုန်းနံပါတ် မှန်ကန်စွာ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (!/^[^\s@]+@gmail\.com$/i.test(cleanEmail) || cleanEmail.length < 11) {
      const msg = '@gmail.com အကောင့် မှန်ကန်စွာ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }

    if (!isSupabaseConfigured) {
      const msg =
        'စကားဝှက်ပြန်လည်သတ်မှတ်ရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
      return;
    }

    setIsSendingOtp(true);
    try {
      await sendPasswordResetOtp({
        phone: normalizedPhone,
        email: cleanEmail,
      });
      setForgotPhone(normalizedPhone);
      setForgotEmail(cleanEmail);
      setForgotOtpInput('');
      setForgotStep(2);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const sentMsg = `${cleanEmail} ထံသို့ 6-digit password reset code ပေးပို့ပြီးပါပြီ။ Gmail Inbox နှင့် Spam folder ကို စစ်ဆေးပါ။`;
      setInlineStatus(sentMsg);
      onNotify(`${cleanEmail} သို့ 6-digit reset code ပေးပို့ပြီးပါပြီ။`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Reset OTP Code ပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleResendForgotOtp = async () => {
    if (resendCooldown > 0 || isSendingOtp) return;
    setInlineError('');
    setInlineStatus('');
    setIsSendingOtp(true);

    const normalizedPhone = normalizePhone(forgotPhone);
    const cleanEmail = forgotEmail.trim().toLowerCase();

    try {
      await sendPasswordResetOtp({
        phone: normalizedPhone,
        email: cleanEmail,
      });
      setForgotOtpInput('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      const resentMsg = `Reset OTP Code အသစ်ကို ${cleanEmail} ထံသို့ ထပ်မံပေးပို့ပြီးပါပြီ။`;
      setInlineStatus(resentMsg);
      onNotify(resentMsg, 'info');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Reset OTP Code ထပ်မံပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleCompleteForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingForgot) return;

    setInlineError('');
    setInlineStatus('');

    const normalizedPhone = normalizePhone(forgotPhone);
    const cleanEmail = forgotEmail.trim().toLowerCase();
    const cleanOtp = forgotOtpInput.trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      const msg = '6-digit verification code (ဂဏန်း ၆ လုံး) အပြည့်အစုံ ထည့်သွင်းပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (forgotNewPassword.trim().length < 6) {
      const msg = 'စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      const msg = 'New Password နှင့် Confirm New Password မတူညီပါ။ ထပ်မံစစ်ဆေးပါ။';
      setInlineError(msg);
      onNotify(msg, 'warn');
      return;
    }

    setIsSubmittingForgot(true);
    try {
      await completePasswordResetWithOtp({
        phone: normalizedPhone,
        email: cleanEmail,
        token: cleanOtp,
        newPassword: forgotNewPassword,
      });

      setMode('signin');
      setForgotStep(1);
      setSignInPhone(normalizedPhone);
      setSignInPassword('');
      setForgotOtpInput('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      const okMsg =
        'စကားဝှက်အသစ် ပြောင်းလဲသတ်မှတ်ပြီးပါပြီ။ Password အသစ်ဖြင့် Login ဝင်ပါ။';
      setInlineStatus(okMsg);
      onNotify(okMsg, 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'စကားဝှက်အသစ် သတ်မှတ်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setInlineError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSubmittingForgot(false);
    }
  };

  const isBusy =
    isSigningIn || isSendingOtp || isSubmittingSignUp || isSubmittingForgot;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] sm:max-w-md bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
          <div className="flex items-center gap-2">
            {((mode === 'signup' && signUpStep === 2) || mode === 'forgot') && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (mode === 'forgot') {
                    if (forgotStep === 2) {
                      setForgotStep(1);
                      setInlineError('');
                      setInlineStatus('');
                    } else {
                      switchMode('signin', normalizePhone(forgotPhone) || signInPhone);
                    }
                    return;
                  }
                  setSignUpStep(1);
                  setInlineError('');
                  setInlineStatus('');
                }}
                aria-label="Go back"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h2 id="auth-modal-title" className="text-sm font-bold text-[var(--ink-main)]">
                {mode === 'signin'
                  ? 'Sign In (အကောင့်ဝင်ရန်)'
                  : mode === 'forgot'
                    ? forgotStep === 1
                      ? 'Forgot Password (စကားဝှက်ပြန်ယူရန်)'
                      : 'Set New Password (စကားဝှက်အသစ်သတ်မှတ်ရန်)'
                    : signUpStep === 1
                      ? 'Sign Up (အကောင့်အသစ်ဖွင့်ရန်)'
                      : 'Verify 6-Digit Gmail OTP'}
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {mode === 'signin'
                  ? 'Phone Number + Password · Yan Yan Gaming Shop'
                  : mode === 'forgot'
                    ? `Step ${forgotStep} of 2 · Phone + Gmail OTP Reset`
                    : `Step ${signUpStep} of 2 · Gmail OTP Verification`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close login modal"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs (Sign In vs Sign Up) */}
        {mode !== 'forgot' && !(mode === 'signup' && signUpStep === 2) && (
          <div className="px-4 pt-3.5 shrink-0">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => switchMode('signin')}
                className={`h-9 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => switchMode('signup')}
                className={`h-9 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign Up</span>
              </button>
            </div>
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {mode === 'signin' ? (
            /* =============================================================== */
            /* SIGN IN FORM (Phone Number + Password ONLY — NO OTP)            */
            /* =============================================================== */
            <form onSubmit={handleSignIn} className="p-4 space-y-3.5">
              {inlineStatus && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-[#15803d] font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{inlineStatus}</span>
                </div>
              )}

              {inlineError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700 font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{inlineError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="signin-phone"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Phone Number (ဖုန်းနံပါတ်)
                </label>
                <div className="relative flex items-center">
                  <Phone className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signin-phone"
                    type="tel"
                    autoComplete="tel"
                    value={signInPhone}
                    onChange={(e) => {
                      setSignInPhone(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="09xxxxxxxxx"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signin-password"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Password (စကားဝှက်)
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signin-password"
                    type={showSignInPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={signInPassword}
                    onChange={(e) => {
                      setSignInPassword(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPassword((prev) => !prev)}
                    aria-label={showSignInPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    {showSignInPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div className="flex justify-end mt-1.5">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot', signInPhone.trim())}
                    className="text-[11px] font-bold text-[var(--theme-page-ink)] hover:opacity-80 underline cursor-pointer"
                  >
                    Forgot Password? (စကားဝှက်မေ့နေပါသလား?)
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSigningIn}
                className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 disabled:opacity-60 cursor-pointer"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Logging in...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Login (အကောင့်ဝင်မည်)</span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] text-[var(--theme-page-ink-muted)] pt-1">
                အကောင့်မရှိသေးဘူးလား?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-bold text-[var(--theme-page-ink)] underline cursor-pointer"
                >
                  Sign Up ဖြင့် အကောင့်သစ်ဖွင့်ပါ
                </button>
              </p>
            </form>
          ) : mode === 'forgot' ? (
            /* =============================================================== */
            /* FORGOT / RESET PASSWORD FLOW (Phone + Gmail -> OTP -> Password) */
            /* =============================================================== */
            forgotStep === 1 ? (
              <form onSubmit={handleSendForgotOtp} className="p-4 space-y-3.5">
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[11px] leading-relaxed text-[var(--ink-muted)]">
                  မှတ်ပုံတင်ထားသော <span className="font-bold text-[var(--ink-main)]">Phone Number</span> နှင့်{' '}
                  <span className="font-bold text-[var(--ink-main)]">Gmail Address</span> ကို ထည့်သွင်းပြီး 6-digit OTP code ဖြင့် Password အသစ်ပြောင်းလဲနိုင်ပါသည်။
                </div>

                {inlineError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700 font-medium"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{inlineError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="forgot-phone"
                    className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                  >
                    Registered Phone Number (ဖုန်းနံပါတ်)
                  </label>
                  <div className="relative flex items-center">
                    <Phone className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                    <input
                      id="forgot-phone"
                      type="tel"
                      autoComplete="tel"
                      value={forgotPhone}
                      onChange={(e) => {
                        setForgotPhone(e.target.value);
                        if (inlineError) setInlineError('');
                      }}
                      placeholder="09xxxxxxxxx"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                  >
                    Registered Gmail Address (@gmail.com)
                  </label>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                    <input
                      id="forgot-email"
                      type="email"
                      autoComplete="email"
                      value={forgotEmail}
                      onChange={(e) => {
                        setForgotEmail(e.target.value);
                        if (inlineError) setInlineError('');
                      }}
                      placeholder="example@gmail.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSendingOtp}
                  className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 disabled:opacity-60 cursor-pointer"
                >
                  {isSendingOtp ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending Reset Code...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>Send 6-Digit Reset OTP</span>
                    </>
                  )}
                </button>

                <p className="text-center text-[11px] text-[var(--theme-page-ink-muted)] pt-1">
                  Password မှတ်မိသွားပြီလား?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signin', normalizePhone(forgotPhone) || signInPhone)}
                    className="font-bold text-[var(--theme-page-ink)] underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleCompleteForgotReset} className="p-4 space-y-3">
                <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[var(--theme-accent-text)]" />
                    <span>Enter Gmail OTP &amp; New Password</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                    <span className="font-semibold text-[var(--ink-main)]">{forgotEmail.trim().toLowerCase()}</span> ထံသို့ ပေးပို့ထားသော 6-digit OTP code နှင့် စကားဝှက်အသစ်ကို ထည့်သွင်းပါ။
                  </p>
                </div>

                {inlineStatus && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-[#15803d] font-medium"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{inlineStatus}</span>
                  </div>
                )}

                {inlineError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{inlineError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="forgot-otp-input"
                    className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                  >
                    6-Digit OTP Code
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                    <input
                      id="forgot-otp-input"
                      type="text"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      autoFocus
                      maxLength={6}
                      value={forgotOtpInput}
                      onChange={(e) => {
                        setForgotOtpInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                        if (inlineError) setInlineError('');
                      }}
                      placeholder="6-digit code"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-sm font-bold tracking-[0.28em] text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="forgot-new-password"
                    className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                  >
                    New Password (စကားဝှက်အသစ် · အနည်းဆုံး ၆ လုံး)
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                    <input
                      id="forgot-new-password"
                      type={showForgotNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={forgotNewPassword}
                      onChange={(e) => {
                        setForgotNewPassword(e.target.value);
                        if (inlineError) setInlineError('');
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotNewPassword((prev) => !prev)}
                      aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                    >
                      {showForgotNewPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="forgot-confirm-password"
                    className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                  >
                    Confirm New Password (စကားဝှက်အသစ် ထပ်မံအတည်ပြုပါ)
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                    <input
                      id="forgot-confirm-password"
                      type={showForgotConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={forgotConfirmPassword}
                      onChange={(e) => {
                        setForgotConfirmPassword(e.target.value);
                        if (inlineError) setInlineError('');
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotConfirmPassword((prev) => !prev)}
                      aria-label={showForgotConfirmPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                    >
                      {showForgotConfirmPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <button
                    type="button"
                    onClick={handleResendForgotOtp}
                    disabled={resendCooldown > 0 || isSendingOtp}
                    className="inline-flex items-center gap-1 font-bold text-[var(--theme-page-ink)] underline disabled:opacity-50 cursor-pointer disabled:cursor-default"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSendingOtp ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isSendingOtp
                        ? 'Resending...'
                        : resendCooldown > 0
                          ? `Resend in ${resendCooldown}s`
                          : 'Resend Code'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signin', normalizePhone(forgotPhone) || signInPhone)}
                    className="text-[11px] font-bold text-[var(--theme-page-ink-muted)] underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingForgot || forgotOtpInput.length !== 6}
                  className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingForgot ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Reset Password (စကားဝှက်ပြောင်းမည်)</span>
                    </>
                  )}
                </button>
              </form>
            )
          ) : signUpStep === 1 ? (
            /* =============================================================== */
            /* SIGN UP STEP 1 (Name, Phone, Gmail, Password + Duplicate Check) */
            /* =============================================================== */
            <form onSubmit={handleSendSignUpOtp} className="p-4 space-y-3">
              {inlineError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700 font-medium space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{inlineError}</span>
                  </div>
                  {showSwitchToSignInHint && (
                    <button
                      type="button"
                      onClick={() =>
                        switchMode('signin', normalizePhone(phone) || phone.trim())
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#d97706] hover:bg-[#fffaf0] cursor-pointer"
                    >
                      <LogIn className="w-3 h-3" />
                      <span>Sign In ဘက်သို့ သွားမည်</span>
                    </button>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Name (အမည်)
                </label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="ဥပမာ - Kyaw Kyaw"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-phone"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Phone Number (ဖုန်းနံပါတ်)
                </label>
                <div className="relative flex items-center">
                  <Phone className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signup-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="09xxxxxxxxx"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Gmail Address (@gmail.com)
                </label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="example@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  Password (စကားဝှက် · အနည်းဆုံး ၆ လုံး)
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="signup-password"
                    type={showSignUpPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpPassword((prev) => !prev)}
                    aria-label={showSignUpPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    {showSignUpPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="signup-referral-code"
                  className="text-[11px] font-semibold text-[var(--theme-page-ink)] flex items-center justify-between"
                >
                  <span>Referral Code (မိတ်ဆက်ကုတ် — Optional)</span>
                  {referralCodeInput.trim() && (
                    <span className="text-[10px] font-bold text-amber-300">Auto-filled</span>
                  )}
                </label>
                <div className="relative flex items-center">
                  <Gift className="w-3.5 h-3.5 absolute left-3 text-amber-400 pointer-events-none" />
                  <input
                    id="signup-referral-code"
                    type="text"
                    value={referralCodeInput}
                    onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                    placeholder="YY-XXXX"
                    maxLength={12}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-xs uppercase tracking-wider text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSendingOtp}
                className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 disabled:opacity-60 cursor-pointer"
              >
                {isSendingOtp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending Verification Code...</span>
                  </>
                ) : (
                  <span>Send 6-Digit Verification Code</span>
                )}
              </button>

              <p className="text-center text-[11px] text-[var(--theme-page-ink-muted)] pt-1">
                အကောင့်ရှိပြီးသားလား?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-bold text-[var(--theme-page-ink)] underline cursor-pointer"
                >
                  Sign In ဖြင့် ဝင်ပါ
                </button>
              </p>
            </form>
          ) : (
            /* =============================================================== */
            /* SIGN UP STEP 2 (Verify 6-digit Gmail OTP & Create Account)      */
            /* =============================================================== */
            <form onSubmit={handleVerifySignUpOtp} className="p-4 space-y-3.5">
              <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-[var(--theme-accent-text)]" />
                  <span>Check Your Gmail Inbox</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                  <span className="font-semibold text-[var(--ink-main)]">{email.trim().toLowerCase()}</span> ထံသို့
                  6-digit verification code ပေးပို့ထားပါသည်။ Gmail Inbox (သို့မဟုတ် Spam) ထဲရှိ ဂဏန်း ၆ လုံးကို ရိုက်ထည့်ပါ။
                </p>
              </div>

              {inlineStatus && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-[#15803d] font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{inlineStatus}</span>
                </div>
              )}

              {inlineError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{inlineError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="gmail-otp-input"
                  className="block text-[11px] font-bold text-[var(--theme-page-ink-muted)] mb-1"
                >
                  6-Digit Verification Code
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="gmail-otp-input"
                    type="text"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    autoFocus
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                      if (inlineError) setInlineError('');
                    }}
                    placeholder="6-digit code"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] font-mono-num text-sm font-bold tracking-[0.28em] text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={handleResendSignUpOtp}
                  disabled={resendCooldown > 0 || isSendingOtp}
                  className="inline-flex items-center gap-1 font-bold text-[var(--theme-page-ink)] underline disabled:opacity-50 cursor-pointer disabled:cursor-default"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSendingOtp ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isSendingOtp
                      ? 'Resending...'
                      : resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : 'Resend Code'}
                  </span>
                </button>
                <span className="text-[11px] text-[var(--theme-page-ink-muted)]">
                  Gmail OTP expires per policy
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmittingSignUp || otpInput.length !== 6}
                className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 disabled:opacity-60 cursor-pointer"
              >
                {isSubmittingSignUp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Verify &amp; Create Account</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
