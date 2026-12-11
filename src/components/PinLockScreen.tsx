import React, { useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { SchoolSettings } from '../types';
import { hashSchoolPin, logoutUser } from '../firebase';
import { SchoolLogoBadge } from './SchoolLogoBadge';

interface Props {
  uid: string;
  settings: SchoolSettings;
  customLogoUrl?: string | null;
  isLocalMode?: boolean;
  onExitWorkspace?: () => void;
  onUnlocked: () => void;
}

export const PinLockScreen: React.FC<Props> = ({
  uid,
  settings,
  customLogoUrl,
  isLocalMode = false,
  onExitWorkspace,
  onUnlocked,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setChecking(true);
    setErrorMsg(null);
    try {
      const candidateHash = await hashSchoolPin(uid, pinInput.trim());
      if (candidateHash === settings.pinHash) {
        onUnlocked();
      } else {
        setErrorMsg('كلمة الحماية غير صحيحة. يرجى التأكد وإعادة المحاولة.');
        setPinInput('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#F8F9FA] flex flex-col justify-center items-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-6 shadow-sm">
        <div className="flex flex-col items-center text-center space-y-3">
          <SchoolLogoBadge
            mode={settings.logoMode || 'default'}
            customLogoUrl={customLogoUrl}
            className="w-16 h-16"
          />
          <div className="w-11 h-11 rounded-full bg-[#0F5132]/10 text-[#0F5132] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#0F5132]">{settings.schoolName}</p>
            <h1 className="text-xl font-extrabold text-slate-900 mt-1">
              البرنامج محمي بكلمة مرور
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              أدخل كلمة الحماية الخاصة بمشرف التربية للوصول إلى قوائم التلاميذ وإعدادات المطعم.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              كلمة الحماية / رمز القفل
            </label>
            <input
              type="password"
              autoFocus
              required
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="أدخل كلمة الحماية..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={checking || !pinInput.trim()}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-bold hover:bg-[#0c4128] disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {checking ? 'جاري التحقق...' : 'فتح البرنامج'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>المشرف: {settings.supervisorName}</span>
          <button
            type="button"
            onClick={() => {
              if (onExitWorkspace) onExitWorkspace();
              else logoutUser();
            }}
            className="inline-flex items-center gap-1 text-slate-600 hover:text-red-700 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isLocalMode ? 'العودة لبداية البرنامج' : 'تسجيل الخروج'}
          </button>
        </div>
      </div>
    </div>
  );
};
