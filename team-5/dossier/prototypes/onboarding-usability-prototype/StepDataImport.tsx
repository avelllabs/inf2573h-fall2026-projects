import React, { useState } from 'react';
import { Copy, Check, Activity, Bot, ArrowRight, Sparkles, ChevronDown, ChevronUp, FileText, CheckCircle2 } from 'lucide-react';
import { OnboardingData } from '../../types';
import { AI_PROMPT_TEMPLATE, SAMPLE_AI_RESPONSES, parseFitnessText } from '../../utils/aiParser';

interface StepDataImportProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  onNext: () => void;
}

export const StepDataImport: React.FC<StepDataImportProps> = ({ data, onChange, onNext }) => {
  const [copied, setCopied] = useState(false);
  const [pasteText, setPasteText] = useState(data.rawAiInput || '');
  const [detectedFields, setDetectedFields] = useState<string[]>([]);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [activeTab, setActiveTab] = useState<'ai' | 'manual'>('ai');

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_PROMPT_TEMPLATE);
      setCopied(true);
      onChange({ aiPromptCopied: true });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
      setCopied(true);
      onChange({ aiPromptCopied: true });
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePasteChange = (val: string) => {
    setPasteText(val);
    if (val.trim().length > 10) {
      const { parsed, fieldsFound } = parseFitnessText(val);
      setDetectedFields(fieldsFound);
      onChange({
        rawAiInput: val,
        importedFromAi: true,
        ...parsed,
      });
    } else {
      setDetectedFields([]);
    }
  };

  const handleUseSample = (sampleText: string) => {
    handlePasteChange(sampleText);
  };

  const handleApplyAiAndContinue = () => {
    if (pasteText.trim().length > 0) {
      const { parsed } = parseFitnessText(pasteText);
      onChange({
        rawAiInput: pasteText,
        importedFromAi: true,
        ...parsed,
      });
    }
    onNext();
  };

  return (
    <div className="flex-1 flex flex-col justify-between py-1 space-y-4">
      <div className="space-y-4">
        {/* Health Data Sync Permission Card */}
        <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              data.healthDataConnected ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-slate-700/60 text-slate-300'
            }`}>
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-100">Connect Health Data</span>
                {data.healthDataConnected && (
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded font-medium">
                    Connected
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Sync Apple Health / Google Fit for steps & active calories
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChange({ healthDataConnected: !data.healthDataConnected })}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              data.healthDataConnected
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
            }`}
          >
            {data.healthDataConnected ? 'Enabled' : 'Allow'}
          </button>
        </div>

        {/* Choice between AI import and manual flow */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Profile Setup Method
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                activeTab === 'ai'
                  ? 'bg-amber-500/10 border-amber-500 text-slate-100 shadow-sm'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center justify-between w-full mb-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </div>
                {activeTab === 'ai' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-100">Import from AI</p>
                <p className="text-[11px] text-slate-400 mt-0.5">Gemini, ChatGPT, or Claude</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('manual');
                onChange({ importedFromAi: false });
                onNext();
              }}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                activeTab === 'manual'
                  ? 'bg-amber-500/10 border-amber-500 text-slate-100 shadow-sm'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center justify-between w-full mb-2">
                <div className="w-8 h-8 rounded-lg bg-slate-700 text-slate-300 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                {activeTab === 'manual' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
              </div>
              <div>
                <p className="font-semibold text-sm text-slate-100">Answer Manually</p>
                <p className="text-[11px] text-slate-400 mt-0.5">1-tap step by step</p>
              </div>
            </button>
          </div>
        </div>

        {/* AI Import Workflow Area */}
        {activeTab === 'ai' && (
          <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-amber-400">Step 1: Copy AI Prompt</span>
              </div>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-sm"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy Prompt'}</span>
              </button>
            </div>

            <div className="bg-slate-900/80 p-2.5 rounded-xl border border-slate-700/50 text-[11px] text-slate-300 font-mono relative">
              <p className="line-clamp-2">
                &ldquo;Based on my past fitness queries, summarize my fitness info in the following structured format: Goal, Age, Height, Weight...&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setShowPromptPreview(!showPromptPreview)}
                className="text-amber-400 hover:text-amber-300 text-[10px] font-sans font-medium mt-1 flex items-center gap-0.5 cursor-pointer"
              >
                <span>{showPromptPreview ? 'Hide full prompt' : 'View full prompt'}</span>
                {showPromptPreview ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              {showPromptPreview && (
                <div className="mt-2 pt-2 border-t border-slate-700 whitespace-pre-line text-slate-400 text-[10px] max-h-36 overflow-y-auto font-mono">
                  {AI_PROMPT_TEMPLATE}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-400">Step 2: Paste AI Response</span>
                {/* Usability Testing Quick Fill */}
                <button
                  type="button"
                  onClick={() => handleUseSample(SAMPLE_AI_RESPONSES[0].text)}
                  className="text-[11px] text-amber-300 hover:text-amber-200 font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Try Sample AI Data</span>
                </button>
              </div>

              <textarea
                rows={3}
                placeholder="Paste the output from Gemini, ChatGPT, or Claude here..."
                value={pasteText}
                onChange={(e) => handlePasteChange(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 transition-colors font-mono"
              />
            </div>

            {/* Live Extracted Fields Feedback */}
            {detectedFields.length > 0 && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5 mb-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Extracted {detectedFields.length} profile items:</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {detectedFields.map((field, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-md font-medium"
                    >
                      {field}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  Remaining or incomplete answers can still be verified manually on the next screens!
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation Buttons */}
      <div className="pt-3 space-y-2">
        {activeTab === 'ai' ? (
          <button
            type="button"
            onClick={handleApplyAiAndContinue}
            className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 active:scale-[0.99] transition-all cursor-pointer"
          >
            <span>{detectedFields.length > 0 ? 'Apply AI Data & Continue' : 'Continue with Questions'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onNext}
            className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 active:scale-[0.99] transition-all cursor-pointer"
          >
            <span>Continue Step-by-Step</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        <p className="text-center text-[11px] text-slate-400">
          You can edit any imported info at any step
        </p>
      </div>
    </div>
  );
};
