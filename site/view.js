// Gatehouse page: loads the directory, draws the board, the boarding passes (passports)
// and the views, and wires the page's own forms and buttons to the page object in app.js.
// All text goes in through textContent.

import { Gatehouse } from "./app.js";

const VERDICT_LABEL = { pass: "Passes", warn: "Passes, with notes", fail: "Not loadable", blocked: "Blocked" };
const STATUS_LABEL = { pass: "Pass", warn: "Note", fail: "Fail", skip: "Not tested" };
const VIEWS = ["board", "directory", "check", "gate", "assistant", "builders"];
// A site whose files changed within this many days is held in the signal colour.
const CHANGED_DAYS = 7;
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Make an element.
 *
 * :param tag: The tag name, with optional classes as "tag.class1.class2".
 * :param attrs: Attributes; "text" sets textContent.
 * :param children: Child nodes or strings.
 * :return: The element.
 */
export function el(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name);
  if (classes.length) {
    node.className = classes.join(" ");
  }
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * Draw a small status icon: a tick, a note mark, a cross or a dash.
 *
 * :param status: pass, warn, fail or skip.
 * :param label: The accessible name.
 * :return: An svg element.
 */
function icon(status, label) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", `icon icon-${status}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  const paths = {
    pass: "M3.5 8.5l3 3 6-7",
    warn: "M8 3.5v5.5M8 12v.5",
    fail: "M4.5 4.5l7 7M11.5 4.5l-7 7",
    skip: "M4 8h8",
  }[status] || "M4 8h8";
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", paths);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/**
 * Format an ISO time for people.
 */
