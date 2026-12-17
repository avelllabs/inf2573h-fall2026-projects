/** Interactive review only: no account, storage, network, or production imports. */
const STEPS = ['welcome', 'gender', 'goal', 'experience', 'schedule', 'equipment', 'consent', 'review'];
const GENDERS = ['Woman', 'Man', 'Non-binary', 'Another identity', 'Prefer not to say'];
const GOALS = ['Build strength', 'Improve fitness', 'Feel more energetic', 'Build a routine', 'Change body composition'];
const EXPERIENCE = ['New to training', 'Getting back into it', 'Training regularly'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MINUTES = [10, 20, 30, 45, 60];
const EQUIPMENT = ['Bodyweight only', 'Bands', 'Dumbbells', 'Kettlebell', 'Bench', 'Pull-up bar', 'Machines', 'Cardio machine', 'Other'];
const fresh = () => ({ step: 0, gender: '', goal: '', experience: '', days: [], minutes: null, equipment: [], storage: false, ai: false, adult: false, terms: false, returnToReview: false, finished: false, error: '' });

/**
 * Root delegates clicks to handle(action, element), and input/change to input(event).
 * html() returns its own scrollable .content; insert directly in .screen-shell.
 * openModal uses (title, body, footer?). done receives a sanitized preview snapshot.
 * init('gender') opens the optional identity step for the comparison board.
 */
export function createOnboarding({ icon, escapeHtml, render, done, openModal }) {
  let state = fresh();
  const esc = value => escapeHtml(String(value));
  const current = () => STEPS[state.step];
  const button = (label, action, { secondary = false, plain = false, disabled = false } = {}) => `<button type="button" class="button${secondary ? ' secondary' : ''}${plain ? ' plain' : ''}" data-action="${action}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;

  function redraw(focusId, newStep = false) {
    const document = globalThis.document;
    const scroll = document?.querySelector('.content.onboard')?.scrollTop ?? 0;
    render();
    const panel = document?.querySelector('.content.onboard');
    if (panel) panel.scrollTop = newStep ? 0 : scroll;
    if (focusId) document?.getElementById(focusId)?.focus({ preventScroll: true });
  }

  function choice(value, field, index, selected, multiple = false) {
    return `<button type="button" id="ob-${field}-${index}" class="choice${selected ? ' selected' : ''}" data-action="ob-${field}" data-value="${esc(value)}" aria-pressed="${selected}"><span class="grow">${esc(value)}</span><span class="radio" aria-hidden="true"${multiple ? ' style="border-radius:6px"' : ''}></span></button>`;
  }

  function choices(values, field, selection, multiple = false) {
    return `<div class="choices" role="group" aria-labelledby="ob-heading">${values.map((value, index) => choice(value, field, index, multiple ? selection.includes(value) : selection === value, multiple)).join('')}</div>`;
  }

  function checkbox(field, title, description, disabled = false) {
    return `<label class="consent" for="ob-${field}"><input id="ob-${field}" name="ob-${field}" data-ob-field="${field}" type="checkbox"${state[field] ? ' checked' : ''}${disabled ? ' disabled' : ''} aria-describedby="ob-${field}-help"><span><strong>${esc(title)}</strong><small id="ob-${field}-help">${esc(description)}</small></span></label>`;
  }

  function canContinue() {
    switch (current()) {
      case 'gender': return Boolean(state.gender);
      case 'goal': return Boolean(state.goal);
      case 'experience': return Boolean(state.experience);
      case 'schedule': return state.days.length > 0 || state.minutes !== null;
      case 'equipment': return state.equipment.length > 0;
      case 'consent': case 'review': return state.adult && state.terms;
      default: return true;
    }
  }

  function summaryRow(label, value, step) {
    return `<div class="summary-row"><span>${esc(label)}</span><button type="button" class="text-button" data-action="ob-edit" data-value="${step}" aria-label="${esc(`Edit ${label}: ${value}`)}" style="text-align:right;max-width:68%;overflow-wrap:anywhere">${esc(value)}</button></div>`;
  }

  function content() {
    switch (current()) {
      case 'welcome': return `<h1 id="ob-heading" tabindex="-1">A little more<br>personal.</h1><p>Make room for movement that fits your day.</p><div class="spaced"><p>A few choices about your goals, time and equipment help set your starting point. Skip any training question you would rather answer later.</p></div><div class="privacy-note">This is an interactive prototype. Your choices stay in this preview and disappear when you reload.</div>`;
      case 'gender': return `<h1 id="ob-heading" tabindex="-1">How do you<br>identify?</h1><p>Optional. Your identity does not choose your demo or a calorie formula.</p><button type="button" class="text-button" data-action="ob-skip">Skip for now</button>${choices(GENDERS, 'gender', state.gender)}<div class="privacy-note">No option is selected for you. You decide later whether to include this in optional health storage.</div>`;
      case 'goal': return `<h1 id="ob-heading" tabindex="-1">What matters<br>to you?</h1><p>Choose one starting goal. It can change as you do.</p>${choices(GOALS, 'goal', state.goal)}`;
      case 'experience': return `<h1 id="ob-heading" tabindex="-1">Where are<br>you starting?</h1><p>There is no right answer. Choose what fits you now.</p>${choices(EXPERIENCE, 'experience', state.experience)}`;
      case 'schedule': return `<h1 id="ob-heading" tabindex="-1">Make a little<br>room.</h1><p>Which days could work for you?</p><div class="day-choices" role="group" aria-label="Preferred training days">${DAYS.map((day, index) => `<button type="button" id="ob-day-${index}" data-action="ob-day" data-value="${day}" class="${state.days.includes(day) ? 'selected' : ''}" aria-pressed="${state.days.includes(day)}">${day}</button>`).join('')}</div><div class="spaced"><label for="ob-minutes">Time for one session</label><select id="ob-minutes" name="ob-minutes" class="form-select" data-ob-field="minutes"><option value=""${state.minutes === null ? ' selected' : ''}>Not decided yet</option>${MINUTES.map(value => `<option value="${value}"${state.minutes === value ? ' selected' : ''}>${value} minutes</option>`).join('')}</select></div><div class="privacy-note">These are preferences, not booked sessions. Rest days and your actual plan come later.</div>`;
      case 'equipment': return `<h1 id="ob-heading" tabindex="-1">What can<br>you use?</h1><p>Choose what is available. Select more than one if you like.</p>${choices(EQUIPMENT, 'equipment', state.equipment, true)}`;
      case 'consent': return `<h1 id="ob-heading" tabindex="-1">Your data,<br>your choice.</h1><p>Optional health permissions start off. You can explore with both off.</p>${checkbox('storage', 'Save optional health details', 'Include gender and any body, sleep or energy details you choose to add. No body measurements are requested here.')}${checkbox('ai', 'Share saved health context with AI', state.storage ? 'Separately allow the coach to use saved health context. You can turn this off later.' : 'Enable health storage first if you want to use this separate option.', !state.storage)}<div class="privacy-note">Anything you deliberately send in a chat or photo is a separate sharing action. This prototype sends nothing.</div>${checkbox('adult', 'I am 18 or older', 'Forme is designed for adults.')}${checkbox('terms', 'I accept the proposed terms', 'Prototype wording for review; no account is created.')}<button type="button" class="text-button" data-action="ob-terms">Read proposed terms</button>`;
      case 'review': {
        const gender = !state.gender ? 'Not shared' : state.storage ? state.gender : 'Not saved';
        return `<h1 id="ob-heading" tabindex="-1">Your starting<br>point.</h1><p>Take a look. Tap any answer to change it.</p><div class="spaced">${summaryRow('Gender', gender, 'gender')}${summaryRow('Goal', state.goal || 'Not decided yet', 'goal')}${summaryRow('Experience', state.experience || 'Not shared', 'experience')}${summaryRow('Days', state.days.join(', ') || 'Not decided yet', 'schedule')}${summaryRow('Session time', state.minutes === null ? 'Not decided yet' : `${state.minutes} minutes`, 'schedule')}${summaryRow('Equipment', state.equipment.join(', ') || 'Not shared', 'equipment')}${summaryRow('Health storage', state.storage ? 'On' : 'Off', 'consent')}${summaryRow('AI health context', state.storage && state.ai ? 'On' : 'Off', 'consent')}</div>${state.gender && !state.storage ? '<div class="privacy-note"><strong>Gender not saved.</strong> Optional health storage is off. Your selection will not be carried into the preview profile.</div>' : ''}<div class="privacy-note">This preview does not save an account or create a training plan. Your answers can be reviewed before any future production change.</div>`;
      }
      default: return '';
    }
  }

  function html() {
    const step = current();
    const optional = ['gender', 'goal', 'experience', 'schedule', 'equipment'].includes(step);
    const primary = step === 'welcome' ? 'Get started' : step === 'review' ? 'Explore my day' : state.returnToReview ? 'Back to review' : 'Continue';
    return `<div class="content onboard" data-onboard-step="${step}"><div class="onboard-content"><div class="row between">${state.step > 0 ? `<button type="button" class="round" data-action="ob-back" aria-label="${state.returnToReview ? 'Back to review' : 'Previous step'}">${icon('chevronLeft')}</button>` : '<span aria-hidden="true"></span>'}<small>Step ${state.step + 1} of ${STEPS.length}</small></div><div class="onboard-progress" role="progressbar" aria-label="Onboarding progress" aria-valuemin="1" aria-valuemax="8" aria-valuenow="${state.step + 1}" aria-valuetext="Step ${state.step + 1} of 8">${STEPS.map((_, index) => `<span class="${index <= state.step ? 'active' : ''}" aria-hidden="true"></span>`).join('')}</div>${content()}${state.error ? `<div class="error-box" role="alert">${esc(state.error)}</div>` : ''}<div class="onboard-bottom">${button(primary, step === 'review' ? 'ob-done' : 'ob-next', { disabled: !canContinue() || state.finished })}${optional && step !== 'gender' ? button('Skip for now', 'ob-skip', { plain: true }) : ''}${step === 'review' ? '<small class="center" style="display:block;margin-top:12px">Prototype only · nothing is uploaded</small>' : ''}</div></div></div>`;
  }

  function advance() {
    state.error = '';
    if (state.returnToReview) { state.step = 7; state.returnToReview = false; }
    else state.step = Math.min(STEPS.length - 1, state.step + 1);
    redraw('ob-heading', true);
  }

  function handle(action, el) {
    if (typeof action !== 'string' || !action.startsWith('ob-')) return false;
    const value = el?.dataset?.value;
    const step = current();
    if (action === 'ob-next') {
      if (!canContinue()) {
        state.error = step === 'consent' ? 'Confirm you are 18 or older and accept the proposed terms. Optional health permissions can stay off.' : 'Choose an answer, or use Skip for now.';
        redraw();
      } else advance();
      return true;
    }
    if (action === 'ob-back') {
      state.step = state.returnToReview ? 7 : Math.max(0, state.step - 1);
      state.returnToReview = false; state.error = ''; redraw('ob-heading', true); return true;
    }
    if (action === 'ob-edit' && step === 'review' && STEPS.includes(value) && !['welcome', 'review'].includes(value)) {
      state.step = STEPS.indexOf(value); state.returnToReview = true; state.error = ''; redraw('ob-heading', true); return true;
    }
    if (action === 'ob-skip') {
      if (['gender', 'goal', 'experience'].includes(step)) state[step] = '';
      else if (step === 'schedule') { state.days = []; state.minutes = null; }
      else if (step === 'equipment') state.equipment = [];
      else return true;
      advance(); return true;
    }
    const options = { gender: GENDERS, goal: GOALS, experience: EXPERIENCE };
    if (action === `ob-${step}` && options[step]?.includes(value)) {
      state[step] = state[step] === value ? '' : value; state.error = ''; redraw(el?.id); return true;
    }
    if (action === 'ob-day' && step === 'schedule' && DAYS.includes(value)) {
      state.days = DAYS.filter(day => day === value ? !state.days.includes(day) : state.days.includes(day));
      state.error = ''; redraw(el?.id); return true;
    }
    if (action === 'ob-equipment' && step === 'equipment' && EQUIPMENT.includes(value)) {
      if (state.equipment.includes(value)) state.equipment = state.equipment.filter(item => item !== value);
      else if (value === 'Bodyweight only') state.equipment = [value];
      else state.equipment = EQUIPMENT.filter(item => item !== 'Bodyweight only' && (item === value || state.equipment.includes(item)));
      state.error = ''; redraw(el?.id); return true;
    }
    if (action === 'ob-terms') {
      openModal('Proposed terms', '<div class="stack"><p><strong>Prototype draft for review.</strong> This is not the final terms or privacy notice.</p><p>Forme helps adults plan and record movement. Suggestions and estimates do not replace professional advice.</p><p>You choose whether optional health details are saved and separately whether saved health context is shared with AI. Text or photos you intentionally send are a separate sharing action.</p><p>This prototype does not upload these answers, create an account or make AI requests. Final operator details, data retention and account-deletion terms must be reviewed before release.</p></div>');
      return true;
    }
    if (action === 'ob-done') {
      if (step !== 'review' || state.finished) return true;
      if (!state.adult || !state.terms) { state.error = 'Review the adult confirmation and proposed terms before continuing.'; redraw(); return true; }
      state.finished = true;
      done({ prototype: true, gender: state.storage ? state.gender || null : null, goal: state.goal || null, experience: state.experience || null, days: [...state.days], minutes: state.minutes, equipment: [...state.equipment], healthStorage: state.storage, healthAI: state.storage && state.ai, adultConfirmed: state.adult, proposedTermsAccepted: state.terms });
      return true;
    }
    return false;
  }

  function input(event) {
    const el = event?.target;
    const field = el?.dataset?.obField;
    if (field === 'minutes' && current() === 'schedule') {
      const value = el.value === '' ? null : Number(el.value);
      if (value === null || MINUTES.includes(value)) { state.minutes = value; state.error = ''; redraw('ob-minutes'); }
      return true;
    }
    if (current() !== 'consent' || !['storage', 'ai', 'adult', 'terms'].includes(field) || el.type !== 'checkbox') return false;
    if (field === 'ai' && !state.storage) return true;
    state[field] = el.checked === true;
    if (field === 'storage' && !state.storage) state.ai = false;
    state.error = ''; redraw(`ob-${field}`); return true;
  }

  function init(mode) {
    state = fresh();
    if (mode === 'gender') state.step = 1;
  }

  return { html, handle, input, init };
}
