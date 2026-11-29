/*! Wedding Berries - Developed by Raisur Rahman Maruf - IT - All rights reserved - ref:628808fc3323c32cbb9e2563 */
/* Contact form behaviour: validation, spam traps and delivery.
   Delivery methods (set in the Control Panel): "script" = Google Apps Script (sheet + email), "whatsapp", "email".
   "script" posts JSON as text/plain (no CORS pre-flight) and reads {success, message} back.
   Debug mode (Control Panel switch, or ?debug=1 in the address) prints a step-by-step log under the form. It never prints what the visitor typed. */
(function () {
  "use strict";
  var form = document.querySelector("[data-wbform]");
  if (!form) return;
  var statusEl = form.querySelector(".wbform__status");
  var btn = form.querySelector("button[type=submit]");
  var btnText = btn.textContent;
  var done = document.querySelector(".wbform__done");
  var again = document.querySelector("[data-wbform-again]");
  var method = form.getAttribute("data-method");
  var scriptUrl = form.getAttribute("data-script");
  var wa = form.getAttribute("data-wa");
  var mail = form.getAttribute("data-mail");
  var phone = form.getAttribute("data-phone");
  var panelStyle = form.getAttribute("data-style") === "panel" && !!done;
  var DEBUG = form.hasAttribute("data-debug") || /[?&]debug=1/.test(location.search);
  var started = Date.now(), busy = false, dbg = null;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /* ---------- debug log ---------- */
  if (DEBUG) {
    dbg = document.createElement("pre");
    dbg.className = "wbform__debug"; dbg.setAttribute("aria-label", "Form debug log");
    form.appendChild(dbg);
    log("Debug mode is ON. Method: " + method + (method === "script" ? ". Endpoint: " + (scriptUrl ? hostOf(scriptUrl) : "NOT SET") : "") + ". Visitor input is never shown here.");
  }
  function hostOf(u) { try { return new URL(u).host + new URL(u).pathname.replace(/(.{8}).*(.{6})$/, "$1...$2"); } catch (e) { return "(invalid link)"; } }
  function log(msg) {
    if (!dbg) return;
    var t = ((Date.now() - started) / 1000).toFixed(1).padStart(5, " ");
    dbg.textContent += (dbg.textContent ? "\n" : "") + "[" + t + "s] " + msg;
  }
  function hint(reason) {
    if (/Failed to fetch|NetworkError|Load failed/i.test(reason)) return "Likely cause: the Apps Script link is wrong, or the deployment's access is not set to 'Anyone', or the browser/network blocked the request.";
    if (/not found: doPost|doPost/i.test(reason)) return "Likely cause: the deployed script is an OLD version without doPost. Deploy > Manage deployments > pencil > New version > Deploy.";
    if (/did not answer with JSON|<html|accounts\.google|sign in/i.test(reason)) return "Likely cause: Google returned a web page instead of the script's answer. Check that the link ends with /exec and that 'Who has access' is 'Anyone'.";
    if (/abort/i.test(reason)) return "Likely cause: no answer within 30 seconds (slow network or the script is stuck).";
    return "";
  }

  /* ---------- fields ---------- */
  function controls() {
    return Array.prototype.slice.call(form.elements).filter(function (c) { return c.name && c.name !== "website" && c.type !== "submit" && c.type !== "button"; });
  }
  function setErr(c, msg) {
    var box = document.getElementById(c.id + "-err");
    if (box) box.textContent = msg || "";
    c.setAttribute("aria-invalid", msg ? "true" : "false");
    var wrap = c.closest(".wbfield"); if (wrap) wrap.classList.toggle("has-error", !!msg);
  }
  function validate() {
    var first = null;
    controls().forEach(function (c) {
      var isBox = c.type === "checkbox", v = isBox ? c.checked : c.value.trim(), msg = "";
      if (c.required && (isBox ? !c.checked : !v)) msg = isBox ? "Please tick this box to continue." : "This field is required.";
      else if (v && c.type === "email" && !EMAIL.test(v)) msg = "Please enter a valid email address.";
      else if (v && c.type === "tel" && (!/^[0-9+()\s.-]+$/.test(v) || v.replace(/\D/g, "").length < 6)) msg = "Please enter a valid phone number.";
      setErr(c, msg);
      if (msg && !first) first = c;
    });
    return first;
  }
  controls().forEach(function (c) {
    c.addEventListener(c.type === "checkbox" || c.tagName === "SELECT" ? "change" : "input", function () { if (c.getAttribute("aria-invalid") === "true") setErr(c, ""); });
  });
  function pairs() {
    var out = [];
    controls().forEach(function (c) {
      if (c.type === "checkbox") { if (c.checked) out.push([c.name, c.value]); return; }
      var v = c.value.trim(); if (v) out.push([c.name, v]);
    });
    return out;
  }
  function asText(p) { return p.map(function (x) { return x[0] + ": " + x[1]; }).join("\n"); }

  /* ---------- status ---------- */
  function show(msg, kind) {
    statusEl.textContent = ""; statusEl.className = "wbform__status" + (kind ? " is-" + kind : "");
    if (msg) statusEl.appendChild(document.createTextNode(msg));
  }
  function addLink(href, text, newTab) {
    var a = document.createElement("a"); a.href = href; a.textContent = text;
    if (newTab) { a.target = "_blank"; a.rel = "noopener"; }
    statusEl.appendChild(a);
  }
  function contactLinks(withWhatsapp) {
    var any = false;
    statusEl.appendChild(document.createTextNode(" "));
    if (mail) { statusEl.appendChild(document.createTextNode("Email ")); addLink("mailto:" + mail, mail); any = true; }
    if (phone) { statusEl.appendChild(document.createTextNode((any ? " or call " : "Call "))); addLink("tel:" + phone.replace(/[^\d+]/g, ""), phone); any = true; }
    if (withWhatsapp && wa) { statusEl.appendChild(document.createTextNode(any ? " or " : "")); addLink("https://wa.me/" + wa + "?text=" + encodeURIComponent(asText(pairs())), "message us on WhatsApp", true); }
  }
  function setBusy(b) { busy = b; btn.disabled = b; btn.textContent = b ? form.getAttribute("data-sending") : btnText; form.setAttribute("aria-busy", b ? "true" : "false"); }
  function fail(msg, opts) {
    opts = opts || {};
    setBusy(false); show(msg, "error");
    if (opts.contact) contactLinks(form.getAttribute("data-fallback") === "1");
    if (opts.reason) {
      log("FAILED: " + opts.reason); var h = hint(opts.reason); if (h) log(h);
      if (DEBUG) { var s = document.createElement("small"); s.className = "wbform__why"; s.textContent = "Debug: " + opts.reason + (h ? " (" + h + ")" : ""); statusEl.appendChild(document.createElement("br")); statusEl.appendChild(s); }
    }
    if (statusEl.scrollIntoView) statusEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function finish(note) {
    setBusy(false);
    log("SUCCESS: message delivered.");
    if (typeof window.gtag === "function") { try { window.gtag("event", "generate_lead", { method: method }); } catch (e) { /* ignore */ } }
    if (panelStyle) {
      if (note) { done.querySelector("h3").textContent = note[0]; done.querySelector("p").textContent = note[1]; }
      show(""); form.hidden = true; done.hidden = false; done.focus();
    } else {
      show(note ? note[1] : form.getAttribute("data-success"), "ok");
    }
    form.reset(); controls().forEach(function (c) { setErr(c, ""); });
    started = Date.now() - 2000;
  }

  /* ---------- delivery ---------- */
  function sendScript(data) {
    if (!scriptUrl) { log("No Apps Script link is set."); fail("The enquiry form is not connected yet. Please contact us directly.", { contact: true, reason: "No link set in the Control Panel (Site > Contact form)." }); return; }
    var body = {}; data.forEach(function (x) { body[x[0]] = x[1]; });
    body._page = location.href; body._ms = Date.now() - started;
    log("Form validated (" + data.length + " fields). Sending to Google...");
    var t0 = Date.now(), ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 30000);
    fetch(scriptUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        log("HTTP " + r.status + " received after " + (Date.now() - t0) + " ms.");
        return r.text().then(function (txt) {
          clearTimeout(timer);
          var res = null;
          try { res = JSON.parse(txt); } catch (err) {
            var plain = txt.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
            fail(form.getAttribute("data-error"), { contact: true, reason: "The server did not answer with JSON (HTTP " + r.status + "): " + plain });
            return;
          }
          log("Server answered: success=" + String(res && res.success) + (res && res.message ? ", message=\"" + String(res.message).slice(0, 120) + "\"" : ""));
          if (res && res.success === true) finish();
          else if (res && res.success === false) fail(res.message || form.getAttribute("data-error"), { reason: "The server refused the message: " + (res.message || "no reason given") });
          else fail(form.getAttribute("data-error"), { contact: true, reason: "Unexpected answer: " + txt.slice(0, 160) });
        });
      })
      .catch(function (err) { clearTimeout(timer); fail(form.getAttribute("data-error"), { contact: true, reason: "Request failed - " + (err && err.name) + ": " + (err && err.message) }); });
  }
  function sendWhatsapp(data) {
    if (!wa) { fail("A WhatsApp number has not been set up for this form yet.", { reason: "No phone/WhatsApp number in Site > Contact info." }); return; }
    var url = "https://wa.me/" + wa + "?text=" + encodeURIComponent("New enquiry\n" + asText(data));
    log("Opening WhatsApp (wa.me/" + wa + ").");
    var w = window.open(url, "_blank");          // (not "noopener": that makes window.open always return null)
    if (w) { try { w.opener = null; } catch (x) { /* ignore */ } } else { location.href = url; }   // popup blocked: open in this tab
    finish(["One more step", "WhatsApp has opened with your message. Please press Send there to complete your enquiry."]);
  }
  function sendEmail(data) {
    if (!mail) { fail("An email address has not been set up for this form yet.", { reason: "No email in Site > Contact info." }); return; }
    log("Opening the visitor's email app for " + mail + ".");
    location.href = "mailto:" + mail + "?subject=" + encodeURIComponent("Website enquiry") + "&body=" + encodeURIComponent(asText(data));
    finish(["One more step", "Your email app has opened with your message. Please press Send there to complete your enquiry."]);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    show("");
    var bad = validate();
    if (bad) { log("Validation stopped the send: a required field is empty or invalid."); show("Please check the highlighted fields.", "error"); bad.focus(); return; }
    var trap = form.querySelector("input[name=website]");
    if (trap && trap.value) { log("Honeypot field was filled: treated as a bot (nothing sent)."); finish(); return; }   // bot: pretend it worked
    if (Date.now() - started < 1500) { log("Submitted in under 1.5 s: held back once."); show("Please check your details and press the button once more.", "error"); return; }
    var data = pairs();
    setBusy(true);
    if (method === "whatsapp") sendWhatsapp(data);
    else if (method === "email") sendEmail(data);
    else sendScript(data);
  });
  if (again) again.addEventListener("click", function () { done.hidden = true; form.hidden = false; started = Date.now() - 2000; show(""); var f1 = controls()[0]; if (f1) f1.focus(); });
})();
