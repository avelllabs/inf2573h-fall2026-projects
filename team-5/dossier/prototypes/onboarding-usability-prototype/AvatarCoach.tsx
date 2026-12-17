import React from 'react';
import { Sparkles } from 'lucide-react';
import avatarImg from '../assets/images/cheetah_coach_avatar_1790921804813.jpg';

interface AvatarCoachProps {
  step: number;
  message?: string;
  isCompact?: boolean;
}

const STEP_SPEECHES: Record<number, { title: string; speech: string; tip: string }> = {
  1: {
    title: "Coach Dash",
    speech: "Hey champion! I'm Dash, your athletic coach. Let's tailor your workout plan in just under 2 minutes!",
    tip: "Quick & tailored",
  },
  2: {
    title: "Secure Profile",
    speech: "Let's link your profile so your workouts and progress sync anywhere you train.",
    tip: "1-Tap sign in ready",
  },
  3: {
    title: "Smart Sync",
    speech: "Have workout data in Gemini, ChatGPT, or Claude? Copy our AI prompt or link HealthKit to fast-track your setup!",
    tip: "AI import or manual",
  },
  4: {
    title: "Focus Target",
    speech: "What is your primary training mission? Every rep counts when your goal is crystal clear.",
    tip: "Select your main target",
  },
  5: {
    title: "Body Metrics",
    speech: "Give me your basic stats. I calculate training volume and recovery thresholds based on these metrics.",
    tip: "Private & confidential",
  },
  6: {
    title: "Your Schedule",
    speech: "Which days can you usually train? The best workout split is the one you can stick to consistently!",
    tip: "Multi-select your days",
  },
  7: {
    title: "Session Length",
    speech: "How much time can you carve out per session? We build plans that respect your busy calendar.",
    tip: "Pick your sweet spot",
  },
  8: {
    title: "Training Grounds",
    speech: "Where do you workout most often? Select all the environments you have access to.",
    tip: "Gym, home, or outside",
  },
  9: {
    title: "Experience Level",
    speech: "How familiar are you with lifting technique and gym machines? We tailor exercise complexity to you.",
    tip: "Honest answers work best",
  },
  10: {
    title: "Safety & Joints",
    speech: "Any sensitive joints or old sports injuries? We will safely substitute risky exercises for you.",
    tip: "Zero pain, all gains",
  },
  11: {
    title: "Boom! Finished",
    speech: "Outstanding job! Your athletic profile is ready. Check out your onboarding speed analytics below!",
    tip: "Test complete!",
  },
};

export const AvatarCoach: React.FC<AvatarCoachProps> = ({ step, message, isCompact = false }) => {
  const current = STEP_SPEECHES[step] || STEP_SPEECHES[1];
  const speechText = message || current.speech;

  return (
    <div className={`flex items-start gap-3.5 transition-all duration-300 ${isCompact ? 'mb-2' : 'mb-4'}`}>
      {/* Avatar Container */}
      <div className="relative shrink-0 group">
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border-2 border-amber-400/40 bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-slate-800 shadow-md shadow-amber-500/10">
          <img
            src={avatarImg}
            alt="Coach Dash - Cheetah Mascot"
            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
            onError={(e) => {
              // Graceful SVG fallback
              e.currentTarget.style.display = 'none';
              const parent = e.currentTarget.parentElement;
              if (parent) {
                const fallback = document.createElement('div');
                fallback.className = 'w-full h-full flex items-center justify-center bg-amber-500 text-slate-900 font-bold text-2xl';
                fallback.innerText = '🐆';
                parent.appendChild(fallback);
              }
            }}
          />
        </div>
        {/* Active Coach Status Indicator */}
        <span className="absolute -bottom-1 -right-1 flex h-4 w-4">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
          <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-slate-900"></span>
        </span>
      </div>

      {/* Speech Bubble */}
      <div className="relative flex-1 bg-slate-800/95 border border-slate-700/80 rounded-2xl rounded-tl-sm px-4 py-3 shadow-lg shadow-black/20 text-slate-200">
        {/* Speech Bubble Pointer */}
        <div className="absolute top-3 -left-1.5 w-3 h-3 bg-slate-800 border-l border-t border-slate-700/80 rotate-[-45deg]" />

        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-xs tracking-wider uppercase text-amber-400">
              {current.title}
            </span>
            <span className="text-[10px] text-slate-400 bg-slate-700/50 px-1.5 py-0.5 rounded font-mono">
              Gym AI
            </span>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-amber-300/80 font-medium">
            <Sparkles className="w-3 h-3" />
            <span className="hidden sm:inline">{current.tip}</span>
          </div>
        </div>

        <p className="text-sm sm:text-base text-slate-100 font-medium leading-snug">
          {speechText}
        </p>
      </div>
    </div>
  );
};
