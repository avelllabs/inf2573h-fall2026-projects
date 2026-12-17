import React from 'react';
import { RotateCcw, Smartphone, Monitor, BookOpen } from 'lucide-react';

interface TestingBarProps {
  currentStep: number;
  isTestActive: boolean;
  onRestart: () => void;
  viewportMode: 'mobile' | 'tablet' | 'full';
  onChangeViewport: (mode: 'mobile' | 'tablet' | 'full') => void;
  animationStyle: 'book' | 'slide';
  onChangeAnimation: (style: 'book' | 'slide') => void;
}

export const TestingBar: React.FC<TestingBarProps> = ({
  currentStep,
  isTestActive,
  onRestart,
  viewportMode,
  onChangeViewport,
  animationStyle,
  onChangeAnimation,
}) => {
  return (
    <header className="w-full bg-slate-950/90 border-b border-slate-800 backdrop-blur-md px-3 sm:px-6 py-2.5 z-40">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 text-xs">
        {/* Brand / Test Harness Title */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 font-bold text-xs">
            ⚡
          </div>
          <span className="font-bold text-slate-100 hidden sm:inline">
            ApexFit Onboarding
          </span>
          <span className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full font-mono">
            UX Usability Test
          </span>
        </div>

        {/* Silent Timer Status Indicator (Never shows ticking numbers during the test!) */}
        <div className="flex items-center gap-2">
          {isTestActive ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="hidden md:inline">Silent stopwatch active • </span>
              <span>Measuring completion time</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 text-slate-400 text-[11px]">
              <span className="w-2 h-2 rounded-full bg-slate-500" />
              <span>{currentStep === 11 ? 'Test Complete • Results Below' : 'Timer begins on Start'}</span>
            </div>
          )}
        </div>

        {/* Tester Controls */}
        <div className="flex items-center gap-2">
          {/* Transition Style Selector */}
          <button
            type="button"
            title="Toggle Page Transition: 3D Book Page Flip vs Slide"
            onClick={() => onChangeAnimation(animationStyle === 'book' ? 'slide' : 'book')}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer text-[11px] ${
              animationStyle === 'book'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{animationStyle === 'book' ? 'Book Flip' : 'Smooth Slide'}</span>
          </button>

          {/* Viewport switch for testing mobile vs full container */}
          <div className="hidden lg:flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => onChangeViewport('mobile')}
              title="Mobile Device Simulation (390px)"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                viewportMode === 'mobile' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewport('full')}
              title="Responsive Web Viewport"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                viewportMode === 'full' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Always Available Restart Button */}
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white font-medium text-xs transition-all cursor-pointer active:scale-95"
            title="Reset test, clear timers, and start fresh"
          >
            <RotateCcw className="w-3 h-3 text-amber-400" />
            <span>Restart Test</span>
          </button>
        </div>
      </div>
    </header>
  );
};
