"use strict";
const $ = (id) => document.getElementById(id);
let csrf = "";
let busy = false;
let ready = false;
const fields = ["goal", "experience", "minutes", "equipment", "food"];
function feedback(text, error = false) { $("feedback").textContent = text; $("feedback").classList.toggle("error", error); }
async function api(path, data) {
  const options = data === undefined ? {} : {method: "POST", headers: {"Content-Type": "application/json", "X-CSRF-Token": csrf}, body: JSON.stringify(data)};
  const response = await fetch(path, {...options, credentials: "same-origin"});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request failed. Please try again.");
  return result;
}
async function account() {
  try {
    const result = await api("/api/account");
    ready = result.ready;
    $("status-dot").className = "dot" + (ready ? " ready" : "");
    $("account-status").textContent = ready ? "ChatGPT signed in" : "Connect your ChatGPT account";
    $("account-detail").textContent = ready ? "Send a message to test live AI · uses your Codex allowance." : "Official sign-in opens separately. No password is entered here.";
    $("connect").hidden = ready;
    $("recheck").hidden = ready;
    if (ready) $("auth-link").hidden = true;
  } catch (error) {
    ready = false;
    $("status-dot").className = "dot error";
    $("account-status").textContent = "Connection needs attention";
    $("account-detail").textContent = error.message;
    $("recheck").hidden = false;
  }
}
function addMessage(role, text) {
  const article = document.createElement("article");
  article.className = "bubble " + (role === "user" ? "user" : "coach reply");
  if (role !== "user") { const avatar = document.createElement("span"); avatar.className = "avatar"; avatar.textContent = "gb"; article.append(avatar); }
  const content = document.createElement("div");
  if (role !== "user") { const speaker = document.createElement("span"); speaker.className = "speaker"; speaker.textContent = "GYM BUDDY · LIVE AI"; content.append(speaker); const tag = document.createElement("span"); tag.className = "draft-tag"; tag.textContent = "FOR YOUR REVIEW"; content.append(tag); }
  const paragraph = document.createElement("p");
  paragraph.textContent = text; // Model output is text, never executable HTML.
  content.append(paragraph); article.append(content); $("chat").append(article);
  article.scrollIntoView({block: "nearest"});
}
function setBusy(value) { busy = value; $("send").disabled = value; $("reset").disabled = value; $("send").textContent = value ? "Thinking…" : "Send ↗"; }
$("connect").addEventListener("click", async () => {
  try {
    const result = await api("/api/login", {});
    if (result.ready) { await account(); return; }
    $("auth-link").href = result.authUrl;
    $("auth-link").hidden = false;
    $("recheck").hidden = false;
    feedback("Open the official sign-in link, finish there, then select Recheck.");
  } catch (error) { feedback(error.message, true); }
});
$("recheck").addEventListener("click", account);
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => { $("message").value = button.dataset.prompt; $("message").focus(); }));
$("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  if (!ready) { feedback("Connect your account or recheck the connection before sending.", true); return; }
  const message = $("message").value.trim();
  if (!message) return;
  const context = Object.fromEntries(fields.map((key) => [key, $(key).value.trim()]));
  addMessage("user", message); $("message").value = ""; setBusy(true);
  feedback("Your coach is thinking. A reply can take up to two minutes.");
  try { const result = await api("/api/chat", {message, context}); addMessage("assistant", result.reply); $("account-status").textContent = "Real AI replied"; $("account-detail").textContent = "Live response verified · uses your Codex allowance."; feedback("Review the assumptions. Ask for an edit if something does not fit."); }
  catch (error) { feedback(error.message + " Your message is restored below; you can edit and retry.", true); $("message").value = message; }
  finally { setBusy(false); }
});
$("reset").addEventListener("click", async () => {
  if (busy) return;
  try { await api("/api/reset", {}); $("chat").querySelectorAll("article:not(.intro-message)").forEach((node) => node.remove()); feedback("New conversation started. Your starting-point fields are kept on this page."); }
  catch (error) { feedback(error.message, true); }
});
(async () => { try { csrf = (await api("/api/session")).csrf; await api("/api/reset", {}); await account(); } catch (error) { feedback(error.message, true); } })();
