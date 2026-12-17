import React, { useState, useRef } from 'react';
import { ChevronLeft, RotateCcw } from 'lucide-react';
import { OnboardingData, StepTiming, TestRunRecord } from './types';
import { TestingBar } from './components/TestingBar';
import { AvatarCoach } from './components/AvatarCoach';
import { BookPageContainer } from './components/BookPageContainer';

import { StepWelcome } from './components/steps/StepWelcome';
import { StepAccount } from './components/steps/StepAccount';
import { StepDataImport } from './components/steps/StepDataImport';
import { StepGoal } from './components/steps/StepGoal';
import { StepBasicInfo } from './components/steps/StepBasicInfo';
import { StepAvailability } from './components/steps/StepAvailability';
import { StepDuration } from './components/steps/StepDuration';
import { StepLocation } from './components/steps/StepLocation';
import { StepExperience } from './components/steps/StepExperience';
import { StepInjuries } from './components/steps/StepInjuries';
import { StepCompletion } from './components/steps/StepCompletion';

const STEP_NAMES: Record<number, string> = {
  1: 'Welcome & Value Brief',
  2: 'Account Creation',
  3: 'Data Import & Sync',
  4: 'Primary Fitness Goal',
  5: 'Biometrics & Metrics',
  6: 'Weekly Availability',
  7: 'Workout Duration',
  8: 'Training Environment',
  9: 'Fitness Experience',
  10: 'Injuries & Physical Limits',
  11: 'Profile Built & Analytics',
};

const INITIAL_DATA: OnboardingData = {
  accountMethod: null,
  accountMode: 'signup',
  name: '',
  email: '',
  phone: '',

  healthDataConnected: false,
  importedFromAi: false,
  aiPromptCopied: false,
  rawAiInput: '',

  primaryGoal: null,
  age: '',
  gender: null,
  height: '',
  heightUnit: 'cm',
  weight: '',
  weightUnit: 'kg',
  workoutDays: ['mon', 'wed', 'fri'],
  workoutDuration: null,
  workoutLocations: ['gym'],
  experienceLevel: null,
  injuries: ['none'],
};