function when(iso) {
  if (!iso) return "never";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function shortPrint(fingerprint) {
  const hex = String(fingerprint || "").replace(/^sha256:/, "");
  return hex ? `${hex.slice(0, 12)}…${hex.slice(-6)}` : "none";
}

function origin(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function recentlyChanged(iso, firstSeen) {
  if (!iso || (firstSeen && iso === firstSeen)) return false;
  const age = Date.now() - new Date(iso).getTime();
  return age >= 0 && age < CHANGED_DAYS * 86400000;
}

/**
 * Draw the fingerprint as a printed code strip: one bar per hex digit, its width set
 * by the digit, so two versions of a site look different at a glance.
 *
 * :param fingerprint: "sha256:<hex>" or null.
 * :return: An element.
 */
function printStrip(fingerprint) {
  const hex = String(fingerprint || "").replace(/^sha256:/, "").slice(0, 40);
  const strip = el("span.print-strip", { "aria-hidden": "true" });
  for (const digit of hex) {
    const width = 1 + (parseInt(digit, 16) % 4);
    strip.append(el("i", { style: `--w:${width}` }));
  }
  return strip;
}

/**
 * Draw one passport as a boarding pass.
 *
 * :param house: The Gatehouse page object.
 * :param url: The network URL.
 * :param options: {open: show the checks expanded}.
 * :return: An article element.
 */
export function passportCard(house, url, { open = false } = {}) {
  const info = house.getPassport(url);
  if (!info.ok) {
    return el("article.passport", {}, el("p", { text: info.reason }));
  }
  const p = info.passport;
  const passed = p.checks.filter((c) => c.status === "pass").length;
  const card = el(`article.passport.passport-${p.verdict}`, { "data-url": p.url });
  const changed = recentlyChanged(info.lastChanged, info.firstSeen);
  card.append(
    el("header.passport-head", {},
      el("h3", { text: p.title || p.url }),
      el(`span.verdict.verdict-${p.verdict}`, { text: VERDICT_LABEL[p.verdict] || p.verdict })),
    el("p.passport-url", {}, el("code", { text: p.url })),
  );
  if (p.description) card.append(el("p.passport-desc", { text: p.description }));
  card.append(el("p.passport-summary", { text: p.summary }));
  card.append(el("dl.passport-fields", {},
    el("div", {}, el("dt", { text: "Checks" }), el("dd", { text: `${passed} of ${p.checks.length}` })),
    el("div", {}, el("dt", { text: "Agents" }), el("dd", { text: p.agents?.length ? String(p.agents.length) : "unknown" })),
    el("div", {}, el("dt", { text: "Scan" }), el("dd", { text: p.risk?.findings?.length ? `${p.risk.level === "none" ? "low" : p.risk.level} · ${p.risk.findings.length} note${p.risk.findings.length === 1 ? "" : "s"}` : (p.loadable ? "clean" : "not run") })),
    el("div", {}, el("dt", { text: "Checked" }), el("dd", { text: `${when(p.checkedAt)}${p.checkedHere ? ", here" : ", nightly"}` })),
  ));
  if (changed) {
    card.append(el("p.changed-note", { text: `Its files changed on ${when(info.lastChanged)}. Anyone who let in the earlier version is asked again.` }));
  }
  const findings = p.risk?.findings || [];
  if (findings.length) {
    card.append(el("details.passport-risk", { open: p.risk.level === "high" || null },
      el("summary", { text: `Instruction scan: ${p.risk.level === "none" ? "nothing serious" : `${p.risk.level} risk`}` }),
      el("ul", {}, findings.map((f) => el(`li.risk.risk-${f.severity}`, {},
        el("strong", { text: f.message }),
        el("q", { text: f.excerpt }),
        el("span.risk-where", { text: f.where }))))));
  }
  card.append(el("details.passport-checks", { open: open || null },
    el("summary", { text: `${passed} of ${p.checks.length} checks pass` }),
    el("ul", {}, p.checks.map((check) => el(`li.check.check-${check.status}`, {},
      icon(check.status, STATUS_LABEL[check.status]),
      el("span", {}, el("strong", { text: `${check.title}. ` }), check.detail, check.spec ? el("span.spec-ref", { text: ` §${check.spec}` }) : null))))));
  card.append(el("div.tear", { "aria-hidden": "true" }));
  card.append(el("div.passport-print", {},
    el("span.print-label", { text: "Fingerprint" }),
    el("code", { title: p.fingerprint || "", text: shortPrint(p.fingerprint) }),
    printStrip(p.fingerprint)));
  const actions = el("div.passport-actions");
  const letIn = house.checkLetIn(p.url);
  if (info.admitted) {
    actions.append(el("span.admitted-note", { text: "On your gate" }));
  } else if (letIn.ok) {
    actions.append(el("button.go", { type: "button", "data-action": "let-in", "data-url": p.url, text: "Let this site in" }));
  }
  actions.append(el("button", { type: "button", "data-action": "recheck", "data-url": p.url, text: "Check again now" }));
  actions.append(el("button", { type: "button", "data-action": "copy", "data-url": p.url, text: "Copy network URL" }));
  card.append(actions);
  return card;
}

/**
 * The page's own controller: views, forms, buttons and redraws.
 */
export class PageView {
  constructor(house) {
    this.house = house;
    this.query = "";
    this.verdict = "any";
    this.selected = null;
    this.homeSelected = null;
  }

  /**
   * Load the directory and draw the page.
   */
  async start() {
    const local = ["localhost", "127.0.0.1"].includes(location.hostname);
    const urls = local ? ["data/directory.local.json", "data/directory.json"] : ["data/directory.json"];
    for (const url of urls) {
      try {
        const resp = await fetch(url, { cache: "no-store" });
        if (resp.ok) {
          this.house.useDirectory(await resp.json());
          break;
        }
      } catch {
        // Try the next file.
      }
    }
    this.house.onChange(() => this.render());
    this.wire();
    this.route();
    this.render();
  }

  /**
   * Show the view named in the address: #board, #directory, #check, #gate, #assistant
   * or #builders. "#directory/<network URL>" opens that site's passport.
   */
  route() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const [name, ...rest] = hash.split("/");
    const view = VIEWS.includes(name) ? name : "board";
    if (view === "directory" && rest.length) {
      this.selected = rest.join("/");
    }
    document.body.dataset.view = view;
    for (const section of document.querySelectorAll("main > .view")) {
      section.hidden = section.dataset.view !== view;
    }
    for (const tab of document.querySelectorAll("[data-tab]")) {
      if (tab.dataset.tab === view) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    if (view === "directory") this.renderDirectory();
  }

  wire() {
    addEventListener("hashchange", () => {
      this.route();
      scrollTo({ top: 0 });
      document.querySelector("main > .view:not([hidden]) h1, main > .view:not([hidden]) h2")?.focus?.({ preventScroll: true });
    });
    document.querySelector("#check-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.runCheck(document.querySelector("#check-url").value);
    });
    document.querySelector("#home-check")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = document.querySelector("#home-url").value;
      location.hash = "#check";
      this.runCheck(value);
    });
    document.querySelector("#search-form")?.addEventListener("submit", (event) => event.preventDefault());
    document.querySelector("#search-q")?.addEventListener("input", (event) => {
      this.query = event.target.value;
      this.renderDirectory();
    });
    for (const chip of document.querySelectorAll("[data-verdict]")) {
      chip.addEventListener("click", () => {
        this.verdict = chip.dataset.verdict;
        for (const other of document.querySelectorAll("[data-verdict]")) {
          other.setAttribute("aria-pressed", String(other === chip));
        }
        this.renderDirectory();
      });
    }
    document.addEventListener("click", (event) => {
      const row = event.target.closest?.("button[data-row]");
      if (row) {
        if (row.dataset.board === "home") {
          this.homeSelected = row.dataset.row;
          this.renderHome();
          if (matchMedia("(max-width: 980px)").matches) {
            document.querySelector(".pass-ticket")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        } else {
          this.selected = row.dataset.row;
          this.renderDirectory();
          if (matchMedia("(max-width: 980px)").matches) {
            document.querySelector("#directory-passport")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
        return;
      }
      const button = event.target.closest?.("button[data-action]");
      if (!button) return;
      const url = button.dataset.url;
      if (button.dataset.action === "let-in") this.letIn(url);
      else if (button.dataset.action === "recheck") this.runCheck(url);
      else if (button.dataset.action === "copy") navigator.clipboard?.writeText(url).then(() => { button.textContent = "Copied"; });
      else if (button.dataset.action === "use") this.house.useAdmitted(url);
      else if (button.dataset.action === "remove") this.house.removeFromGate(url);
    });
  }

  /**
   * The page's "Check" button. Pressing it is the visitor's request to contact that origin.
   */
  async runCheck(url) {
    const out = document.querySelector("#check-result");
    const status = document.querySelector("#check-status");
    const input = document.querySelector("#check-url");
    if (input && input.value !== url) input.value = url;
    if (document.body.dataset.view !== "check") location.hash = "#check";
    status.textContent = `Reading the public agent files at ${origin(url)}…`;
    out.replaceChildren();
    const result = await this.house.checkNow(url);
    if (!result.ok) {
      status.textContent = result.reason;
      input?.setCustomValidity(result.reason);
      input?.reportValidity();
      input?.setCustomValidity("");
      return;
    }
    status.textContent = `Checked ${result.passport.title}.`;
    out.replaceChildren(passportCard(this.house, result.passport.url, { open: true }));
  }

  /**
   * The page's "Let this site in" button. The page shows the same confirmation dialog the
   * assistant's let_in action gets.
   */
  async letIn(url) {
    const mount = (await import("./site.js")).AssistantMount;
    const confirmed = await mount.confirmLetIn(url);
    if (confirmed) {
      const result = this.house.letIn(url);
      document.querySelector("#gate-status").textContent = result.ok
        ? `${result.admitted.title} is on your gate. The assistant can now hand off to it.`
        : result.reason;
    }
  }

  render() {
    this.renderStats();
    this.renderHome();
    this.renderDirectory();
    this.renderGate();
    const shown = document.querySelector("#check-result .passport");
    if (shown) {
      shown.replaceWith(passportCard(this.house, shown.dataset.url, { open: true }));
    }
  }

  renderStats() {
    const stats = this.house.stats();
    const box = document.querySelector("#stats");
    if (box) {
      box.replaceChildren(
        el("span", {}, el("strong", { text: String(stats.total) }), " sites checked"),
        el("span", {}, el("strong", { text: String(stats.loadable) }), " can be let in"),
        el("span", {}, el("strong", { text: String(stats.notLoadable) }), " not loadable"),
        el("span", {}, el("strong", { text: String(stats.blocked) }), " blocked"),
        el("span.board-time", { text: stats.generatedAt ? `Crawled ${when(stats.generatedAt)}` : "Not crawled yet" }),
      );
    }
    const crawl = document.querySelector("#crawl-time");
    if (crawl) crawl.textContent = stats.generatedAt ? when(stats.generatedAt) : "not yet";
    const total = document.querySelector("#home-total");
    if (total) total.textContent = String(stats.total);
    const count = document.querySelector("#gate-count");
    if (count) {
      const n = this.house.getGate().admitted.length;
      count.textContent = n ? String(n) : "";
    }
  }

  /**
   * One board row.
   *
   * :param brief: A search result.
   * :param board: "home" or "directory".
   * :param selected: The selected network URL.
   * :return: A list item.
   */
  row(brief, board, selected) {
    const info = this.house.getPassport(brief.url);
    const checks = info.ok ? info.passport.checks : [];
    const passed = checks.filter((c) => c.status === "pass").length;
    const changed = info.ok && recentlyChanged(info.lastChanged, info.firstSeen);
    const isSelected = brief.url === selected;
    return el(`li.row.row-${brief.verdict}${changed ? ".row-changed" : ""}`, {},
      el("button", { type: "button", "data-row": brief.url, "data-board": board, "aria-pressed": String(isSelected) },
        el("span.row-site", { text: brief.title }),
        el("span.row-origin", { text: origin(brief.url) }),
        el("span.row-status", {},
          el(`span.status-word.status-${brief.verdict}`, { text: VERDICT_LABEL[brief.verdict] || brief.verdict }),
          changed ? el("span.changed-tag", { text: "Changed" }) : null,
          brief.admitted ? el("span.gate-tag", { text: "On your gate" }) : null),
        el("span.row-checks", { text: checks.length ? `${passed}/${checks.length}` : "–" })));
  }

  /**
   * The first view: a short board of telling sites, and the selected site's pass.
   */
  renderHome() {
    const list = document.querySelector("#home-rows");
    if (!list) return;
    const all = this.house.search({ limit: "all" }).results;
    const pick = [];
    const add = (r) => { if (r && !pick.includes(r) && pick.length < 7) pick.push(r); };
    // The story first: a site that passes, the unsafe test site, its fixed version,
    // and a site nobody else can load. Then the rest, sites that pass first.
    add(all.find((r) => /kestrel/i.test(r.url)));
    add(all.find((r) => r.verdict === "blocked"));
    add(all.find((r) => /lantern-fixed/i.test(r.url)));
    add(all.find((r) => r.verdict === "fail" && /worldwideagenticweb/i.test(r.url)) || all.find((r) => r.verdict === "fail"));
    // A site whose files changed recently, held in the signal colour.
    add(all.find((r) => {
      const info = this.house.getPassport(r.url);
      return r.loadable && info.ok && recentlyChanged(info.lastChanged, info.firstSeen);
    }));
    for (const r of all.filter((x) => x.verdict === "pass")) add(r);
    for (const r of all) add(r);
    if (!this.homeSelected || !pick.some((r) => r.url === this.homeSelected)) {
      this.homeSelected = pick[0]?.url || null;
    }
    list.replaceChildren(...pick.map((r) => this.row(r, "home", this.homeSelected)));
    // The changed row's yellow hold plays once, when the board first fills.
    list.classList.toggle("rows-fresh", !this.homeShown);
    this.homeShown = pick.length > 0;
    const slot = document.querySelector("#home-pass");
    if (!slot) return;
    if (!this.homeSelected) {
      slot.replaceChildren(el("p.fine", { text: "The board is empty until the first crawl." }));
      return;
    }
    const info = this.house.getPassport(this.homeSelected);
    if (!info.ok) return;
    const p = info.passport;
    const passed = p.checks.filter((c) => c.status === "pass").length;
    const letIn = this.house.checkLetIn(p.url);
    slot.replaceChildren(
      el("div.pass-top", {},
        el("p.pass-name", { text: p.title }),
        el(`span.verdict.verdict-${p.verdict}`, { text: VERDICT_LABEL[p.verdict] })),
      el("p.pass-summary", { text: p.summary }),
      el("dl.passport-fields", {},
        el("div", {}, el("dt", { text: "Checks" }), el("dd", { text: `${passed}/${p.checks.length}` })),
        el("div", {}, el("dt", { text: "Agents" }), el("dd", { text: p.agents?.length ? String(p.agents.length) : "?" })),
        el("div", {}, el("dt", { text: "Scan" }), el("dd", { text: p.risk?.level && p.risk.level !== "none" ? p.risk.level : (p.loadable ? "clean" : "not run") }))),
      el("div.passport-print", {},
        el("span.print-label", { text: "Fingerprint" }),
        el("code", { title: p.fingerprint || "", text: shortPrint(p.fingerprint) }),
        printStrip(p.fingerprint)),
      el("div.pass-actions", {},
        info.admitted
          ? el("span.admitted-note", { text: "On your gate" })
          : letIn.ok ? el("button.go", { type: "button", "data-action": "let-in", "data-url": p.url, text: "Let this site in" }) : null,
        el("a.pass-link", { href: `#directory/${encodeURIComponent(p.url)}`, text: "Read the passport" })),
    );
  }

  renderDirectory() {
    const list = document.querySelector("#directory-list");
    if (!list) return;
    const { results, total } = this.house.search({ query: this.query, verdict: this.verdict, limit: "all" });
    document.querySelector("#directory-count").textContent = `${total} site${total === 1 ? "" : "s"}`;
    if (!this.selected || !results.some((r) => r.url === this.selected)) {
      this.selected = this.selected && this.house.find(this.selected) ? this.selected : results[0]?.url || null;
    }
    list.replaceChildren(...(results.length
      ? results.map((r) => this.row(r, "directory", this.selected))
      : [el("li.empty", {}, "No site matches. ", el("a", { href: "#check", text: "Check a site by its network URL." }))]));
    const slot = document.querySelector("#directory-passport");
    if (slot) {
      slot.replaceChildren(this.selected ? passportCard(this.house, this.selected) : el("p.fine", { text: "Select a site to read its passport." }));
    }
  }

  renderGate() {
    const box = document.querySelector("#gate-list");
    if (!box) return;
    const gate = this.house.getGate();
    if (!gate.admitted.length) {
      box.replaceChildren(el("div.gate-empty", {},
        el("p", { text: "Nothing let in yet." }),
        el("p.fine", {}, "Open a site on the ", el("a", { href: "#board", text: "board" }), " and choose Let this site in. The assistant can then hand questions to it.")));
      return;
    }
    box.replaceChildren(el("ul.gate", {}, gate.admitted.map((entry) => el(`li.gate-entry${entry.current ? ".gate-current" : ""}`, {},
      el("div.gate-main", {},
        el("div.pass-top", {},
          el("span.pass-kind", { text: entry.current ? "Assistant hands off here" : "On your gate" }),
          entry.changesSeen ? el("span.changed-tag", { text: `${entry.changesSeen} change${entry.changesSeen === 1 ? "" : "s"} seen` }) : null),
        el("p.pass-name", { text: entry.title }),
        el("p", {}, el("code", { text: entry.url })),
        el("p.gate-pin", { text: `Pinned on ${when(entry.admittedAt)} to ${shortPrint(entry.fingerprint)}` }),
        printStrip(entry.fingerprint)),
      el("div.gate-actions", {},
        entry.current ? null : el("button.go", { type: "button", "data-action": "use", "data-url": entry.url, text: "Hand off here" }),
        el("button", { type: "button", "data-action": "recheck", "data-url": entry.url, text: "Check again now" }),
        el("button", { type: "button", "data-action": "remove", "data-url": entry.url, text: "Take off the gate" }))))));
  }
}

if (typeof window !== "undefined") {
  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  Gatehouse.page = new Gatehouse({ storage, env: "browser" });
  const view = new PageView(Gatehouse.page);
  window.__gatehouse = { house: Gatehouse.page, view };
  await view.start();
}
