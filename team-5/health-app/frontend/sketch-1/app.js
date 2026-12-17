"use strict";

(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const focusLabels = { strength: "Build strength", balanced: "A bit of everything", mobility: "Make room to move" };
  const baseline = {
    duration: 45, focus: "strength", approach: "usual", rest: false, source: "Sample baseline",
    steps: [
      { title: "Settle in & warm up", detail: "Sample preparation block", minutes: 5 },
      { title: "Squat pattern", detail: "Sample strength block", minutes: 12 },
      { title: "Row pattern", detail: "Sample strength block", minutes: 12 },
      { title: "Press pattern", detail: "Sample strength block", minutes: 10 },
      { title: "Wrap up", detail: "Sample wind-down block", minutes: 6 }
    ]
  };
  let active = clone(baseline);
  let proposal = null;
  let history = [];
  let events = [];
  let scenario = 1;
  let nextDecisionId = 1;
  let pendingDecision = null;
  let outcomeRecorded = false;
  let sampleLog = [];
  let startedAt = performance.now();

  function readContext() {
    return { focus: $("#goal").value, time: Number($("input[name='time']:checked").value), approach: $("#energy").value };
  }

  function record(type, details = {}) {
    events.push({ type, elapsedMs: Math.round(performance.now() - startedAt), scenario, context: readContext(), ...clone(details) });
    $("#event-count").textContent = `${events.length} event${events.length === 1 ? "" : "s"} in this tab`;
  }

  function announce(message) {
    $("#live-status").textContent = message;
  }

  function focusHeading(selector) {
    $(selector).focus({ preventScroll: true });
    $(selector).scrollIntoView({ block: "nearest", behavior: "auto" });
  }

  function describe(plan) {
    return plan.rest ? "Rest day" : `${plan.duration} minutes · ${focusLabels[plan.focus]}`;
  }

  function stepsMarkup(plan) {
    return `<ol class="plan-steps">${plan.steps.map((step, index) => `<li><span class="step-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span><span class="step-description"><strong>${step.title}</strong><small>${step.detail}</small></span><span class="step-duration">${step.minutes} min</span></li>`).join("")}</ol>`;
  }

  function renderActive() {
    $("#active-source").textContent = active.source;
    $("#active-plan").innerHTML = active.rest
      ? '<p class="plan-duration">Rest</p><h3 class="plan-focus">A choice that counts.</h3><p class="rest-explainer">There is no workout on this sample plan today. Your next day can start fresh, without a catch-up target.</p>'
      : `<p class="plan-duration">${active.duration}<span>minutes</span></p><h3 class="plan-focus">${focusLabels[active.focus]}</h3>${stepsMarkup(active)}`;
    $("#undo").disabled = history.length === 0;
    $("#active-caption").textContent = active.source === "Sample baseline"
      ? "This is the plan you have now. A preview will not change it."
      : "This is your active sample plan. You can undo the last plan change.";
  }

  // Deliberately deterministic fixtures. No model, training data, or health inference.
  function makeProposal(context, overrides = null) {
    const duration = overrides ? overrides.duration : context.time;
    const focus = overrides ? overrides.focus : context.focus;
    const gentle = context.approach === "gentle";
    const blocks = {
      strength: ["Squat pattern", "Row pattern", "Press pattern", "Carry pattern"],
      balanced: ["Walk or cycle", "Strength circuit", "Mobility flow", "Easy movement"],
      mobility: ["Easy range of motion", "Mobility flow", "Unhurried stretch", "Easy movement"]
    }[focus];
    const count = duration <= 20 ? 2 : duration >= 60 ? 4 : 3;
    const bookend = duration <= 20 ? 3 : 5;
    const pauseMinutes = gentle ? (duration <= 20 ? 2 : 4) : 0;
    const blockTotal = duration - bookend * 2 - pauseMinutes;
    const perBlock = Math.floor(blockTotal / count);
    const remainder = blockTotal % count;
    const steps = [
      { title: "Settle in & warm up", detail: "Sample preparation block", minutes: bookend },
      ...blocks.slice(0, count).map((title, index) => ({ title, detail: gentle ? "Gentle sample block · breaks included" : "Sample activity block · breaks included", minutes: perBlock + (index < remainder ? 1 : 0) })),
      ...(gentle ? [{ title: "An unhurried pause", detail: "Extra pause from the gentle preference", minutes: pauseMinutes }] : []),
      { title: "Wrap up", detail: "Sample wind-down block", minutes: bookend }
    ];
    const reasons = [];
    if (overrides) {
      reasons.push(`You edited the preview to ${duration} minutes and “${focusLabels[focus]}.” Your available-time input is still ${context.time} minutes.`);
      if (duration > context.time) reasons.push(`Time mismatch: this preview exceeds your available time by ${duration - context.time} minutes. You can edit it again or choose another option.`);
    } else {
      reasons.push(`You have ${context.time} minutes. This sample allocates ${bookend} minutes each to setup and wrap-up, with ${count} activity blocks sharing ${blockTotal} minutes${gentle ? ` and an extra ${pauseMinutes}-minute pause` : ""}.`);
    }
    reasons.push(`“${focusLabels[focus]}” selects the ${focus === "strength" ? "strength-pattern" : focus === "balanced" ? "mixed-activity" : "mobility"} sample blocks. ${duration <= 20 ? "The shorter version leaves out later activity blocks." : "The longer version keeps more time for activity blocks."}`);
    reasons.push(gentle
      ? `You chose “Keep it gentle.” This version reserves ${pauseMinutes} minutes for an extra pause, reducing time in activity blocks. The sketch does not calculate loads, intensity, or medical suitability.`
      : "You chose “Usual pace.” Activity blocks keep the standard sample labels with breaks included; no intensity or load is prescribed.");
    return { duration, focus, approach: context.approach, rest: false, steps, reasons, inputContext: clone(context), manuallyEdited: Boolean(overrides), source: overrides ? "Edited & chosen" : "Chosen preview" };
  }

  function compareCell(label, plan, after = false) {
    return `<div class="compare-cell${after ? " after" : ""}"><span class="small-label">${label}</span><div class="compare-time">${plan.rest ? "Rest" : `${plan.duration} min`}</div><div class="compare-focus">${plan.rest ? "No workout planned" : focusLabels[plan.focus]}</div></div>`;
  }

  function renderProposal() {
    $("#proposal-empty").hidden = Boolean(proposal);
    $("#proposal-content").hidden = !proposal;
    if (!proposal) return;
    $("#comparison").innerHTML = `${compareCell("ACTIVE NOW", active)}<span class="compare-arrow" aria-hidden="true">→</span>${compareCell("PROPOSED", proposal, true)}`;
    $("#proposal-reasons").replaceChildren(...proposal.reasons.map((reason) => {
      const item = document.createElement("li");
      item.textContent = reason;
      return item;
    }));
    $("#proposal-steps").innerHTML = `<h3>Inside this sample plan</h3>${stepsMarkup(proposal)}`;
    $("#edit-time").value = String(proposal.duration);
    $("#edit-focus").value = proposal.focus;
    $("#apply").disabled = false;
    $("#edit-status").textContent = "";
  }

  function editorHasPendingChanges() {
    return proposal && (Number($("#edit-time").value) !== proposal.duration || $("#edit-focus").value !== proposal.focus);
  }

  function syncPendingEditor() {
    const pending = Boolean(editorHasPendingChanges());
    $("#apply").disabled = pending;
    $("#edit-status").textContent = pending ? "You have unapplied edits. Select Update preview before using this plan." : "";
    announce(pending ? $("#edit-status").textContent : "Editor matches the preview. You can use this plan.");
  }

  $("#edit-time").addEventListener("change", syncPendingEditor);
  $("#edit-focus").addEventListener("change", syncPendingEditor);

  function clearProposal(message = "") {
    proposal = null;
    renderProposal();
    $("#decision-message").hidden = !message;
    $("#decision-message").textContent = message;
    $("#edit-details").open = false;
  }

  function enableOutcome() {
    outcomeRecorded = false;
    $$("[data-outcome]").forEach((button) => { button.disabled = false; });
    $("#outcome-message").textContent = "Both are useful information. Start again when it works for you.";
  }

  function openReflection(action, message, detail = {}) {
    pendingDecision = { id: nextDecisionId++, action, plan: clone(active), ...clone(detail) };
    record("decision", pendingDecision);
    $("#feedback-section").hidden = false;
    $("#feedback-form").reset();
    $("#feedback-form").querySelectorAll("input").forEach((input) => { input.disabled = false; });
    $("#save-feedback").disabled = false;
    $("#feedback-message").textContent = "";
    $("#feedback-decision").textContent = message;
    focusHeading("#feedback-heading");
    announce(message);
  }

  $("#context-form").addEventListener("change", () => {
    record("context_changed");
    const hadProposal = Boolean(proposal);
    clearProposal(hadProposal ? "Your inputs changed. Preview again to see a new proposal. Your active plan is unchanged." : "");
    announce("Inputs updated. Your active plan is unchanged.");
  });

  $("#context-form").addEventListener("submit", (event) => {
    event.preventDefault();
    proposal = makeProposal(readContext());
    record("proposal_previewed", { activePlan: active, proposal });
    $("#decision-message").hidden = true;
    renderProposal();
    focusHeading("#proposal-heading");
    announce(`Preview ready: ${describe(proposal)}. Your active plan is unchanged.`);
  });

  $("#update-preview").addEventListener("click", () => {
    if (!proposal) return;
    const previousProposal = clone(proposal);
    proposal = makeProposal(proposal.inputContext, { duration: Number($("#edit-time").value), focus: $("#edit-focus").value });
    record("proposal_edited", { previousProposal, proposal });
    renderProposal();
    announce(`Preview edited: ${describe(proposal)}. Your active plan is unchanged.`);
  });

  $("#apply").addEventListener("click", () => {
    if (!proposal || editorHasPendingChanges()) return;
    const chosenProposal = clone(proposal);
    history.push(clone(active));
    active = clone(proposal);
    renderActive();
    clearProposal("Your chosen plan is active. You can undo this change.");
    openReflection(chosenProposal.manuallyEdited ? "apply_edited" : "apply", `You chose ${describe(active)}.`, { proposal: chosenProposal });
  });

  $("#keep-current").addEventListener("click", () => {
    if (!proposal) return;
    const rejectedProposal = clone(proposal);
    clearProposal("You kept your current plan. Nothing changed.");
    openReflection("keep_current", `You kept ${describe(active)}.`, { rejectedProposal });
  });

  $("#choose-rest").addEventListener("click", () => {
    const discardedProposal = proposal ? clone(proposal) : null;
    if (!active.rest) history.push(clone(active));
    active = { duration: 0, focus: null, approach: null, rest: true, steps: [], source: "Rest chosen" };
    clearProposal("Rest is your active choice today. Undo brings your previous plan back.");
    renderActive();
    openReflection("rest", "You chose rest for this sample day.", { discardedProposal });
  });

  $("#undo").addEventListener("click", () => {
    if (!history.length) return;
    const previousPlan = clone(active);
    active = history.pop();
    record("plan_change_undone", { previousPlan, restoredPlan: active });
    clearProposal("Your previous active plan has been restored.");
    renderActive();
    openReflection("undo", `You restored ${describe(active)}.`);
  });

  $$("[data-rating]").forEach((container) => {
    const name = container.dataset.rating;
    container.innerHTML = [1, 2, 3, 4, 5].map((value) => `<label><input type="radio" name="${name}" value="${value}" required aria-label="${value} out of 5"><span aria-hidden="true">${value}</span></label>`).join("");
  });

  $("#feedback-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!pendingDecision || $("#save-feedback").disabled) return;
    const form = new FormData(event.currentTarget);
    record("reflection_saved", {
      decisionId: pendingDecision.id, action: pendingDecision.action, chosenPlan: pendingDecision.plan,
      confidence: Number(form.get("confidence")), fit: Number(form.get("fit")), reasons: form.getAll("reason")
    });
    $("#feedback-form").querySelectorAll("input").forEach((input) => { input.disabled = true; });
    $("#save-feedback").disabled = true;
    $("#feedback-message").textContent = "Saved in this tab. A mismatch is useful feedback, too.";
  });

  $("#nutrition-toggle").addEventListener("change", (event) => {
    $("#nutrition-content").hidden = !event.target.checked;
    record("nutrition_visibility_changed", { visible: event.target.checked });
  });

  $$("[data-nutrition]").forEach((button) => {
    button.addEventListener("click", () => {
      record("nutrition_reaction", { reaction: button.dataset.nutrition });
      $("#nutrition-message").textContent = button.dataset.nutrition === "helps" ? "Recorded: this reminder helps." : "Recorded: this reminder adds work.";
      $$("[data-nutrition]").forEach((item) => { item.setAttribute("aria-pressed", String(item === button)); });
    });
    button.setAttribute("aria-pressed", "false");
  });

  $$("[data-outcome]").forEach((button) => button.addEventListener("click", () => {
    if (outcomeRecorded) return;
    const outcome = button.dataset.outcome;
    const entry = { scenario, outcome, samplePlan: clone(active), simulated: true };
    sampleLog.push(entry);
    record("sample_outcome_logged", entry);
    const item = document.createElement("li");
    item.textContent = `Sample day ${scenario} · ${outcome} · ${describe(active)} (simulated)`;
    $("#sample-log").prepend(item);
    outcomeRecorded = true;
    $$("[data-outcome]").forEach((item) => { item.disabled = true; });
    $("#outcome-message").textContent = outcome === "completed"
      ? "Sample completion recorded. You can try a fresh day whenever you like."
      : "Sample skip recorded. No streak to lose and no catch-up target. A fresh day is available.";
    announce($("#outcome-message").textContent);
  }));

  function freshDay() {
    active = clone(baseline);
    history = [];
    pendingDecision = null;
    $("#context-form").reset();
    $("#feedback-form").reset();
    $("#feedback-section").hidden = true;
    $("#nutrition-toggle").checked = false;
    $("#nutrition-content").hidden = true;
    $("#nutrition-message").textContent = "";
    $$("[data-nutrition]").forEach((button) => { button.setAttribute("aria-pressed", "false"); });
    $("#scenario-number").textContent = `SCENARIO ${String(scenario).padStart(2, "0")}`;
    clearProposal();
    renderActive();
    enableOutcome();
  }

  $("#next-session").addEventListener("click", () => {
    scenario += 1;
    freshDay();
    record("next_sample_day_started", { baselinePlan: active });
    $("#goal").focus();
    announce("Fresh sample day started with the original 45-minute baseline. Previous sample events remain in this tab.");
  });

  $("#export").addEventListener("click", () => {
    record("export_requested");
    const payload = {
      schemaVersion: "gym-buddy-sketch-1.v1", prototype: true, syntheticPlans: true,
      timing: "Milliseconds since page load or reset. Interaction time only; not time saved or workout duration.",
      limits: "Choices and ratings during a synthetic prototype session. Cannot establish real adherence, health outcomes, causal benefit, or the north-star metric.",
      events, simulatedOutcomes: sampleLog
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gym-buddy-sketch-1-session.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce("Session JSON export requested. Check your browser downloads.");
  });

  $("#reset").addEventListener("click", () => {
    events = [];
    sampleLog = [];
    scenario = 1;
    nextDecisionId = 1;
    startedAt = performance.now();
    freshDay();
    $("#sample-log").replaceChildren();
    $("#event-count").textContent = "0 events in this tab";
    $("#goal").focus();
    announce("Session reset. All recorded choices, ratings, and sample logs were cleared from this tab.");
  });

  renderActive();
})();
