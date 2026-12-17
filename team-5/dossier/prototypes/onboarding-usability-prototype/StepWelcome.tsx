import React from 'react';
import { ArrowRight, Flame, ShieldCheck, Dumbbell, Zap } from 'lucide-react';

interface StepWelcomeProps {
  onStart: () => void;
}

export const StepWelcome: React.FC<StepWelcomeProps> = ({ onStart }) => {
  return (
    <div className="flex-1 flex flex-col justify-between py-2 sm:py-4">
      <div className="space-y-6">
        {/* Hero Header */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold">
            <Zap className="w-3.5 h-3.5" />
            <span>Personalized Workout Setup</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
            Build your ultimate training routine in minutes.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Welcome to your personalized gym coach! We’ll ask a few quick questions to dial in your custom workout split, exercise selection, and recovery rhythm.
          </p>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 gap-3 pt-1">
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/60">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Tailored to Your Equipment</h3>
              <p className="text-xs text-slate-400">Gym machines, dumbbells at home, or bodyweight outdoors.</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/60">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Joint & Injury Guard</h3>
              <p className="text-xs text-slate-400">Safely substitute exercises for knees, shoulders, or lower back.</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/60">
            <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0 text-orange-400">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">One-Tap Fast Progression</h3>
              <p className="text-xs text-slate-400">Simple 1-tap options designed for rapid, seamless completion.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Start Button & Note */}
      <div className="pt-6 space-y-3">
        <button
          onClick={onStart}
          className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/25 active:scale-[0.98] transition-all cursor-pointer"
        >
          <span>Get Started</span>
          <ArrowRight className="w-5 h-5" />
        </button>

        <p className="text-center text-xs text-slate-400">
          Takes ~90 seconds • Tap answers to advance effortlessly
        </p>
      </div>
    </div>
  );
};
