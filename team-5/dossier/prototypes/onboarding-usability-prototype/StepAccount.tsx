import React, { useState } from 'react';
import { Mail, User, Phone, Check, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { OnboardingData } from '../../types';

interface StepAccountProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

export const StepAccount: React.FC<StepAccountProps> = ({ data, onChange, onNext }) => {
  const [activeTab, setActiveTab] = useState<'signup' | 'login'>(data.accountMode || 'signup');
  const [method, setMethod] = useState<'social' | 'manual'>(data.accountMethod === 'manual' ? 'manual' : 'social');

  const handleSocialSelect = (provider: 'google' | 'apple') => {
    onChange({
      accountMethod: provider,
      accountMode: activeTab,
      name: provider === 'google' ? 'Alex Rivera' : 'Jordan Taylor',
      email: provider === 'google' ? 'alex.rivera@example.com' : 'jordan.t@example.com',
    });
    // Auto advance smoothly on 1-tap social login for lightning onboarding speed
    setTimeout(() => {
      onNext();
    }, 280);
  };

  const handleQuickDemoFill = () => {
    onChange({
      accountMethod: 'manual',
      accountMode: activeTab,
      name: 'Sam Brooks',
      email: 'sam.brooks@example.com',
      phone: '+1 (555) 382-9910',
    });
  };

  const isManualValid = data.name.trim().length > 0 && data.email.trim().length > 0;

  return (
    <div className="flex-1 flex flex-col justify-between py-1">
      <div className="space-y-4">
        {/* Toggle Mode: Sign Up / Log In */}
        <div className="flex items-center p-1 bg-slate-800/80 rounded-xl border border-slate-700/60 max-w-sm mx-auto w-full">
          <button
            type="button"
            onClick={() => {
              setActiveTab('signup');
              onChange({ accountMode: 'signup' });
            }}
            className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'signup'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('login');
              onChange({ accountMode: 'login' });
            }}
            className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'login'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Log In
          </button>
        </div>

        {/* 1-Tap Social Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => handleSocialSelect('google')}
            className={`w-full h-12 px-4 rounded-xl border transition-all flex items-center justify-center gap-3 font-semibold text-sm cursor-pointer ${
              data.accountMethod === 'google'
                ? 'bg-amber-500/15 border-amber-500 text-white'
                : 'bg-slate-800/80 border-slate-700 hover:bg-slate-800 hover:border-slate-600 text-slate-100'
            }`}
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Continue with Google</span>
            {data.accountMethod === 'google' && <Check className="w-4 h-4 text-amber-400 ml-auto" />}
          </button>

          <button
            type="button"
            onClick={() => handleSocialSelect('apple')}
            className={`w-full h-12 px-4 rounded-xl border transition-all flex items-center justify-center gap-3 font-semibold text-sm cursor-pointer ${
              data.accountMethod === 'apple'
                ? 'bg-amber-500/15 border-amber-500 text-white'
                : 'bg-slate-800/80 border-slate-700 hover:bg-slate-800 hover:border-slate-600 text-slate-100'
            }`}
          >
            <svg className="w-5 h-5 fill-current shrink-0 text-white" viewBox="0 0 24 24">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.84c.62-.75 1.04-1.8 0.92-2.84-.9.04-1.99.6-2.64 1.35-.57.65-1.07 1.7-0.93 2.71 1 .08 2.03-.47 2.65-1.22z" />
            </svg>
            <span>Continue with Apple</span>
            {data.accountMethod === 'apple' && <Check className="w-4 h-4 text-amber-400 ml-auto" />}
          </button>
        </div>

        {/* Divider */}
        <div className="relative flex items-center justify-center my-3">
          <div className="border-t border-slate-700/80 w-full" />
          <span className="bg-slate-900 px-3 text-xs text-slate-400 font-medium tracking-wider uppercase">
            or manual account
          </span>
        </div>

        {/* Manual Form Toggle or Inputs */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              {activeTab === 'signup' ? 'Profile Details' : 'Credentials'}
            </span>
            {/* Usability Testing Helper */}
            <button
              type="button"
              onClick={handleQuickDemoFill}
              className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-medium cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Autofill test profile</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="relative">
              <User className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Full Name"
                value={data.name}
                onChange={(e) =>
                  onChange({
                    name: e.target.value,
                    accountMethod: 'manual',
                    accountMode: activeTab,
                  })
                }
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>

            <div className="relative">
              <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                type="email"
                placeholder="Email address"
                value={data.email}
                onChange={(e) =>
                  onChange({
                    email: e.target.value,
                    accountMethod: 'manual',
                    accountMode: activeTab,
                  })
                }
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>

            <div className="relative">
              <Phone className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
              <input
                type="tel"
                placeholder="Phone number (optional)"
                value={data.phone}
                onChange={(e) =>
                  onChange({
                    phone: e.target.value,
                    accountMethod: 'manual',
                    accountMode: activeTab,
                  })
                }
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Manual Continue Button */}
      <div className="pt-4">
        <button
          type="button"
          disabled={!isManualValid}
          onClick={onNext}
          className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
            isManualValid
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 active:scale-[0.99]'
              : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/60'
          }`}
        >
          <span>Continue</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
