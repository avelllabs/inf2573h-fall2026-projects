/** Isolated review prototype. No network, AI provider, persistence or account writes. */
export function createAI({ icon, mark, escapeHtml: esc, openModal, closeModal, render, toast }) {
  let serial = 0, active = 'new', timer, epoch = 0, focus = false, scroll = false, showHistory = false;
  let deleted = null, editor = null, editorTimer, editorEpoch = 0;
  let voice = null, voiceTimer, voiceEpoch = 0;
  const uid = () => `sample-${++serial}`;
  const samplePhoto = { url: '/assets/tofu-rice-bowl.jpg', name: 'Sample lunch photo', sample: true };
  const makeSession = (id = uid(), title = 'New conversation') => ({ id, title, messages: [], draft: '', photo: null, reference: null, error: '', busy: false, failNext: false });
  let sessions = [makeSession('new'), { ...makeSession('earlier', 'A gentler training day'), messages: [
    { id: uid(), role: 'user', text: 'Help me plan a lighter day.' },
    { id: uid(), role: 'assistant', text: 'We can keep it simple. How much time would you like to spend moving today?', sample: true },
  ] }];
  const current = () => sessions.find(s => s.id === active);
  const redraw = () => { scroll = true; render(); };
  const button = (action, label, cls = 'text-button', extra = '') => `<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
  const disabled = value => value ? 'disabled' : '';
  const photoMarkup = photo => `<img src="${esc(photo.url)}" alt="${esc(photo.name)}">`;
  const rows = () => [
    { id: uid(), name: 'Bodyweight squat', sets: 3, reps: 10, load: 0, basis: 'bodyweight' },
    { id: uid(), name: 'Seated cable row', sets: 3, reps: 10, load: 20, basis: 'stack' },
    { id: uid(), name: 'Glute bridge', sets: 2, reps: 12, load: 0, basis: 'bodyweight' },
  ];
  const clone = value => JSON.parse(JSON.stringify(value));

  function planCard(message) {
    const plan = message.plan;
    return `<button class="ai-plan-card" data-action="ai-plan-open" data-id="${message.id}" aria-label="${plan.saved ? 'View saved sample plan' : 'Review sample plan'}"><span class="ai-plan-top">${icon('activity')}<span>${plan.saved ? 'Saved in this preview' : 'Draft · ready to review'}</span>${icon('arrow')}</span><strong>${esc(plan.title)}</strong><span>${plan.rows.length} movements · ${plan.rows.reduce((n, row) => n + row.sets, 0)} sets</span><span class="ai-plan-preview">${plan.rows.map(row => `<span>${esc(row.name)}<small>${row.sets} × ${row.reps}</small></span>`).join('')}</span><span class="ai-plan-cta">${plan.saved ? 'View or edit' : 'Review & edit'}</span></button>`;
  }
  function messageHtml(message) {
    if (message.status) return `<div class="ai-status ${message.status === 'working' ? 'is-working' : ''}" role="status" aria-live="polite" data-message="${message.id}"><div class="ai-status-title">${message.status === 'working' ? '<span class="ai-breath" aria-hidden="true"></span>' : icon('refresh')}<strong>${message.status === 'working' ? (message.payload.photo ? 'Looking at the photo…' : 'Preparing a sample reply…') : message.status === 'cancelled' ? 'Stopped. Your question is kept.' : 'The sample connection timed out.'}</strong></div>${message.status === 'working' ? button('ai-cancel', 'Cancel', 'text-button', `data-id="${message.id}"`) : `<p>${message.status === 'cancelled' ? 'Retry when you are ready, or edit your question.' : 'Your photo and question are still here.'}</p><div class="ai-inline-actions">${button('ai-retry', 'Try again', 'text-button', `data-id="${message.id}"`)}${button('ai-edit-request', 'Edit question', 'text-button', `data-id="${message.id}"`)}</div>`}</div>`;
    return `<div class="ai-message ${message.role}" data-message="${message.id}">${message.role === 'assistant' ? `<span class="ai-reply-mark" aria-hidden="true">${mark(22)}</span>` : ''}<div class="ai-message-body">${message.photo ? `<div class="ai-sent-photo">${photoMarkup(message.photo)}</div>` : ''}${message.reference ? '<div class="ai-reference-note">Using photo answer · text only</div>' : ''}${message.text ? `<p>${esc(message.text).replaceAll('\n', '<br>')}</p>` : ''}${message.plan ? planCard(message) : ''}${message.photoAnswer ? `<small class="ai-answer-note">Sample answer · no meal or plan saved</small>${button('ai-reference', 'Continue with this answer', 'text-button', `data-id="${message.id}"`)}` : ''}</div></div>`;
  }
  function html() {
    const s = current();
    return `<section class="ai-module" aria-label="ForMe conversation"><header class="ai-top"><span class="ai-header-spacer" aria-hidden="true"></span><div class="ai-identity">${mark(47)}<span>ForMe</span></div><button type="button" class="round" data-action="ai-history" aria-label="Conversation history">${icon('history')}</button></header>${deleted ? `<div class="ai-undo" role="status"><span>Conversation deleted.</span>${button('ai-undo', 'Undo')}</div>` : ''}${!s.messages.length ? `<div class="ai-intro"><h1>A little guidance.<br>A plan that fits.</h1><p>Start wherever you are.</p><div class="ai-starters">${button('ai-starter-plan', `${icon('activity')}<span>Plan a workout</span>${icon('arrow')}`, 'ai-starter')}${button('ai-photo', `${icon('camera')}<span>Ask about a photo</span>${icon('arrow')}`, 'ai-starter')}</div><p class="ai-local-note">Interactive preview · sample replies only</p></div>` : `<div class="ai-thread" aria-label="Messages">${s.messages.map(messageHtml).join('')}</div>`}</section>`;
  }
  function voicePanel() {
    if (!voice) return '';
    return `<div class="ai-voice-panel" role="status"><div class="row"><span class="ai-voice-symbol">${icon(voice.phase==='recording'?'mic':'edit')}</span><div class="grow"><strong>${voice.phase==='recording'?'Voice typing':voice.phase==='transcribing'?'Turning speech into text…':'Your transcript'}</strong><small>${voice.phase==='recording'?'Demo · microphone is off':'Sample only · review before sending'}</small></div>${button('ai-voice-cancel',icon('close'),'round','aria-label="Cancel voice typing"')}</div>${voice.phase==='review'?`<textarea data-ai-input="transcript" aria-label="Voice transcript" class="search">${esc(voice.transcript)}</textarea>${button('ai-voice-insert','Add to draft','button secondary')}`:voice.phase==='recording'?`<div class="ai-voice-wave" aria-hidden="true">${'<i></i>'.repeat(16)}</div>${button('ai-voice-stop','Stop & transcribe','button secondary')}`:''}</div>`;
  }
  function cancelVoice(){clearTimeout(voiceTimer);voiceEpoch++;voice=null;}
  function insertTranscript(){
    const s=current(); if(!voice||voice.phase!=='review'||voice.owner!==s.id)return;
    const combined=[s.draft.trim(),voice.transcript.trim()].filter(Boolean).join('\n');
    if(combined.length>2000){s.error='Your draft and transcript exceed 2,000 characters. Shorten either before adding.';render();return;}
    s.draft=combined;s.error='';cancelVoice();focus=true;render();toast('Voice text added to your draft. Review before sending.');
  }
  function transcribeSample(){
    if(!voice||voice.phase!=='recording')return;
    const owner=active,ticket=++voiceEpoch;voice.phase='transcribing';render();
    voiceTimer=setTimeout(()=>{if(ticket!==voiceEpoch||active!==owner||!voice)return;voice.phase='review';voice.transcript="I'd like a 20-minute workout today.";insertTranscript();},900);
  }
  function composer() {
    const s = current();
    return `<section class="ai-composer-wrap" aria-label="Message composer">${voicePanel()}${s.photo ? `<div class="ai-attachment">${photoMarkup(s.photo)}<div><strong>${esc(s.photo.name)}</strong><span>Attached to your next message</span>${button('ai-photo', 'Replace', 'ai-small-link', disabled(s.busy))}</div>${button('ai-remove-photo', icon('close'), 'round', `aria-label="Remove attached photo" ${disabled(s.busy)}`)}</div>` : ''}${s.reference ? `<div class="ai-reference-chip">${icon('attachment')}<span>Photo answer · text reference</span>${button('ai-remove-reference', icon('close'), 'round', 'aria-label="Remove photo answer reference"')}</div>` : ''}${s.error ? `<p class="ai-input-error" role="alert">${esc(s.error)}</p>` : ''}<div class="ai-compose"><button type="button" class="round ai-add" data-action="ai-photo" aria-label="Attach a photo" ${disabled(s.busy)}>${icon('plus')}</button><textarea id="ai-message" data-ai-input="draft" aria-label="Message ForMe" rows="1" maxlength="2000" placeholder="${s.photo ? 'What would you like to know?' : 'Message…'}" ${disabled(s.busy || Boolean(voice))}>${esc(s.draft)}</textarea><button type="button" class="round ai-mic" data-action="ai-voice" aria-label="Voice typing" ${disabled(s.busy || Boolean(voice))}>${icon('mic')}</button><button type="button" class="round ai-send" data-action="ai-send" aria-label="${s.photo ? 'Send photo and question' : 'Send message'}" ${disabled(s.busy || Boolean(voice) || !s.draft.trim())}>${icon('arrow')}</button></div><div class="ai-composer-note">${s.photo ? 'In the app, Send shares this photo and question with OpenAI. This preview uploads nothing.' : 'Sample AI · nothing is saved to your account.'}</div><input type="file" id="ai-file" data-ai-input="file" accept="image/jpeg,image/png,image/webp" hidden><input type="file" id="ai-camera" data-ai-input="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden></section>`;
  }
  function sources() {
    openModal('Ask about a photo', `<p class="ai-modal-copy">Attach a photo, then ask in the same message box.</p>${button('ai-pick-camera', `${icon('camera')}<span>Take a photo</span>`, 'ai-source')}${button('ai-pick-file', `${icon('attachment')}<span>Choose from device</span>`, 'ai-source')}${button('ai-pick-sample', `${icon('image')}<span>Try a sample photo<small>No personal photo needed</small></span>`, 'ai-source')}<p class="ai-modal-note">This prototype keeps photos in browser memory. No upload or AI request is made. Reloading clears them.</p>`, button('ai-close', 'Cancel', 'button secondary'));
  }
  function history() {
    openModal('Your conversations', `<p class="ai-modal-copy">Sample conversations on this page only.</p><div class="ai-session-list">${sessions.map(s => `<div class="ai-session-row ${active === s.id ? 'selected' : ''}"><button type="button" data-action="ai-session" data-id="${s.id}" ${active === s.id ? 'aria-current="true"' : ''}><strong>${esc(s.title)}</strong><small>${s.messages.length ? `${s.messages.filter(m => m.role === 'user').length} ${s.messages.filter(m => m.role === 'user').length === 1 ? 'message' : 'messages'}` : 'Empty conversation'}${active === s.id ? ' · current' : ''}</small></button>${button('ai-delete', icon('trash'), 'round', `data-id="${s.id}" aria-label="Delete ${esc(s.title)}"`)}</div>`).join('')}</div>`, button('ai-new', `${icon('plus')} New conversation`, 'button'));
  }
  function stopPending() {
    cancelVoice();
    clearTimeout(timer); epoch++;
    sessions.forEach(s => { s.busy = false; s.messages.forEach(m => { if (m.status === 'working') m.status = 'cancelled'; }); });
  }
  function startReply(s, status) {
    stopPending(); const ticket = ++epoch; s.busy = true; status.status = 'working'; redraw();
    timer = setTimeout(() => {
      if (ticket !== epoch || !sessions.includes(s) || status.status !== 'working') return;
      s.busy = false;
      if (status.payload.fail) { status.status = 'error'; status.payload.fail = false; redraw(); return; }
      const { text, photo, reference, plan } = status.payload;
      delete status.status;
      status.role = 'assistant'; status.sample = true;
      if (photo) {
        status.photoAnswer = true;
        status.text = photo.sample ? 'This sample bowl appears to include rice, tofu and vegetables. A photo cannot confirm the ingredients, portions or allergens.\nWhat would you like to explore: the visible ingredients, or a question to ask when ordering?' : 'This is a sample reply; your photo was not analyzed. In the finished flow, the answer would describe visible details and flag anything uncertain.\nTry continuing below to review the conversation flow.';
      } else if (plan) { status.text = 'Here is a starting point. Open the card to make it yours.'; status.plan = { title: 'A balanced strength day', rows: rows(), saved: false }; }
      else if (reference) status.text = 'Using the sample photo answer as text context: the ingredients and portions are still unverified. We can make a draft together once you confirm what is in the meal. No record has been saved.';
      else status.text = `Let’s work from “${text.length > 110 ? text.slice(0, 107) + '…' : text}”. What would make this feel manageable today: less time, lighter effort, or fewer movements?`;
      redraw();
    }, 1900);
  }
  function send() {
    const s = current(); if (s.busy || voice || !s.draft.trim()) return;
    const payload = { text: s.draft.trim(), photo: s.photo, reference: s.reference, plan: /plan.*workout|workout.*plan/i.test(s.draft), fail: s.failNext };
    const user = { id: uid(), role: 'user', text: payload.text, photo: payload.photo, reference: payload.reference };
    const status = { id: uid(), role: 'assistant', status: 'working', payload, userId: user.id };
    s.messages.push(user, status); if (s.title === 'New conversation') s.title = payload.text.slice(0, 42);
    s.draft = ''; s.photo = null; s.reference = null; s.failNext = false; s.error = ''; startReply(s, status);
  }

  function editorHtml() {
    const e = editor; if (!e) return;
    openModal('Make this plan yours', `<div class="ai-plan-editor ${e.busy ? 'is-updating' : ''}" aria-busy="${e.busy}"><p class="ai-modal-copy">Edit the details, or ask ForMe to adjust them.</p><div class="ai-edit-rows">${e.plan.rows.map(row => `<div class="ai-edit-row"><div class="ai-edit-heading"><strong>${esc(row.name)}</strong>${button('ai-plan-remove', icon('trash'), 'round', `data-id="${row.id}" aria-label="Remove ${esc(row.name)}" ${disabled(e.busy)}`)}</div><div class="ai-edit-fields"><label>Sets<input type="number" min="1" max="10" step="1" data-ai-input="sets" data-id="${row.id}" value="${row.sets}" ${disabled(e.busy)}></label><label>Reps<input type="number" min="1" max="50" step="1" data-ai-input="reps" data-id="${row.id}" value="${row.reps}" ${disabled(e.busy)}></label>${row.basis !== 'bodyweight' ? `<label>Stack · kg<input type="number" min="0" max="200" step="0.5" data-ai-input="load" data-id="${row.id}" value="${row.load}" ${disabled(e.busy)}></label>` : '<span class="ai-bodyweight">Bodyweight<br><small>No added load</small></span>'}</div></div>`).join('')}</div><p id="ai-plan-validation" class="ai-input-error" role="alert" hidden></p>${button('ai-plan-add', `${icon('plus')} Add movement`, 'text-button', disabled(e.busy))}<label class="ai-plan-prompt">Ask for an adjustment<textarea data-ai-input="adjustment" placeholder="Try: add calf raises / use fewer sets" maxlength="500" ${disabled(e.busy)}>${esc(e.prompt)}</textarea></label><div class="ai-inline-actions">${button('ai-plan-adjust', 'Ask ForMe', 'text-button', disabled(e.busy || !e.prompt.trim()))}${e.undo ? button('ai-plan-undo', 'Undo adjustment', 'text-button', disabled(e.busy)) : ''}</div>${e.notice ? `<p class="ai-modal-note" role="status">${esc(e.notice)}</p>` : ''}${e.busy ? `<div class="ai-revision-mask" role="status"><span class="ai-breath" aria-hidden="true"></span><strong>Updating your draft…</strong>${button('ai-plan-cancel-update', 'Cancel', 'text-button')}</div>` : ''}</div><p class="ai-modal-note">Sample plan only. No account or training record is changed.</p>`, `<div class="ai-editor-footer">${button('ai-plan-save', 'Save sample plan', 'button', disabled(e.busy || !e.plan.rows.length || Boolean(e.invalid)))}${button('ai-plan-close', 'Keep as draft', 'button secondary', disabled(e.busy))}</div>`);
  }
  function openPlan(message) { editor = { message, plan: clone(message.plan), prompt: '', busy: false, undo: null, notice: '', invalid: false }; editorHtml(); }
  function requestPlanChange() {
    const e = editor; if (!e || e.busy || !e.prompt.trim() || e.invalid) return;
    const ticket = ++editorEpoch, before = clone(e.plan); e.busy = true; editorHtml();
    editorTimer = setTimeout(() => {
      if (editor !== e || ticket !== editorEpoch) return;
      if (/calf/i.test(e.prompt)) {
        e.plan.rows.push({ id: uid(), name: 'Standing calf raise', sets: 2, reps: 12, load: 0, basis: 'bodyweight' });
        e.notice = 'Sample calf raises added to your latest draft. Review before saving.'; e.undo = before; e.plan.saved = false;
      } else if (/fewer|less|shorter|reduce/i.test(e.prompt)) {
        e.plan.rows = e.plan.rows.map(row => ({ ...row, sets: Math.max(1, row.sets - 1) }));
        e.notice = 'One set removed from each movement, with a minimum of one. Your other edits are kept.'; e.undo = before; e.plan.saved = false;
      } else e.notice = 'This preview supports “add calf raises” or “use fewer sets”. Your draft is unchanged.';
      e.busy = false; e.prompt = ''; editorHtml();
    }, 1700);
  }

  function handle(action, el) {
    if (!action.startsWith('ai-')) return false;
    const s = current(), id = el?.dataset?.id;
    switch (action) {
      case 'ai-voice': if(!s.busy&&!voice){voice={owner:active,phase:'recording',transcript:''};s.error='';render();} break;
      case 'ai-voice-stop': transcribeSample(); break;
      case 'ai-voice-cancel': cancelVoice();render(); break;
      case 'ai-voice-insert': insertTranscript(); break;
      case 'ai-photo': sources(); break;
      case 'ai-close': closeModal(); break;
      case 'ai-pick-camera': case 'ai-pick-file': closeModal(); document.getElementById(action === 'ai-pick-camera' ? 'ai-camera' : 'ai-file')?.click(); break;
      case 'ai-pick-sample': s.photo = { ...samplePhoto }; s.error = ''; if (!s.draft) s.draft = 'What can you tell me about this bowl?'; closeModal(); focus = true; render(); break;
      case 'ai-remove-photo': s.photo = null; s.error = ''; render(); break;
      case 'ai-remove-reference': s.reference = null; render(); break;
      case 'ai-starter-plan': s.draft = 'Help me plan a workout for today.'; focus = true; render(); break;
      case 'ai-send': send(); break;
      case 'ai-cancel': stopPending(); redraw(); break;
      case 'ai-retry': { const m = s.messages.find(row => row.id === id); if (m?.status) startReply(s, m); break; }
      case 'ai-edit-request': { const m = s.messages.find(row => row.id === id); if (m?.payload && !s.busy) { s.draft = m.payload.text; s.photo = m.payload.photo; s.reference = m.payload.reference; s.messages = s.messages.filter(row => row.id !== id && row.id !== m.userId); focus = true; redraw(); } break; }
      case 'ai-reference': { const m = s.messages.find(row => row.id === id); if (m?.photoAnswer) { s.reference = { id, text: m.text }; focus = true; render(); toast('Photo answer attached as text. Review your next message.'); } break; }
      case 'ai-history': history(); break;
      case 'ai-session': if (sessions.some(row => row.id === id)) { stopPending(); active = id; closeModal(); redraw(); } break;
      case 'ai-new': stopPending(); { const next = makeSession(); sessions.unshift(next); active = next.id; } closeModal(); focus = true; redraw(); break;
      case 'ai-delete': { const target = sessions.find(row => row.id === id); if (target) openModal('Delete this conversation?', `<p class="ai-modal-copy">“${esc(target.title)}” will be removed from this preview. You can undo until the next deletion or page reload.</p>`, `${button('ai-confirm-delete', 'Delete conversation', 'button ai-danger', `data-id="${id}"`)}${button('ai-history', 'Keep conversation', 'button secondary')}`); break; }
      case 'ai-confirm-delete': { const index = sessions.findIndex(row => row.id === id); if (index >= 0) { stopPending(); deleted = { session: sessions[index], index }; sessions.splice(index, 1); if (!sessions.length) sessions.push(makeSession()); if (active === id) active = sessions[0].id; closeModal(); redraw(); } break; }
      case 'ai-undo': if (deleted) { sessions.splice(Math.min(deleted.index, sessions.length), 0, deleted.session); active = deleted.session.id; deleted = null; redraw(); } break;
      case 'ai-demo-error': s.failNext = !s.failNext; toast(s.failNext ? 'The next sample reply will show a recoverable error.' : 'The next sample reply will succeed.'); break;
      case 'ai-plan-open': { const m = s.messages.find(row => row.id === id); if (m?.plan) openPlan(m); break; }
      case 'ai-plan-add': if (editor && !editor.busy && !editor.invalid) { editor.plan.rows.push({ id: uid(), name: 'Standing calf raise', sets: 2, reps: 12, load: 0, basis: 'bodyweight' }); editor.plan.saved = false; editorHtml(); } break;
      case 'ai-plan-remove': if (editor && !editor.busy && !editor.invalid) { editor.plan.rows = editor.plan.rows.filter(row => row.id !== id); editor.plan.saved = false; editorHtml(); } break;
      case 'ai-plan-adjust': requestPlanChange(); break;
      case 'ai-plan-cancel-update': clearTimeout(editorTimer); editorEpoch++; if (editor) { editor.busy = false; editor.notice = 'Adjustment cancelled. Your edits are kept.'; editorHtml(); } break;
      case 'ai-plan-undo': if (editor?.undo && !editor.busy) { editor.plan = editor.undo; editor.undo = null; editor.notice = 'Previous draft restored.'; editorHtml(); } break;
      case 'ai-plan-save': if (editor && !editor.busy && !editor.invalid && editor.plan.rows.length) { editor.message.plan = { ...clone(editor.plan), saved: true }; editor = null; closeModal(); redraw(); toast('Sample plan saved in this conversation only.'); } break;
      case 'ai-plan-close': if (editor && !editor.busy) { editor.message.plan = clone(editor.plan); editor = null; closeModal(); render(); } break;
      default: return false;
    }
    return true;
  }

  async function pickFile(file) {
    const s = current(); if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { s.error = 'Choose a JPG, PNG or WebP photo.'; render(); return; }
    if (file.size > 10 * 1024 * 1024) { s.error = 'This photo is over 10 MB. Choose a smaller image.'; render(); return; }
    const url = URL.createObjectURL(file), ticket = s.id;
    const valid = await new Promise(resolve => { const img = new Image(); const timeout = setTimeout(() => resolve(false), 5000); img.onload = () => { clearTimeout(timeout); resolve(img.naturalWidth > 0); }; img.onerror = () => { clearTimeout(timeout); resolve(false); }; img.src = url; });
    if (!valid || !sessions.includes(s) || active !== ticket) { URL.revokeObjectURL(url); if (!valid && active === ticket) { s.error = 'This image could not be opened. Choose another photo.'; render(); } return; }
    s.photo = { url, name: file.name, sample: false }; s.error = ''; focus = true; render();
  }
  const pickedFiles = new WeakSet();
  function input(event) {
    const el = event.target, kind = el?.dataset?.aiInput; if (!kind) return false;
    // A render can detach the focused editor before its trailing change event fires.
    // Ignore that obsolete event instead of restoring a draft which was just sent.
    if (el.isConnected === false) return true;
    if (kind === 'file') { const file = el.files?.[0]; if (file && !pickedFiles.has(file)) { pickedFiles.add(file); void pickFile(file); } return true; }
    if (kind === 'transcript' && voice) { voice.transcript=el.value; return true; }
    if (kind === 'draft') { current().draft = el.value; const sendButton = document.querySelector('[data-action="ai-send"]'); if (sendButton) sendButton.disabled = current().busy || !el.value.trim(); resizeInput(el); return true; }
    if (kind === 'adjustment' && editor) { editor.prompt = el.value; const ask = document.querySelector('[data-action="ai-plan-adjust"]'); if (ask) ask.disabled = editor.busy || !el.value.trim() || editor.invalid; return true; }
    if (editor && ['sets', 'reps', 'load'].includes(kind)) { const row = editor.plan.rows.find(r => r.id === el.dataset.id); if (row) { const value = Number(el.value), max = kind === 'load' ? 200 : kind === 'sets' ? 10 : 50, valid = el.value !== '' && Number.isFinite(value) && value >= (kind === 'load' ? 0 : 1) && value <= max && (kind === 'load' ? Number.isInteger(value * 2) : Number.isInteger(value)); el.setCustomValidity(valid ? '' : `Enter ${kind === 'load' ? '0–200 in 0.5 kg steps' : `a whole number from 1 to ${max}`}.`); el.setAttribute('aria-invalid', String(!valid)); if (valid && row[kind] !== value) { row[kind] = value; editor.plan.saved = false; } editor.invalid = Boolean(document.querySelector('.ai-plan-editor input:invalid')); const save = document.querySelector('[data-action="ai-plan-save"]'); if (save) save.disabled = editor.busy || editor.invalid || !editor.plan.rows.length; for (const control of document.querySelectorAll('[data-action="ai-plan-add"], [data-action="ai-plan-remove"], [data-action="ai-plan-adjust"]')) control.disabled = editor.busy || editor.invalid || (control.dataset.action === 'ai-plan-adjust' && !editor.prompt.trim()); const warning = document.getElementById('ai-plan-validation'); if (warning) { warning.hidden = !editor.invalid; warning.textContent = 'Check the highlighted number: sets 1–10, reps 1–50, stack weight 0–200 kg in 0.5 kg steps.'; } } return true; }
    return false;
  }
  function resizeInput(el) { el.style.height = 'auto'; el.style.height = `${Math.min(104, Math.max(40, el.scrollHeight))}px`; }
  function afterRender() {
    const field = document.getElementById('ai-message');
    if (field) { resizeInput(field); field.onkeydown = event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); send(); } }; }
    for (const id of ['ai-file', 'ai-camera']) { const el = document.getElementById(id); if (el) el.onchange = input; }
    if (focus && field) { focus = false; field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); }
    if (scroll) { scroll = false; const content = document.querySelector('.ai-module')?.closest('.content'); if (content) content.scrollTop = content.scrollHeight; }
    if (showHistory && field) { showHistory = false; history(); }
  }
  function init(mode = 'welcome') {
    if (mode === 'attached') { const s = current(); s.photo = { ...samplePhoto }; s.draft = 'What can you tell me about this bowl?'; }
    if (mode === 'history') showHistory = true;
    if (mode === 'error') { const s = current(); s.photo = { ...samplePhoto }; s.draft = 'What can you tell me about this bowl?'; s.failNext = true; }
  }
  return { html, composer, handle, input, afterRender, init, leave: cancelVoice };
}