export default function App() {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [direction, setDirection] = useState<number>(1);
  const [data, setData] = useState<OnboardingData>(INITIAL_DATA);
  const [viewportMode, setViewportMode] = useState<'mobile' | 'tablet' | 'full'>('mobile');
  const [animationStyle, setAnimationStyle] = useState<'book' | 'slide'>('book');

  // Usability Timer & Telemetry State
  const [isTestActive, setIsTestActive] = useState<boolean>(false);
  const [totalTimeMs, setTotalTimeMs] = useState<number>(0);
  const [stepTimings, setStepTimings] = useState<StepTiming[]>([]);
  const [testHistory, setTestHistory] = useState<TestRunRecord[]>([]);

  // Refs for tracking timestamps across renders
  const startTimeRef = useRef<number | null>(null);
  const stepStartTimeRef = useRef<number | null>(null);
  const timingsAccumulatorRef = useRef<Record<number, number>>({});

  const handleDataChange = (updates: Partial<OnboardingData>) => {
    setData((prev) => ({ ...prev, ...updates }));
  };

  // Start onboarding test on Step 1 "Get Started"
  const handleStartOnboarding = () => {
    const now = performance.now();
    startTimeRef.current = now;
    stepStartTimeRef.current = now;
    timingsAccumulatorRef.current = {};
    setStepTimings([]);
    setIsTestActive(true);

    setDirection(1);
    setCurrentStep(2);
  };

  // Navigate Forward to Next Step
  const handleNext = () => {
    const now = performance.now();
    if (stepStartTimeRef.current !== null) {
      const elapsedOnThisStep = now - stepStartTimeRef.current;
      const prevTotal = timingsAccumulatorRef.current[currentStep] || 0;
      timingsAccumulatorRef.current[currentStep] = prevTotal + elapsedOnThisStep;
    }
    stepStartTimeRef.current = now;

    if (currentStep < 10) {
      setDirection(1);
      setCurrentStep((prev) => prev + 1);
    } else if (currentStep === 10) {
      // Reached Completion Screen! Stop timer
      finalizeTest(now);
    }
  };

  // Navigate Backward to Previous Step
  const handleBack = () => {
    if (currentStep <= 1) return;

    const now = performance.now();
    if (stepStartTimeRef.current !== null) {
      const elapsedOnThisStep = now - stepStartTimeRef.current;
      const prevTotal = timingsAccumulatorRef.current[currentStep] || 0;
      timingsAccumulatorRef.current[currentStep] = prevTotal + elapsedOnThisStep;
    }
    stepStartTimeRef.current = now;

    setDirection(-1);
    setCurrentStep((prev) => prev - 1);
  };

  // Stop Timer and calculate analytics when Step 11 is reached
  const finalizeTest = (now: number) => {
    setIsTestActive(false);
    const totalElapsed = startTimeRef.current ? now - startTimeRef.current : 0;
    setTotalTimeMs(totalElapsed);

    // Build structured step timings list
    const timingsList: StepTiming[] = [];
    for (let s = 1; s <= 10; s++) {
      timingsList.push({
        stepNumber: s,
        stepName: STEP_NAMES[s] || `Step ${s}`,
        durationMs: Math.round(timingsAccumulatorRef.current[s] || 0),
      });
    }
    setStepTimings(timingsList);

    // Save run into test history
    const record: TestRunRecord = {
      id: `run-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      totalTimeMs: totalElapsed,
      stepTimes: timingsList,
      primaryGoal: data.primaryGoal || 'unspecified',
      experienceLevel: data.experienceLevel || 'unspecified',
    };
    setTestHistory((prev) => [record, ...prev]);

    setDirection(1);
    setCurrentStep(11);
  };

  // Restart Test completely
  const handleRestart = () => {
    startTimeRef.current = null;
    stepStartTimeRef.current = null;
    timingsAccumulatorRef.current = {};
    setIsTestActive(false);
    setTotalTimeMs(0);
    setStepTimings([]);
    setData(INITIAL_DATA);
    setDirection(-1);
    setCurrentStep(1);
  };

  // Helper for progress display: steps 2 to 10 mapped to 1 of 9
  const progressStepIndex = currentStep >= 2 && currentStep <= 10 ? currentStep - 1 : 0;
  const progressTotalSteps = 9;
  const progressPercentage = Math.round((progressStepIndex / progressTotalSteps) * 100);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none antialiased">
      {/* Top Test Harness Control Bar */}
      <TestingBar
        currentStep={currentStep}
        isTestActive={isTestActive}
        onRestart={handleRestart}
        viewportMode={viewportMode}
        onChangeViewport={setViewportMode}
        animationStyle={animationStyle}
        onChangeAnimation={setAnimationStyle}
      />

      {/* Main Interactive Stage */}
      <main className="flex-1 flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-x-hidden">
        {/* Responsive Container or Simulated Mobile Phone Frame */}
        <div
          className={`w-full transition-all duration-300 flex flex-col ${
            viewportMode === 'mobile'
              ? 'max-w-[420px] min-h-[660px] sm:min-h-[720px] rounded-[36px] border-[5px] border-slate-800 bg-slate-900 shadow-2xl shadow-black/80 ring-1 ring-white/10'
              : viewportMode === 'tablet'
              ? 'max-w-[640px] min-h-[660px] rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl p-2'
              : 'max-w-2xl min-h-[660px] rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl p-4'
          }`}
        >
          {/* Mobile Speaker & Camera Notch Bar (When in mobile preview) */}
          {viewportMode === 'mobile' && (
            <div className="w-full flex items-center justify-center pt-2.5 pb-1">
              <div className="w-20 h-4 bg-slate-950 rounded-full flex items-center justify-center gap-1.5 border border-slate-800">
                <span className="w-2 h-2 rounded-full bg-slate-800" />
                <span className="w-8 h-1 rounded-full bg-slate-800" />
              </div>
            </div>
          )}

          {/* Navigation Bar inside the App */}
          <div className="px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between border-b border-slate-800/60">
            {/* Back Button */}
            {currentStep > 1 && currentStep < 11 ? (
              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-1 text-xs text-slate-300 hover:text-white font-medium p-1.5 -ml-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                title="Go to previous step"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <div className="w-12 text-[11px] font-bold tracking-tight text-amber-400">
                ApexFit
              </div>
            )}

            {/* Progress Indicator ("3 of 9") */}
            {currentStep >= 2 && currentStep <= 10 ? (
              <div className="flex flex-col items-center">
                <span className="text-xs font-bold text-slate-200">
                  {progressStepIndex} of {progressTotalSteps}
                </span>
                <span className="text-[10px] text-slate-400">
                  {STEP_NAMES[currentStep]}
                </span>
              </div>
            ) : currentStep === 11 ? (
              <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full">
                Test Complete
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-400">
                Welcome
              </span>
            )}

            {/* Subtle Reset Button on Right Header */}
            {currentStep > 1 && (
              <button
                type="button"
                onClick={handleRestart}
                title="Restart Test"
                className="text-slate-400 hover:text-amber-400 p-1.5 -mr-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            {currentStep === 1 && <div className="w-8" />}
          </div>

          {/* Progress Bar (Visible on questions 2-10) */}
          {currentStep >= 2 && currentStep <= 10 && (
            <div className="w-full h-1 bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300 ease-out"
                style={{ width: `${progressPercentage}%` }}
              />
            </div>
          )}

          {/* Content Area with Avatar & 3D Book Page Flip Transition */}
          <div className="flex-1 flex flex-col px-4 sm:px-6 py-4 overflow-y-auto">
            {/* Friendly Cheetah Coach Avatar with Speech Bubbles (Appears at the top/side and never obstructs) */}
            <AvatarCoach
              step={currentStep}
              isCompact={currentStep === 11}
            />

            {/* 3D Book Page Turning Container */}
            <BookPageContainer
              pageKey={currentStep}
              direction={direction}
              animationStyle={animationStyle}
            >
              {currentStep === 1 && (
                <StepWelcome onStart={handleStartOnboarding} />
              )}
              {currentStep === 2 && (
                <StepAccount
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 3 && (
                <StepDataImport
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 4 && (
                <StepGoal
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 5 && (
                <StepBasicInfo
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 6 && (
                <StepAvailability
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 7 && (
                <StepDuration
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 8 && (
                <StepLocation
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 9 && (
                <StepExperience
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 10 && (
                <StepInjuries
                  data={data}
                  onChange={handleDataChange}
                  onNext={handleNext}
                />
              )}
              {currentStep === 11 && (
                <StepCompletion
                  data={data}
                  totalTimeMs={totalTimeMs}
                  stepTimings={stepTimings}
                  testHistory={testHistory}
                  onRestart={handleRestart}
                />
              )}
            </BookPageContainer>
          </div>
        </div>
      </main>

      {/* Discreet Footer Note for Usability Researchers */}
      <footer className="py-2 text-center text-[11px] text-slate-500 border-t border-slate-900">
        <span>Gym Onboarding Speed & Usability Test Prototype • </span>
        <span className="font-mono">Hidden Stopwatch Pattern</span>
      </footer>
    </div>
  );
}
