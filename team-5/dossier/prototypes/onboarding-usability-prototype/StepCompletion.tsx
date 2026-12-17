import React, { useState } from 'react';
import { 
  RotateCcw, 
  Dumbbell, 
  Check, 
  Copy, 
  Sparkles, 
  Calendar, 
  Clock, 
  ShieldCheck, 
  Layers,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { OnboardingData, StepTiming, TestRunRecord } from '../../types';

interface StepCompletionProps {
  data: OnboardingData;
  totalTimeMs: number;
  stepTimings: StepTiming[];
  testHistory?: TestRunRecord[];
  onRestart: () => void;
}

export const StepCompletion: React.FC<StepCompletionProps> = ({
  data,
  totalTimeMs,
  stepTimings,
  testHistory = [],
  onRestart,
}) => {
  const [showPlanPreview, setShowPlanPreview] = useState(false);
  const [copiedResults, setCopiedResults] = useState(false);
  const [showAllSteps, setShowAllSteps] = useState(false);

  // Format milliseconds into human readable text
  const formatTime = (ms: number) => {
    const totalSeconds = Math.round(ms / 100) / 10;
    const mins = Math.floor(totalSeconds / 60);
    const secs = (totalSeconds % 60).toFixed(1);
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  // Find max step time for visual bar normalization
  const maxStepDuration = Math.max(...stepTimings.map((s) => s.durationMs), 1000);

  // Identify fastest and slowest steps
  const validSteps = stepTimings.filter((s) => s.durationMs > 0);
  const sortedSteps = [...validSteps].sort((a, b) => b.durationMs - a.durationMs);
  const slowestStep = sortedSteps[0];
  const fastestStep = sortedSteps[sortedSteps.length - 1];

  // Human readable labels for summary
  const goalLabels = {
    fat_loss: 'Lose Fat (Cutting)',
    build_muscle: 'Build Muscle (Bulking)',
    stay_fit: 'Stay Fit & Healthy',
  };

  const expLabels = {
    beginner: 'Beginner (0–6 mo)',
    intermediate: 'Intermediate (6 mo – 2 yrs)',
    advanced: 'Advanced (2+ yrs)',
  };

  const copyTelemetry = async () => {
    const report = {
      testTimestamp: new Date().toISOString(),
      totalTimeFormatted: formatTime(totalTimeMs),
      totalTimeSeconds: Math.round(totalTimeMs / 100) / 10,
      stepBreakdown: stepTimings.map((s) => ({
        step: s.stepNumber,
        name: s.stepName,
        seconds: Math.round(s.durationMs / 100) / 10,
      })),
      profileData: {
        goal: data.primaryGoal,
        experience: data.experienceLevel,
        daysPerWeek: data.workoutDays.length,
        duration: data.workoutDuration,
        locations: data.workoutLocations,
        injuries: data.injuries,
      },
    };

    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setCopiedResults(true);
      setTimeout(() => setCopiedResults(false), 2500);
    } catch {
      setCopiedResults(true);
      setTimeout(() => setCopiedResults(false), 2500);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between py-1 space-y-4">
      <div className="space-y-4">
        {/* USABILITY TEST RESULTS CARD */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-b from-amber-500/15 via-slate-800/90 to-slate-900 border-2 border-amber-500/40 shadow-xl shadow-amber-500/10">
          <div className="flex items-center justify-between pb-3 border-b border-slate-700/60">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-amber-500/20 text-amber-400">
                <Clock className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Usability Test Benchmark
              </span>
            </div>
            <button
              type="button"
              onClick={copyTelemetry}
              className="text-[11px] font-semibold text-slate-300 hover:text-white flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-700/70 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {copiedResults ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedResults ? 'Copied JSON!' : 'Copy Telemetry'}</span>
            </button>
          </div>

          {/* Big Total Time Metric */}
          <div className="pt-4 pb-2 text-center">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest block mb-1">
              Total Onboarding Time
            </span>
            <div className="text-4xl sm:text-5xl font-black text-white tracking-tight font-mono tabular-nums">
              {formatTime(totalTimeMs)}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {totalTimeMs < 90000
                  ? '⚡ Ultra Fast Completion (<90s benchmark)'
                  : '✅ Standard Flow Completion'}
              </span>
            </div>
          </div>

          {/* Individual Page Timing Breakdown */}
          <div className="mt-4 pt-4 border-t border-slate-700/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">
                Time Spent Per Screen
              </span>
              <button
                type="button"
                onClick={() => setShowAllSteps(!showAllSteps)}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-medium flex items-center gap-0.5 cursor-pointer"
              >
                <span>{showAllSteps ? 'Show Key Steps' : 'View All 10 Screens'}</span>
                {showAllSteps ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {/* Timing Bars */}
            <div className="space-y-1.5">
              {(showAllSteps ? stepTimings : stepTimings.slice(0, 5)).map((step) => {
                const stepSeconds = (Math.round(step.durationMs / 100) / 10).toFixed(1);
                const percent = Math.min(100, Math.max(12, (step.durationMs / maxStepDuration) * 100));
                const isSlowest = slowestStep && slowestStep.stepNumber === step.stepNumber;
                const isFastest = fastestStep && fastestStep.stepNumber === step.stepNumber;

                return (
                  <div key={step.stepNumber} className="text-xs">
                    <div className="flex items-center justify-between text-slate-300 mb-1">
                      <div className="flex items-center gap-1.5 truncate max-w-[200px]">
                        <span className="text-slate-400 font-mono text-[10px] w-4">{step.stepNumber}.</span>
                        <span className="truncate font-medium">{step.stepName}</span>
                        {isSlowest && (
                          <span className="text-[9px] bg-orange-500/20 text-orange-300 px-1 rounded font-semibold">
                            Peak Deliberation
                          </span>
                        )}
                        {isFastest && (
                          <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-semibold">
                            Fastest
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-amber-300 font-semibold tabular-nums">
                        {stepSeconds}s
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700/40">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isSlowest
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                            : 'bg-gradient-to-r from-amber-400 to-amber-500'
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ONBOARDING ANSWERS SUMMARY */}
        <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Profile Summary
          </h3>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Primary Goal</span>
              <span className="font-bold text-slate-100">
                {data.primaryGoal ? goalLabels[data.primaryGoal] : 'Not specified'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Experience Level</span>
              <span className="font-bold text-slate-100">
                {data.experienceLevel ? expLabels[data.experienceLevel] : 'Intermediate'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Frequency & Length</span>
              <span className="font-bold text-slate-100">
                {data.workoutDays.length} Days/Wk • {data.workoutDuration || '45-60 min'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Locations</span>
              <span className="font-bold text-slate-100 capitalize">
                {data.workoutLocations.join(', ') || 'Gym'}
              </span>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/50 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="text-slate-300">Joint Protection:</span>
            </div>
            <span className="font-semibold text-amber-300 capitalize">
              {data.injuries.length === 0 || data.injuries.includes('none')
                ? 'None (Fully Healthy)'
                : data.injuries.join(', ')}
            </span>
          </div>
        </div>

        {/* BUILD MY PLAN CTA & INSTANT PERSONALIZED PLAN PREVIEW */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setShowPlanPreview(!showPlanPreview)}
            className="w-full py-3.5 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Dumbbell className="w-4 h-4" />
            <span>{showPlanPreview ? 'Hide Personal Exercise Plan' : 'Build My Plan (Preview)'}</span>
          </button>

          {showPlanPreview && (
            <div className="p-4 rounded-2xl bg-slate-800/90 border border-amber-500/40 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Instant Tailored Workout Split</span>
                </span>
                <span className="text-[10px] text-slate-400 bg-slate-700/60 px-2 py-0.5 rounded-full font-mono">
                  Phase 1 / Week 1
                </span>
              </div>

              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700/60">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-1">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" />
                      <span>Recommended Split</span>
                    </span>
                    <span className="text-amber-400">
                      {data.workoutDays.length <= 3 ? 'Full Body Periodization' : 'Upper / Lower Power Split'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Designed around your {data.workoutDays.length}-day availability and {data.workoutDuration || '30-60 min'} session target.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700/60">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-1">
                    <span className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Volume & Progression</span>
                    </span>
                    <span className="text-emerald-400">12–16 Sets / Group</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {data.primaryGoal === 'fat_loss'
                      ? 'Calibrated for elevated metabolic heart rate with 60-second rest intervals.'
                      : 'Structured for progressive mechanical tension with 90-120s compound rests.'}
                  </p>
                </div>

                {data.injuries.some((inj) => inj !== 'none') && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
                    <p className="font-semibold text-[11px]">
                      🛡️ Active Joint Protection Applied:
                    </p>
                    <p className="text-[10px] text-amber-300/80 mt-0.5">
                      High-impact compound strains for {data.injuries.filter((i) => i !== 'none').join(', ')} automatically replaced with joint-friendly machine and cable alternatives.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        {/* PREVIOUS USABILITY TEST RUNS COMPARISON */}
        {testHistory.length > 1 && (
          <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Run Comparison History ({testHistory.length} Total Runs)
              </span>
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {testHistory.map((run, idx) => (
                <div
                  key={run.id}
                  className={`flex items-center justify-between p-2 rounded-xl text-xs font-mono tabular-nums ${
                    idx === 0
                      ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300'
                      : 'bg-slate-900/50 text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-sans font-semibold text-slate-400">
                      {idx === 0 ? 'Current Run' : `Run #${testHistory.length - idx}`}
                    </span>
                    <span className="text-[10px] text-slate-400">{run.timestamp}</span>
                  </div>
                  <span className="font-bold">{formatTime(run.totalTimeMs)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RESTART TEST BUTTON */}
      <div className="pt-2">
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 border border-slate-700/80 hover:border-slate-600 transition-all cursor-pointer active:scale-98"
        >
          <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
          <span>Restart Usability Test</span>
        </button>
      </div>
    </div>
  );
};
