import { CONFIG as C } from "./config.js";
import * as fb from "./firebase.js";
import * as drive from "./drive.js";
import { applySettings } from "./settings.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
const state = { user: null, officer: false, announcements: [], projects: [], notes: [], users: [], messages: [], members: [], officers: [], signups: [], pending: false, sms: null, nick: "", smsList: [], links: [], publicLinks: [], publicNotes: [], pages: [], pubDoc: null, setDoc: null, teamPerms: {}, blocked: [], mirrored: false, preview: false, canPreview: false, mentions: [], tasks: [], allTasks: [], allProjects: [], archive: [], dir: [], groupLast: {}, groups: [], userState: {}, homeTab: "mine", chat: { id: "", msgs: [], unsub: null } };
const team = (id) => C.teams.find((t) => t.id === id);
const chip = (id) => { const t = team(id); return t ? `<span class="chip" style="--c:${esc(t.color)}">${esc(t.name)}</span>` : id === "all" ? `<span class="chip">All org</span>` : ""; };

document.documentElement.style.setProperty("--accent", C.accent);
document.documentElement.style.setProperty("--red", C.accent2);
const pageTitle = () => (/hub/i.test(C.orgName) ? C.orgName : C.orgName + " Hub");
const setBrand = () => { $("#brand").innerHTML = `<span class="logo">${esc((C.orgName || "?").trim().slice(0, 1).toUpperCase())}</span>${esc(C.orgName)}`; document.title = pageTitle(); };
setBrand();
$("#demo").hidden = fb.configured;

// ---------- dates ----------
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const parse = (s) => new Date(s + "T00:00:00");
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const daysFrom = (d) => Math.round((d - today0()) / 864e5);
const fmt = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const rel = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : n > 1 ? `in ${n} days` : `${-n} day${n === -1 ? "" : "s"} overdue`);
const cls = (n) => (n < 0 ? "late" : n <= 3 ? "soon" : "");
const ms = (x) => x?.toMillis?.() ?? (typeof x === "number" ? x : 0);

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Projects made before checkpoints were chosen per project still show the automatic ones, until an officer switches them over.
function checkpoints(p) {
  if (!p.due || p.parent || p.cp === "tasks") return [];
  const due = parse(p.due);
  return C.milestones.map((m, i) => ({ i, label: m.label, date: addDays(due, -7 * m.weeks), done: (p.done || []).includes(i) }));
}
const progress = (p) => {
  if (p.cp === "tasks") { const t = tasksOf(p.id); return t.length ? Math.round((100 * t.filter((x) => x.done).length) / t.length) : 0; }
  return !C.milestones.length || !p.due ? 0 : Math.round((100 * (p.done || []).length) / C.milestones.length);
};

// ---------- generic form dialog ----------
function openForm(title, fields, onSubmit) {
  const f = $("#dform");
  f.innerHTML = `<h2>${esc(title)}</h2>` + fields.map((x) => {
    if (x.type === "select") return `<label>${esc(x.label)}<select name="${x.name}">${x.options.map((o) => `<option value="${esc(o.value)}" ${o.value === x.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>`;
    if (x.type === "checks") return `<label>${esc(x.label)}</label><div class="checks"${x.scroll ? ' style="max-height:150px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px"' : ""}>${x.options.map((o) => `<label class="inline"><input type="checkbox" name="${x.name}" value="${esc(o.value)}" ${(x.value || []).includes(o.value) ? "checked" : ""}>${esc(o.label)}</label>`).join("")}</div>`;
    if (x.type === "people") return `<label>${esc(x.label)}</label><div class="pp" data-pp="${x.name}"><div class="ppchips"></div><input class="ppq" placeholder="Search by nickname, or type an email and press Enter" autocomplete="off"><div class="ppsug"></div></div>`;
    if (x.type === "check") return `<label class="inline"><input type="checkbox" name="${x.name}" ${x.value ? "checked" : ""}>${esc(x.label)}</label>`;
    if (x.type === "textarea") return `<label>${esc(x.label)}<textarea name="${x.name}" rows="${x.rows || 3}">${esc(x.value || "")}</textarea></label>`;
    return `<label>${esc(x.label)}<input name="${x.name}" type="${x.type || "text"}" ${x.required ? "required" : ""} placeholder="${esc(x.ph || "")}" value="${esc(x.value || "")}"></label>`;
  }).join("") + `<div class="row" style="margin-top:16px"><button type="button" class="btn" id="cancel">Cancel</button><button class="btn pri">Save</button></div>`;
  $("#cancel").onclick = () => $("#dlg").close();
  const picks = {}; // people pickers: name -> Set of emails
  for (const x of fields.filter((y) => y.type === "people")) {
    const box = f.querySelector(`[data-pp="${x.name}"]`), chips = box.querySelector(".ppchips"), q = box.querySelector(".ppq"), sug = box.querySelector(".ppsug");
    const set = (picks[x.name] = new Set(x.value || [])), label = (e) => x.options.find((o) => o.value === e)?.label || e;
    const draw = () => { chips.innerHTML = [...set].map((e) => `<span class="chip" style="--c:#10204a">${esc(label(e))} <button type="button" class="lnk" data-rm="${esc(e)}" title="Remove">×</button></span>`).join("") || `<span class="muted">Nobody added yet</span>`; };
    const add = (e) => { set.add(e); q.value = ""; sug.innerHTML = ""; draw(); q.focus(); };
    const matches = () => {
      const t = q.value.trim().toLowerCase();
      return t ? x.options.filter((o) => !set.has(o.value) && (o.label.toLowerCase().includes(t) || (t.includes("@") && o.value.includes(t)))).slice(0, 8) : [];
    };
    q.oninput = () => { sug.innerHTML = matches().map((o) => `<button type="button" class="btn sm" data-add="${esc(o.value)}">${esc(o.label)}</button>`).join(""); };
    q.onkeydown = (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const t = q.value.trim().toLowerCase(), m = matches();
      if (m.length === 1 || (m.length && m[0].label.toLowerCase() === t)) add(m[0].value);
      else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) add(t);
      else if (m.length) alert("More than one match. Click the person you mean.");
      else if (t) alert("No one called that. Type their email and press Enter.");
    };
    box.onclick = (ev) => { const a = ev.target.closest("[data-add]"), r = ev.target.closest("[data-rm]"); if (a) add(a.dataset.add); if (r) { set.delete(r.dataset.rm); draw(); } };
    draw();
  }
  f.onsubmit = async (e) => {
    e.preventDefault();
    const out = {};
    for (const x of fields) {
      if (x.type === "people") out[x.name] = [...picks[x.name]];
      else if (x.type === "checks") out[x.name] = [...f.querySelectorAll(`[name=${x.name}]:checked`)].map((i) => i.value);
      else if (x.type === "check") out[x.name] = f.elements[x.name].checked;
      else out[x.name] = (f.elements[x.name].value || "").trim();
    }
    try { await onSubmit(out); $("#dlg").close(); } catch (err) { alert("Could not save: " + err.message); }
  };
  $("#dlg").showModal();
}
const teamOpts = (all) => [...(all ? [{ value: "all", label: "All org" }] : []), ...C.teams.map((t) => ({ value: t.id, label: t.name }))];

// ---------- views ----------
const MEMBER_TABS = ["home", "messages", "calendar", "profile"]; // everything a plain member can open
// ---------- Top bar: Start here, Home, then Operations / Communications / Settings menus ----------
const NAV_LABEL = { start: "Start here", home: "Home", teams: "Teams", projects: "Projects", archive: "Project archive", notes: "Meeting notes", drive: "Drive", requests: "Requests", calendar: "Calendar", messages: "Messages", people: "People", profile: "Profile", settings: "Hub settings" };
const NAV_GROUPS = [["Operations", ["teams", "projects", "notes", "drive", "requests", "calendar"]], ["Communications", ["messages", "people"]], ["Settings", ["profile", "settings"]]];
const navVisible = (k) => (k === "people" || k === "settings" ? isSenior() : true);
let openMenu = "";

// ---------- Alert bubbles: they show what needs you, and go away once you've dealt with it ----------
const mineTasks = () => state.tasks.filter((t) => !t.done && key(t.assignee || "") === me()); // checkpoints assigned to me
const teamAskTasks = () => (myTeam() ? state.tasks.filter((t) => !t.done && !t.assignee && t.team === myTeam()) : []); // handed to my team, nobody took it yet
const seenProjects = () => state.userState.seenProjects || [];
const onMe = (p) => (p.assignees || []).some((e) => key(e) === me());
const newOnPlate = () => state.projects.filter((p) => onMe(p) && !seenProjects().includes(p.id)); // projects I was added to and haven't opened
const pendingList = () => { const have = new Set([...state.officers, ...state.members].map((d) => key(d.id))); return dedupe(state.signups).filter((u) => !have.has(key(u.id))); };
function badges() {
  if (!state.officer) return { messages: unreadCount() };
  const mine = mineTasks().length + newOnPlate().length;
  return { home: mine + mentionChats().length, projects: mine + mentionsIn("project-"), teams: teamAskTasks().length + mentionsIn("team-"), messages: unreadCount(), people: isSenior() ? pendingList().length : 0 };
}
// ---------- @mentions: a bubble on whatever conversation you were mentioned in, cleared when you open it ----------
const mentionOk = (c) => (c.startsWith("group-") ? !!groupOf(c.slice(6)) : c.startsWith("team-") ? !!team(c.slice(5)) : c.startsWith("project-") ? !!projOf(c.slice(8)) : false);
const mentionChats = () => [...new Set(state.mentions.map((m) => m.chat).filter(mentionOk))];
const mentionsIn = (prefix) => mentionChats().filter((c) => c.startsWith(prefix)).length;
const mentioned = (chatId) => mentionChats().includes(chatId);
const mentionLink = (c) => (c.startsWith("group-") ? "#messages/" + encodeURIComponent("group:" + c.slice(6)) : c.startsWith("team-") ? "#teams/" + c.slice(5) : "#projects/" + c.slice(8));
const atBadge = (chatId) => (mentioned(chatId) ? ' <span class="badge" title="You were mentioned">@</span>' : "");
function mentionsCard() {
  const l = state.mentions.filter((m) => mentionOk(m.chat)).sort((a, b) => ms(b.created) - ms(a.created)).slice(0, 5);
  return l.length ? `<div class="card" style="margin-top:12px"><h2>@ Mentions</h2><ul class="list">${l.map((m) => `<li><a href="${mentionLink(m.chat)}"><strong>${esc(m.name)}</strong> mentioned you in ${esc(m.label)}</a><div class="muted">${esc(m.text)}</div></li>`).join("")}</ul></div>` : "";
}
// Who can be mentioned in a chat: the people who can read it.
function chatAudience(chatId) {
  const off = (f) => state.officers.filter(f).map((o) => key(o.id)), pres = off((o) => o.title === "President");
  let list = [];
  if (chatId.startsWith("group-")) list = (groupOf(chatId.slice(6))?.members || []).map(key);
  else if (chatId.startsWith("team-")) list = [...off((o) => o.team === chatId.slice(5)), ...pres];
  else if (chatId.startsWith("project-")) { const p = projOf(chatId.slice(8)); if (p) list = [...(p.assignees || []).map(key), ...off((o) => o.team && (o.team === p.owner || (p.needsFrom || []).includes(o.team))), ...pres]; }
  return [...new Set(list)].filter((e) => e !== me());
}
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentionRe = (names, flags) => new RegExp("@(?:" + names.sort((a, b) => b.length - a.length).map(reEsc).join("|") + ")(?![\\p{L}\\p{N}])", flags);
const firstWord = (n) => n.split(/\s+/)[0];
// "@Jane (demo)", "@Jane" (if only one Jane is in the chat) or "@jane@utexas.edu"
function parseMentions(chatId, text) {
  const aud = chatAudience(chatId), count = {};
  aud.forEach((e) => { const f = firstWord(nameOf(e)).toLowerCase(); count[f] = (count[f] || 0) + 1; });
  return aud.filter((e) => { const n = nameOf(e), f = firstWord(n), names = [e, n]; if (f.length > 1 && count[f.toLowerCase()] === 1) names.push(f); return mentionRe(names, "iu").test(text); }).slice(0, 10);
}
function mentionHtml(m) {
  let h = esc(m.text);
  for (const e of m.mentions || []) { const n = nameOf(e); h = h.replace(mentionRe([esc(e), esc(n), esc(firstWord(n))], "giu"), (x) => `<span class="mention ${key(e) === me() ? "me" : ""}">${x}</span>`); }
  return h;
}
const chatLabel = (id) => (id.startsWith("group-") ? groupOf(id.slice(6))?.name : id.startsWith("team-") ? (team(id.slice(5))?.name || "A") + " team chat" : (projOf(id.slice(8))?.name || "A project") + " chat") || "a chat";
// Opening a conversation clears its mention bubble.
function clearMentionsFor(id) {
  const mine = state.mentions.filter((m) => m.chat === id);
  if (!mine.length) return;
  state.mentions = state.mentions.filter((m) => m.chat !== id);
  mine.forEach((m) => fb.removeMention(me(), m.id).catch(() => {}));
}
const bub = (n) => (n ? ` <span class="badge">${n > 9 ? "9+" : n}</span>` : "");
function navHtml(r) {
  const bd = badges();
  const link = (k) => `<a href="#${k}" class="${k === r ? "on" : ""}">${NAV_LABEL[k]}${bub(bd[k])}</a>`;
  if (!state.officer) return MEMBER_TABS.map(link).join(""); // members: Home, Calendar, Profile
  return link("start") + link("home") + NAV_GROUPS.map(([g, ks]) => {
    const shown = ks.filter(navVisible);
    if (!shown.length) return "";
    const total = shown.reduce((s, k) => s + (bd[k] || 0), 0);
    return `<div class="grp"><button type="button" class="grpbtn ${shown.includes(r) ? "on" : ""}" data-g="${g}" aria-expanded="false">${g} ▾${bub(total)}</button><div class="menu" role="menu" hidden>${shown.map(link).join("")}</div></div>`;
  }).join("");
}
const saveSeen = (ids) => { state.userState.seenProjects = ids; fb.mergeItem("userState", me(), { seenProjects: ids }).catch(() => {}); };
function markSeen(pid) { const p = projOf(pid); if (state.officer && p && onMe(p) && !seenProjects().includes(pid)) saveSeen([...seenProjects(), pid]); }
// The first visit after this feature exists: what's already assigned to you counts as seen, so only NEW assignments alert.
function initSeen() { if (!state.officer || state.userState.seenProjects || !state.projects.length) return; saveSeen(state.projects.filter(onMe).map((p) => p.id)); }
// The menu is positioned from the button, so the sideways-scrolling tab strip can't clip it.
function toggleMenu(g, forceOpen) {
  document.querySelectorAll("#nav .menu").forEach((m) => { m.hidden = true; });
  document.querySelectorAll("#nav .grpbtn").forEach((b) => b.setAttribute("aria-expanded", "false"));
  const btn = g && $(`#nav .grpbtn[data-g="${g}"]`);
  if (!btn || (openMenu === g && !forceOpen)) { openMenu = ""; return; }
  const menu = btn.nextElementSibling, rect = btn.getBoundingClientRect();
  menu.hidden = false; btn.setAttribute("aria-expanded", "true");
  menu.style.top = rect.bottom + 4 + "px";
  menu.style.left = Math.max(8, Math.min(rect.left, innerWidth - menu.offsetWidth - 8)) + "px";
  openMenu = g;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".grpbtn");
  if (b) { toggleMenu(b.dataset.g); return; }
  if (openMenu) toggleMenu(""); // any other click, including a menu link, closes it
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleMenu(""); });
window.addEventListener("resize", () => toggleMenu(""));
$("#nav").addEventListener("scroll", () => toggleMenu(""));
// A long explanation hides behind a small "i" so pages stay short and easy to scan.
const tip = (html) => `<details class="tip"><summary title="What's this?">i</summary><p class="muted">${html}</p></details>`;
const officerBtn = (label, action, extra = "") => (state.officer ? `<button class="btn pri sm" data-a="${action}" ${extra}>${label}</button>` : "");
const delBtn = (coll, id) => (state.officer ? `<button class="btn sm del" data-a="del" data-c="${coll}" data-id="${esc(id)}">Delete</button>` : "");

const sortedAnns = (aud) => state.announcements.filter((a) => (a.audience === "members" ? "members" : "officers") === aud).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || ms(b.created) - ms(a.created));
const annList = (list) => list.length ? list.map((a) => `<div class="card ${a.pinned ? "pin" : ""}" style="margin-top:8px"><div class="row"><strong>${a.pinned ? "📌 " : ""}${esc(a.title)}</strong>${delBtn("announcements", a.id)}</div>${(a.body || "").length > 140 ? `<div>${esc(a.body.slice(0, 140))}…</div><details class="more"><summary>Read more</summary><div style="white-space:pre-wrap">${esc(a.body)}</div></details>` : `<div style="white-space:pre-wrap">${esc(a.body)}</div>`}</div>`).join("") : `<p class="empty">No announcements.</p>`;
// Linktree-style: one wide button per link. Officers also get a small × to remove one.
const linkButtons = () => [...state.publicLinks].sort((a, b) => ms(a.created) - ms(b.created)).map((l) => `<div class="row" style="margin:6px 0;flex-wrap:nowrap"><a class="btn" style="flex:1;text-align:center;padding:10px" target="_blank" rel="noopener" href="${url(l.url)}">${esc(l.name)}</a>${state.officer ? `<button class="btn sm del" data-a="del" data-c="publicLinks" data-id="${esc(l.id)}" title="Remove">×</button>` : ""}</div>`).join("");
const calSrc = (extra = "") => `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(C.calendarId)}&ctz=${encodeURIComponent(C.calendarTimezone)}&showTitle=0${extra}`;

// ---------- Home: "My things" and "Whole org" tabs, then announcements and links ----------
const byDate = (a, b) => (a.date || "9999").localeCompare(b.date || "9999");
const projOf = (id) => state.projects.find((p) => p.id === id);
const taskDue = (t) => (t.date ? daysFrom(parse(t.date)) : null);
const dueTag = (t) => { const n = taskDue(t); return n === null ? "" : `<span class="due ${cls(n)}">${fmt(parse(t.date))} · ${rel(n)}</span>`; };
const holderChip = (t) => (t.assignee ? personChip(t.assignee) : t.team ? chip(t.team) + ' <span class="muted">(nobody has picked it up)</span>' : '<span class="chip" style="--c:#999">unassigned</span>');

function homeMine() {
  const todo = mineTasks().sort(byDate), asks = teamAskTasks().sort(byDate), fresh = newOnPlate(), mineProj = state.projects.filter(onMe);
  const sec = (title, inner) => `<h3 style="margin:16px 0 6px">${title}</h3>${inner}`;
  const parts = [];
  if (fresh.length) parts.push(sec("🆕 New on your plate", `<ul class="list">${fresh.map((p) => `<li><div class="row"><span>You were added to <a href="#projects/${esc(p.id)}"><strong>${esc(projName(p))}</strong></a></span><button class="btn sm" data-a="proj-seen" data-id="${esc(p.id)}">Got it</button></div></li>`).join("")}</ul>`));
  if (todo.length) parts.push(sec("✅ To do", `<ul class="list">${todo.map((t) => taskRow(t)).join("")}</ul>`));
  if (asks.length) parts.push(sec(`🙋 Asked of ${esc(team(myTeam())?.name || "your team")}`, `<ul class="list">${asks.map((t) => taskRow(t)).join("")}</ul>`));
  if (mineProj.length) parts.push(sec("📌 Projects you're on", `<ul class="list">${mineProj.map((p) => `<li><a href="#projects/${esc(p.id)}"><strong>${esc(projName(p))}</strong></a>${p.due ? ` <span class="muted">${fmt(parse(p.due))}</span>` : ""}</li>`).join("")}</ul>`));
  return parts.length ? parts.join("") : `<p class="empty">You're all caught up 🎉</p>`;
}
function homeOrg() {
  const items = [
    ...state.tasks.filter((t) => !t.done && t.date && taskDue(t) <= 14).map((t) => ({ n: taskDue(t), html: taskRow(t) })),
    ...state.projects.flatMap((p) => checkpoints(p).filter((c) => !c.done).map((c) => ({ ...c, p, n: daysFrom(c.date) }))).filter((c) => c.n <= 14)
      .map((c) => ({ n: c.n, html: `<li><div class="row"><span><strong>${esc(c.p.name)}</strong> ${chip(c.p.owner)}</span><span class="due ${cls(c.n)}">${rel(c.n)}</span></div><div class="muted">${esc(c.label)} · ${fmt(c.date)}</div></li>` })),
  ].sort((a, b) => a.n - b.n).slice(0, 30);
  return items.length ? `<ul class="list">${items.map((i) => i.html).join("")}</ul>` : `<p class="empty">Nothing due in the next two weeks. 🎉</p>`;
}
function homeTabs() {
  const n = mineTasks().length + newOnPlate().length + teamAskTasks().length;
  const tab = (id, label, count) => `<button type="button" class="tab ${state.homeTab === id ? "on" : ""}" data-a="home-tab" data-t="${id}">${label}${bub(count)}</button>`;
  return `<div class="card" style="grid-column:1/-1"><div class="tabs">${tab("mine", "My things", n)}${tab("org", "Whole org · coming up soon", 0)}</div>${state.homeTab === "org" ? homeOrg() : homeMine()}</div>`;
}

// Officer home: my things / whole org, plus member announcements and member links so officers can manage what members see.
function viewHome() {
  const notes = [...state.notes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  return `
  <div class="row"><h1>Hi, ${esc(myName())} 👋</h1></div>
  ${mentionsCard()}
  <div class="grid cols-2" style="margin-top:12px">
    ${homeTabs()}

    <div class="card"><div class="row"><h2>Officer announcements</h2>${officerBtn("+ Post", "addAnn", 'data-aud="officers"')}</div>${annList(sortedAnns("officers"))}</div>

    <div class="card"><div class="row"><h2>Member announcements</h2>${officerBtn("+ Post", "addAnn", 'data-aud="members"')}</div><p class="muted">Members see these on their home page.</p>${annList(sortedAnns("members"))}</div>

    <div class="card"><div class="row"><h2>Member links</h2>${officerBtn("+ Add link", "addPubLink")}</div><p class="muted">Shown to members on their home page, like a Linktree.</p>${linkButtons() || `<p class="empty">No links yet.</p>`}</div>

    <div class="card"><div class="row"><h2>Latest meeting notes</h2><a href="#notes">All notes</a></div>
      ${notes.length ? `<ul class="list">${notes.map(noteLi).join("")}</ul>` : `<p class="empty">No notes yet.</p>`}</div>

    <div class="card"><h2>Requests</h2><p class="muted">${esc(C.turnaround)}</p>
      <div class="grid">${C.forms.map((f) => `<div><strong>${esc(f.name)}</strong><div class="muted">${esc(f.desc)}</div><a class="btn pri sm" target="_blank" rel="noopener" href="${url(f.url)}">Open form</a></div>`).join("")}</div>
      <div class="row" style="margin-top:14px"><h3>Quick links</h3>${officerBtn("+ Add link", "addLink")}</div>${[...C.orgLinks.filter((l) => l.url && l.url !== "#"), ...state.links].map((l) => `<a class="btn sm" target="_blank" rel="noopener" href="${url(l.url)}">${esc(l.name)}</a>${l.id && state.officer ? `<button class="btn sm del" data-a="del" data-c="links" data-id="${esc(l.id)}" title="Remove">×</button>` : ""} `).join("")}
    </div>
  </div>`;
}

// Member home: member announcements, what's coming up, links, and the meeting notes officers tagged public.
function viewMemberHome() {
  const notes = [...state.publicNotes].sort((a, b) => b.date.localeCompare(a.date));
  return `<h1>Hi, ${esc(myName())} 👋</h1>
  ${mentionsCard()}
  <div class="grid cols-2" style="margin-top:12px">
    <div class="card"><h2>Announcements</h2>${annList(sortedAnns("members"))}</div>
    <div class="card"><h2>Coming up</h2>${C.calendarId ? `<iframe src="${calSrc("&mode=AGENDA&showNav=0&showDate=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0")}" style="height:320px" title="Coming up"></iframe><p class="muted"><a href="#calendar">See the full calendar</a></p>` : `<p class="empty">The calendar isn't connected yet.</p>`}</div>
    <div class="card"><h2>Links</h2>${linkButtons() || `<p class="empty">No links yet.</p>`}</div>
    <div class="card"><h2>Meeting notes</h2><details><summary style="cursor:pointer">Show the list (${notes.length})</summary>${notes.length ? `<ul class="list">${notes.map(pubNoteLi).join("")}</ul>` : `<p class="empty">No notes shared yet.</p>`}</details></div>
  </div>`;
}

function noteLi(n) {
  const pr = state.projects.find((p) => p.id === n.project);
  return `<li><div class="row"><span><a target="_blank" rel="noopener" href="${url(n.url || n.slides)}"><strong>${esc(n.title)}</strong></a>${n.url && n.slides ? ` <a class="btn sm" target="_blank" rel="noopener" href="${url(n.slides)}">Slides</a>` : ""} ${chip(n.team)}${shareChip(n)}${pr ? `<span class="muted">· <a href="#projects/${esc(pr.id)}">${esc(projName(pr))}</a></span>` : ""}</span><span class="muted">${fmt(parse(n.date))} ${state.officer ? `<button class="btn sm" data-a="note-edit" data-id="${esc(n.id)}">Edit</button> ` : ""}${delBtn("notes", n.id)}</span></div></li>`;
}

const askTasksFor = (id) => state.tasks.filter((t) => !t.done && t.team === id && projOf(t.projectId)?.owner !== id).sort(byDate);
const legacyAsksFor = (id) => state.projects.filter((p) => p.cp !== "tasks" && (p.needsFrom || []).includes(id) && p.owner !== id && !p.parent);
function viewTeams(id) {
  if (!id) return `<h1>Teams</h1><div class="grid cols-3">${C.teams.map((t) => {
    const open = state.projects.filter((p) => p.owner === t.id).length, asks = askTasksFor(t.id).length + legacyAsksFor(t.id).length;
    return `<a class="card" href="#teams/${t.id}" style="text-decoration:none;color:inherit;border-top:5px solid ${esc(t.color)}"><h2>${esc(t.name)}${atBadge("team-" + t.id)}</h2><p class="muted">${esc(t.desc)}</p><div class="muted">${open} project${open === 1 ? "" : "s"} · ${asks} ask${asks === 1 ? "" : "s"} from others</div></a>`;
  }).join("")}</div>`;
  const t = team(id); if (!t) return `<p>Team not found.</p>`;
  const own = state.projects.filter((p) => p.owner === id && !p.parent), at = askTasksFor(id), la = legacyAsksFor(id);
  const notes = state.notes.filter((n) => n.team === id).sort((a, b) => b.date.localeCompare(a.date));
  const chat = state.officer ? (canChatTeam(id) ? chatCard("team-" + id, "Team chat") : `<div class="card"><h2>Team chat</h2><p class="muted">Only ${esc(t.name)}'s officers and the President can see this chat.</p></div>`) : "";
  return `<p><a href="#teams">← All teams</a></p><div class="row"><h1>${chip(id)} ${esc(t.name)}</h1><span>
    ${["slack", "drive"].filter((k) => t[k] && t[k] !== "#").map((k) => `<a class="btn sm" target="_blank" rel="noopener" href="${url(t[k])}">${k[0].toUpperCase() + k.slice(1)}</a>`).join(" ")}</span></div><p class="muted">${esc(t.desc)}</p>
  <div class="grid cols-2">
    <div class="card"><h2>Asks from other teams</h2>${tip(`Checkpoints other teams handed to ${esc(t.name)}, and projects that need something from ${esc(t.name)}.`)}${at.length || la.length ? `<ul class="list">${at.map((x) => taskRow(x)).join("")}${la.map((p) => { const nx = checkpoints(p).find((c) => !c.done); return `<li><strong>${esc(p.name)}</strong> ${chip(p.owner)}<div class="muted">${nx ? `${esc(nx.label)} · <span class="due ${cls(daysFrom(nx.date))}">${rel(daysFrom(nx.date))}</span>` : "All checkpoints done"}</div></li>`; }).join("")}</ul>` : `<p class="empty">No open asks.</p>`}</div>
    <div class="card"><h2>${esc(t.name)} projects</h2>${own.length ? `<ul class="list">${own.map((p) => `<li><a href="#projects/${esc(p.id)}"><strong>${esc(p.name)}</strong></a> <span class="muted">${p.due ? "due " + fmt(parse(p.due)) + " · " : ""}${progress(p)}%</span></li>`).join("")}</ul>` : `<p class="empty">None yet.</p>`}</div>
    ${chat}
    ${teamRosterCards(t)}
    <div class="card"><h2>Meeting notes</h2>${notes.length ? `<ul class="list">${notes.map(noteLi).join("")}</ul>` : `<p class="empty">None yet.</p>`}</div>
  </div>`;
}


// ---------- Projects: nested sub-projects, descriptions, people, and checkpoints chosen per project ----------
const ancestors = (p) => {
  const out = [], seen = new Set([p.id]);
  for (let cur = p; cur.parent && !seen.has(cur.parent);) {
    const par = state.projects.find((x) => x.id === cur.parent);
    if (!par) break;
    out.unshift(par); seen.add(par.id); cur = par;
  }
  return out;
};
const projName = (p) => [...ancestors(p), p].map((x) => x.name).join(" › ");
const descendants = (id) => {
  const out = [], seen = new Set([id]), stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const c of state.allProjects.filter((x) => x.parent === cur)) if (!seen.has(c.id)) { seen.add(c.id); out.push(c); stack.push(c.id); }
  }
  return out;
};
const projLinks = (p) => [
  ...(p.links || []).map((l, i) => ({ ...l, i })),
  ...(p.trello ? [{ name: "Trello", url: p.trello, legacy: "trello" }] : []), // older projects only
  ...(p.drive ? [{ name: "Drive folder", url: p.drive, legacy: "drive" }] : []),
];
const peopleOpts = () => [...state.users].sort((a, b) => a.name.localeCompare(b.name)).map((u) => ({ value: u.email, label: u.name }));
const personChip = (e) => `<span class="chip" style="--c:#10204a">${esc(nameOf(e))}</span>`;
const assignedLine = (p) => `<div>${p.owner ? `Team ${chip(p.owner)}` : ""} ${(p.needsFrom || []).length ? `<span class="muted">with</span> ${p.needsFrom.map(chip).join("")}` : ""} ${(p.assignees || []).length ? `<span class="muted">People</span> ${p.assignees.map(personChip).join("")}` : ""}</div>`;
const projectFields = (p = {}, withDate = true) => [
  { name: "name", label: "Name", required: true, value: p.name },
  { name: "description", label: "Description", type: "textarea", rows: 4, value: p.description },
  { name: "owner", label: "Lead team", type: "select", options: teamOpts(), value: p.owner },
  { name: "needsFrom", label: "Other teams involved", type: "checks", options: teamOpts(), value: p.needsFrom },
  { name: "assignees", label: "People assigned", type: "checks", scroll: true, options: peopleOpts(), value: p.assignees },
  ...(withDate ? [{ name: "due", label: "Due / event date (optional)", type: "date", value: p.due }] : []),
];
// Older projects' automatic checkpoints (before checkpoints were chosen per project).
const cpRows = (p) => checkpoints(p).map((c) => `<div class="cp ${c.done ? "done" : ""}"><input type="checkbox" style="width:auto" ${c.done ? "checked" : ""} ${canDates(p) ? "" : "disabled"} data-a="tog" data-id="${esc(p.id)}" data-i="${c.i}"><span>${esc(c.label)} <span class="muted">· ${fmt(c.date)}</span></span></div>`).join("");

// ---- checkpoints are tasks: each has a person and/or a team, a date, and a trail of who handed it to whom ----
const tasksOf = (pid) => state.tasks.filter((t) => t.projectId === pid);
const isHolder = (t) => key(t.assignee || "") === me() || (!t.assignee && !!t.team && t.team === myTeam()); // assigned to me, or handed to my team and not taken yet
const handedTo = (h) => (h.to ? nameOf(h.to) : h.toTeam ? (team(h.toTeam)?.name || h.toTeam) + " team" : "no one in particular");
const lastHandoff = (t) => { const h = (t.history || []).at(-1); if (!h) return ""; return `<div class="muted" style="font-size:.78rem">${h.note === "Added" ? "Added" : "Handed to " + esc(handedTo(h))} by ${esc(nameOf(h.by))}, ${fmt(new Date(h.at))}${h.note && h.note !== "Added" && h.note !== "Took it" ? ` · “${esc(h.note)}”` : ""}</div>`; };
const historyHtml = (t) => { const h = t.history || []; return h.length ? `<details class="hist"><summary>Trail (${h.length})</summary><ul style="margin:4px 0;padding-left:18px">${h.map((x) => `<li class="muted">${fmt(new Date(x.at))} · ${esc(nameOf(x.by))} ${x.note === "Added" ? "added it for" : x.note === "Took it" ? "took it" : "handed it to"} ${x.note === "Took it" ? "" : esc(handedTo(x))}${x.note && !["Added", "Took it"].includes(x.note) ? ` · “${esc(x.note)}”` : ""}</li>`).join("")}</ul></details>` : ""; };
function taskRow(t, o = {}) {
  const pr = projOf(t.projectId), holder = isHolder(t), manage = pr ? canDates(pr) : false, can = holder || manage;
  return `<li class="task ${t.done ? "done" : ""}"><div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:10px">
   <input type="checkbox" style="width:auto;margin-top:5px" ${t.done ? "checked" : ""} ${can ? "" : "disabled"} data-a="task-tog" data-id="${esc(t.id)}" aria-label="Done">
   <span style="flex:1;min-width:0"><strong>${esc(t.label)}</strong>${!o.noProject && pr ? ` <a href="#projects/${esc(pr.id)}" class="muted">${esc(projName(pr))}</a>` : ""}<div>${holderChip(t)} ${dueTag(t)}</div>${o.full ? historyHtml(t) : lastHandoff(t)}</span>
   <span style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">${!t.done && !t.assignee && t.team && t.team === myTeam() ? `<button class="btn pri sm" data-a="task-take" data-id="${esc(t.id)}">Take it</button>` : ""}${!t.done && can ? `<button class="btn sm" data-a="task-hand" data-id="${esc(t.id)}">Hand off</button>` : ""}${o.full && manage ? `<button class="btn sm" data-a="task-edit" data-id="${esc(t.id)}">Edit</button><button class="btn sm del" data-a="task-del" data-id="${esc(t.id)}" title="Delete">×</button>` : ""}</span></div></li>`;
}
const taskFields = (t = {}) => [
  { name: "label", label: "What needs to happen", required: true, value: t.label },
  { name: "date", label: "Due date (optional)", type: "date", value: t.date },
  { name: "assignee", label: "Who's doing it", type: "select", value: t.assignee || "", options: [{ value: "", label: "(not a particular person)" }, ...peopleOpts()] },
  { name: "team", label: "Or ask a team to do it", type: "select", value: t.team || "", options: [{ value: "", label: "(no team)" }, ...teamOpts()] },
];
// "Waiting on: Alex (2, 1 overdue) · Finance team (1)"
function waitingLine(ts) {
  const open = ts.filter((t) => !t.done);
  if (!open.length) return `<p class="muted" style="margin:6px 0">Everything here is done 🎉</p>`;
  const g = new Map();
  for (const t of open) {
    const k = t.assignee ? nameOf(t.assignee) : t.team ? (team(t.team)?.name || t.team) + " team" : "Nobody yet", cur = g.get(k) || { n: 0, late: 0 };
    cur.n++; if (t.date && taskDue(t) < 0) cur.late++; g.set(k, cur);
  }
  return `<p class="muted" style="margin:6px 0">Waiting on: ${[...g].map(([k, v]) => `<strong>${esc(k)}</strong> (${v.n}${v.late ? `, <span class="due late">${v.late} overdue</span>` : ""})`).join(" · ")}</p>`;
}
const ensureOnProject = async (p, email) => { if (email && !(p.assignees || []).some((e) => key(e) === key(email))) await fb.updateItem("projects", p.id, { assignees: [...(p.assignees || []), key(email)] }); };

function projCard(p) {
  const n = p.due ? daysFrom(parse(p.due)) : null, subs = state.projects.filter((x) => x.parent === p.id).length, useTasks = p.cp === "tasks", ts = tasksOf(p.id), tracked = useTasks ? ts.length > 0 : checkpoints(p).length > 0;
  const open = ts.filter((t) => !t.done).sort(byDate);
  return `<div class="card"><div class="row"><h2><a href="#projects/${esc(p.id)}" style="text-decoration:none">${esc(p.name)}</a>${atBadge("project-" + p.id)}</h2>${p.due ? `<span class="due ${cls(n)}">${fmt(parse(p.due))} · ${rel(n)}</span>` : ""}</div>
    ${p.description ? `<p class="muted" style="white-space:pre-wrap">${esc(p.description.slice(0, 160))}${p.description.length > 160 ? "…" : ""}</p>` : ""}
    ${assignedLine(p)}
    ${tracked ? `<div class="bar"><i style="width:${progress(p)}%"></i></div>${useTasks ? (open.length ? `<ul class="list">${open.slice(0, 3).map((t) => `<li class="task"><strong>${esc(t.label)}</strong><div>${holderChip(t)} ${dueTag(t)}</div></li>`).join("")}</ul>${open.length > 3 ? `<p class="muted">+ ${open.length - 3} more open</p>` : ""}` : `<p class="muted">All checkpoints done 🎉</p>`) : cpRows(p)}` : ""}
    <div style="margin-top:8px"><a class="btn sm" href="#projects/${esc(p.id)}">Open</a> <span class="muted">${subs} sub-project${subs === 1 ? "" : "s"}</span></div></div>`;
}

function viewProjects(arg) {
  if (arg) return viewProject(decodeURIComponent(arg));
  const top = state.projects.filter((p) => !p.parent).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const mine = state.projects.filter(onMe);
  return `<div class="row"><h1>Projects</h1><span><a class="btn sm" href="#archive">📦 Project archive${state.archive.length ? " (" + archiveRoots().length + ")" : ""}</a> ${officerBtn("+ New project", "addProj")}</span></div>
  ${tip(`Open a project to see who's on it, pick its checkpoints and who does each one, hand things off, and chat. Sub-projects can go as deep as you like.`)}
  ${mine.length ? `<div class="card" style="margin-bottom:16px"><h2>Assigned to you</h2><ul class="list">${mine.map((p) => `<li><a href="#projects/${esc(p.id)}"><strong>${esc(projName(p))}</strong></a>${p.due ? ` <span class="muted">${fmt(parse(p.due))}</span>` : ""}</li>`).join("")}</ul></div>` : ""}
  <div class="grid cols-2">${top.map(projCard).join("") || `<p class="empty">No projects yet.</p>`}</div>`;
}

function viewProject(id) {
  const p = state.projects.find((x) => x.id === id);
  if (!p) return `<p><a href="#projects">← Projects</a></p><p class="empty">Project not found.</p>`;
  const x = `data-id="${esc(p.id)}"`, px = `data-p="${esc(p.id)}"`, crumbs = ancestors(p).map((a) => `<a href="#projects/${esc(a.id)}">${esc(a.name)}</a> / `).join("");
  const subs = state.projects.filter((s) => s.parent === id).sort((a, b) => (b.due || "").localeCompare(a.due || "") || a.name.localeCompare(b.name));
  const notes = state.notes.filter((n) => n.project === id).sort((a, b) => b.date.localeCompare(a.date));
  const links = projLinks(p), n = p.due ? daysFrom(parse(p.due)) : null, manage = canDates(p);
  const useTasks = p.cp === "tasks", ts = tasksOf(id).sort((a, b) => (a.done - b.done) || byDate(a, b)), legacy = checkpoints(p).length > 0;
  const subRow = (s) => {
    const kids = state.projects.filter((q) => q.parent === s.id).length;
    return `<li><div class="row"><span><a href="#projects/${esc(s.id)}"><strong>${esc(s.name)}</strong></a> ${(s.assignees || []).map(personChip).join("")}</span><span class="muted">${s.due ? fmt(parse(s.due)) + " · " : ""}${kids ? kids + " sub · " : ""}${state.notes.filter((q) => q.project === s.id).length} notes · ${projLinks(s).length} links</span></div></li>`;
  };
  const cpCard = useTasks
    ? `<div class="card" style="grid-column:1/-1"><div class="row"><h2>Checkpoints</h2><span>${manage ? `<button class="btn pri sm" data-a="task-add" ${px}>+ Checkpoint</button> ` : ""}${manage && p.due && !ts.length ? `<button class="btn sm" data-a="task-starter" ${px}>Add a starter set</button>` : ""}</span></div>${ts.length ? `<div class="bar"><i style="width:${progress(p)}%"></i></div>${waitingLine(ts)}<ul class="list">${ts.map((t) => taskRow(t, { noProject: true, full: true })).join("")}</ul>` : `<p class="empty">No checkpoints yet. Add the steps this project needs, and who's doing each one.</p>`}</div>`
    : legacy ? `<div class="card" style="grid-column:1/-1"><div class="row"><h2>Checkpoints</h2>${manage ? `<button class="btn sm" data-a="proj-convert" ${x}>Choose my own checkpoints</button>` : ""}</div><div class="bar"><i style="width:${progress(p)}%"></i></div>${cpRows(p)}${tip(`These were added automatically. "Choose my own checkpoints" turns them into ones you can edit, assign to people or teams, and hand off.`)}</div>` : "";
  const chat = state.officer ? (canChatProject(p) ? chatCard("project-" + id, "Project chat") : `<div class="card"><h2>Project chat</h2><p class="muted">Only people on this project and the President can see this chat.</p></div>`) : "";
  return `<p class="muted"><a href="#projects">Projects</a> / ${crumbs}${esc(p.name)}</p>
  <div class="row"><h1>${esc(p.name)}</h1><span>${p.due ? `<span class="due ${cls(n)}">${fmt(parse(p.due))} · ${rel(n)}</span> ` : ""}${officerBtn("Edit", "proj-edit", x)} ${manage ? `<button class="btn sm" data-a="proj-complete" ${x}>✓ Mark completed</button>` : ""}</span></div>
  ${p.description ? `<p style="white-space:pre-wrap">${esc(p.description)}</p>` : ""}
  ${assignedLine(p)}
  <div class="grid cols-2" style="margin-top:12px">
   ${cpCard}
   <div class="card"><div class="row"><h2>Sub-projects</h2>${officerBtn("+ Sub-project", "proj-addsub", x)}</div>${subs.length ? `<ul class="list">${subs.map(subRow).join("")}</ul>` : `<p class="empty">None yet. For example, one for each general meeting or each part of an event.</p>`}</div>
   <div class="card"><div class="row"><h2>Links</h2>${officerBtn("+ Link", "proj-addlink", x)}</div>
    ${links.length ? `<ul class="list">${links.map((l) => `<li><div class="row"><a target="_blank" rel="noopener" href="${url(l.url)}">${esc(l.name)}</a>${state.officer ? `<button class="btn sm del" data-a="proj-rmlink" ${x} ${l.legacy ? `data-k="${l.legacy}"` : `data-i="${l.i}"`}>×</button>` : ""}</div></li>`).join("")}</ul>` : `<p class="empty">No links yet. Add the agenda, slides, a folder…</p>`}</div>
   <div class="card"><div class="row"><h2>Meeting notes</h2>${officerBtn("+ Notes", "proj-addnote", x)}</div>
    ${notes.length ? `<ul class="list">${notes.map(noteLi).join("")}</ul>` : `<p class="empty">No notes linked yet.</p>`}</div>
   ${chat}
  </div>
`;
}

async function projAction(a, b) {
  const p = state.projects.find((x) => x.id === b.dataset.id);
  if (!p) return;
  try {
    if (a === "proj-addsub") openForm("New sub-project", projectFields({ owner: p.owner }), (v) => fb.addItem("projects", { ...v, parent: p.id, links: [], done: [], cp: "tasks" }));
    else if (a === "proj-edit") openForm("Edit project", projectFields(p, canDates(p)), (v) => fb.updateItem("projects", p.id, v));
    else if (a === "proj-seen") markSeen(p.id);
    else if (a === "proj-convert") {
      const list = checkpoints(p), at = new Date().toISOString();
      if (!confirm(`Turn this project's ${list.length} automatic checkpoints into ones you can edit, assign and hand off?`)) return;
      for (const c of list) await fb.addItem("tasks", { projectId: p.id, label: c.label, date: isoDate(c.date), team: "", assignee: "", done: c.done, ...(c.done ? { doneAt: at, doneBy: me() } : {}), history: [{ by: me(), to: "", toTeam: "", at, note: "Added" }] });
      await fb.updateItem("projects", p.id, { cp: "tasks" });
    }
    else if (a === "proj-addlink") openForm("Add a link", [{ name: "name", label: "Label", required: true, ph: "Agenda doc" }, { name: "url", label: "URL", type: "url", required: true }], (v) => fb.updateItem("projects", p.id, { links: [...(p.links || []), v] }));
    else if (a === "proj-addnote") openForm("Add meeting notes", noteFields({ project: p.id }), saveNote());
    else if (a === "proj-rmlink") {
      if (b.dataset.k) await fb.updateItem("projects", p.id, { [b.dataset.k]: "" });
      else await fb.updateItem("projects", p.id, { links: (p.links || []).filter((_, i) => i !== Number(b.dataset.i)) });
    } else if (a === "proj-complete") {
      const kids = descendants(p.id);
      if (!confirm(`Mark "${p.name}" completed? It moves to the Project archive${kids.length ? ` along with its ${kids.length} sub-project${kids.length === 1 ? "" : "s"}` : ""}. You can bring it back from there.`)) return;
      const at = new Date().toISOString();
      for (const k of [...kids, p]) await fb.updateItem("projects", k.id, { completed: true, completedAt: at });
      location.hash = p.parent && state.allProjects.some((x) => x.id === p.parent && !x.completed) ? "#projects/" + p.parent : "#projects";
    }
  } catch (err) { alert("Could not update: " + err.message); }
}

// Deleting a project removes everything tied to it, so the database doesn't fill up with leftovers.
async function deleteProjectTree(p) {
  const all = [...descendants(p.id), p];
  for (const k of all) {
    await fb.deleteChat("project-" + k.id); // the project's chat messages
    for (const t of state.allTasks.filter((x) => x.projectId === k.id)) await fb.removeItem("tasks", t.id); // its checkpoints
    for (const n of state.notes.filter((x) => x.project === k.id)) { await fb.removeItem("notes", n.id); await fb.removeItem("publicNotes", n.id).catch(() => {}); } // its meeting notes
  }
  for (const k of all) await fb.removeItem("projects", k.id); // the project and its sub-projects
}
const archiveRoots = () => state.archive.filter((p) => !p.parent || !state.archive.some((q) => q.id === p.parent)).sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")));
function viewArchive() {
  const roots = archiveRoots(), senior = isSenior();
  const row = (p) => {
    const kids = descendants(p.id), ids = new Set([p.id, ...kids.map((k) => k.id)]);
    const cps = state.allTasks.filter((t) => ids.has(t.projectId)).length, nts = state.notes.filter((n) => ids.has(n.project)).length;
    return `<li><div class="row"><span><strong>${esc(p.parent ? projName(p) : p.name)}</strong><div class="muted">${p.completedAt ? "Completed " + fmt(new Date(p.completedAt)) + " · " : ""}${kids.length} sub-project${kids.length === 1 ? "" : "s"} · ${cps} checkpoint${cps === 1 ? "" : "s"} · ${nts} note${nts === 1 ? "" : "s"}</div></span>
      <span><button class="btn sm" data-a="arch-reopen" data-id="${esc(p.id)}">Bring back</button> ${senior ? `<button class="btn sm del" data-a="arch-del" data-id="${esc(p.id)}">Delete</button>` : ""}</span></div></li>`;
  };
  return `<p class="muted"><a href="#projects">← Projects</a></p><div class="row"><h1>Project archive</h1>${senior && roots.length ? `<button class="btn sm del" data-a="arch-clear">Clear all (${roots.length})</button>` : ""}</div>
  ${tip("Completed projects wait here. Deleting one is permanent: it removes the project, its sub-projects, checkpoints, chat and linked meeting notes, which frees up space. Only senior officers can delete.")}
  <div class="card">${roots.length ? `<ul class="list">${roots.map(row).join("")}</ul>` : `<p class="empty">Nothing here yet. Use "Mark completed" on a project to move it here.</p>`}</div>`;
}
async function archAction(a, b) {
  const p = state.archive.find((x) => x.id === b.dataset.id);
  try {
    if (a === "arch-reopen" && p) for (const k of [p, ...descendants(p.id)]) await fb.updateItem("projects", k.id, { completed: false, completedAt: "" });
    else if (a === "arch-del" && p) {
      const kids = descendants(p.id);
      if (!confirm(`DELETE "${p.name}" for good?\n\nThis permanently removes the project${kids.length ? `, its ${kids.length} sub-project${kids.length === 1 ? "" : "s"}` : ""}, all of its checkpoints, its chat and its linked meeting notes. It can't be undone.`)) return;
      await deleteProjectTree(p);
    } else if (a === "arch-clear") {
      const roots = archiveRoots(), total = state.archive.length;
      if (!roots.length) return;
      if (!confirm(`⚠️ WARNING: you are about to DELETE EVERYTHING in the archive.\n\n${roots.length} project${roots.length === 1 ? "" : "s"} (${total} counting sub-projects) will be erased, along with every checkpoint, chat message and linked meeting note that belongs to them. This can't be undone.`)) return;
      if ((prompt("Type DELETE (in capital letters) to erase the whole archive.") || "").trim() !== "DELETE") { alert("Nothing was deleted."); return; }
      for (const p0 of roots) await deleteProjectTree(p0);
      alert("The archive is empty.");
    }
  } catch (err) { alert("Could not finish: " + err.message + ". Anything already removed stays removed; run it again to continue."); }
}

async function taskAction(a, b) {
  const t = state.tasks.find((x) => x.id === b.dataset.id), p = projOf(b.dataset.p || t?.projectId), at = () => new Date().toISOString();
  const entry = (to, toTeam, note) => ({ by: me(), to, toTeam, at: at(), note });
  try {
    if (a === "task-add") openForm("New checkpoint", taskFields(), async (v) => { await fb.addItem("tasks", { projectId: p.id, ...v, done: false, history: [entry(v.assignee, v.team, "Added")] }); await ensureOnProject(p, v.assignee); });
    else if (a === "task-starter") {
      const due = parse(p.due);
      for (const m of C.milestones) await fb.addItem("tasks", { projectId: p.id, label: m.label, date: isoDate(addDays(due, -7 * m.weeks)), assignee: "", team: "", done: false, history: [entry("", "", "Added")] });
    }
    else if (a === "task-edit") openForm("Edit checkpoint", taskFields(t), async (v) => {
      const moved = v.assignee !== (t.assignee || "") || v.team !== (t.team || "");
      await fb.updateItem("tasks", t.id, { ...v, ...(moved ? { history: [...(t.history || []), entry(v.assignee, v.team, "Reassigned")] } : {}) });
      await ensureOnProject(p, v.assignee);
    });
    else if (a === "task-hand") openForm("Hand off", [
      { name: "assignee", label: "Hand it to", type: "select", value: "", options: [{ value: "", label: "(no one in particular)" }, ...peopleOpts()] },
      { name: "team", label: "…or to a team", type: "select", value: "", options: [{ value: "", label: "(no team)" }, ...teamOpts()] },
      { name: "note", label: "A note for them (optional)" },
    ], async (v) => {
      await fb.updateItem("tasks", t.id, { assignee: v.assignee, team: v.team, history: [...(t.history || []), entry(v.assignee, v.team, v.note)] });
      await ensureOnProject(p, v.assignee);
    });
    else if (a === "task-take") {
      await fb.updateItem("tasks", t.id, { assignee: me(), history: [...(t.history || []), entry(me(), t.team || "", "Took it")] });
      await ensureOnProject(p, me());
      if (!seenProjects().includes(p.id)) saveSeen([...seenProjects(), p.id]); // you took it, so you already know
    }
    else if (a === "task-tog") await fb.updateItem("tasks", t.id, t.done ? { done: false, doneAt: "", doneBy: "" } : { done: true, doneAt: at(), doneBy: me() });
    else if (a === "task-del") { if (confirm("Delete this checkpoint?")) await fb.removeItem("tasks", t.id); }
  } catch (err) { alert("Could not update: " + err.message); }
}


let noteFilter = { q: "", team: "", project: "" };
function viewNotes() {
  const list = state.notes.filter((n) => (!noteFilter.team || n.team === noteFilter.team) && (!noteFilter.project || n.project === noteFilter.project) && n.title.toLowerCase().includes(noteFilter.q.toLowerCase())).sort((a, b) => b.date.localeCompare(a.date));
  const groups = {};
  list.forEach((n) => { const k = parse(n.date).toLocaleDateString(undefined, { month: "long", year: "numeric" }); (groups[k] = groups[k] || []).push(n); });
  const sel = (id, opts, v, ph) => `<select id="${id}"><option value="">${ph}</option>${opts.map((o) => `<option value="${esc(o.value)}" ${o.value === v ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`;
  return `<div class="row"><h1>Meeting notes</h1>${officerBtn("+ Add notes link", "addNote")}</div>
  <div class="tools"><input id="nq" placeholder="Search titles…" value="${esc(noteFilter.q)}">${sel("nt", teamOpts(true), noteFilter.team, "All teams")}${sel("np", state.projects.map((p) => ({ value: p.id, label: projName(p) })), noteFilter.project, "All projects")}</div>
  ${Object.entries(groups).map(([k, v]) => `<div class="card" style="margin-bottom:12px"><h2>${esc(k)}</h2><ul class="list">${v.map(noteLi).join("")}</ul></div>`).join("") || `<p class="empty">No matching notes.</p>`}`;
}

function viewCalendar() {
  if (!C.calendarId) return `<h1>Calendar</h1><p class="empty">Set <code>calendarId</code> in js/config.js to show your Google Calendar here.</p>`;
  const src = calSrc();
  return `<h1>Calendar</h1><iframe src="${src}" style="height:70vh" title="Calendar"></iframe>`;
}

function viewRequests() {
  return `<h1>Requests</h1><p class="muted">${esc(C.turnaround)}</p><div class="grid cols-2">${C.forms.map((f) => `<div class="card"><h2>${esc(f.name)}</h2><p>${esc(f.desc)}</p><a class="btn pri" target="_blank" rel="noopener" href="${url(f.url)}">Open form</a>${f.embed ? `<iframe src="${url(f.embed)}" style="height:520px;margin-top:12px" title="${esc(f.name)}"></iframe>` : ""}</div>`).join("")}</div>`;
}

const noteFields = (v = {}) => [{ name: "title", label: "Title", required: true, ph: "Media sync", value: v.title }, { name: "date", label: "Meeting date", type: "date", required: true, value: v.date }, { name: "team", label: "Team", type: "select", options: teamOpts(true), value: v.team }, { name: "project", label: "Project (optional)", type: "select", value: v.project, options: [{ value: "", label: "—" }, ...state.projects.map((p) => ({ value: p.id, label: projName(p) }))] }, { name: "url", label: "Notes link (Google Doc). Optional if you add slides.", type: "url", value: v.url }, { name: "slides", label: "Slides link (Canva, Google Slides…). Optional if you add notes.", type: "url", value: v.slides }, { name: "share", label: "Who can see this", type: "select", value: shareOf(v), options: [{ value: "officers", label: "Officers only" }, { value: "slides", label: "Members can see the slides link only" }, { value: "all", label: "Members can see the notes and slides links" }] }];

// ---------- Meeting notes: who can see what ----------
// Each note has a "share" setting: "officers" (only officers), "slides" (members see the slides link only), or "all"
// (members see the notes and slides links). Older notes tagged public count as "all".
// Members never read the notes themselves. They read publicNotes, a copy holding only what an officer chose to share.
const shareOf = (n) => n.share || (n.public ? "all" : "officers");
const SHARE_LABEL = { officers: ["officers only", "#555"], slides: ["members: slides", "#8b2a33"], all: ["members: notes + slides", "#2f6b4f"] };
const shareChip = (n) => { const [t, c] = SHARE_LABEL[shareOf(n)]; return ` <span class="chip" style="--c:${c}">${t}</span>`; };
const mirrorOf = (n) => {
  const s = shareOf(n), url = s === "all" ? n.url || "" : "", slides = s === "officers" ? "" : n.slides || "";
  return url || slides ? { title: n.title, date: n.date, team: n.team || "all", url, slides } : null;
};
const mirror = (id, n) => { const want = mirrorOf(n); return want ? fb.setItem("publicNotes", id, want) : fb.removeItem("publicNotes", id); };
// Runs once per officer visit: makes the member copies match the notes (covers notes made before this existed).
async function syncMirrors() {
  const same = (a, b) => ["title", "date", "team", "url", "slides"].every((k) => (a[k] || "") === (b[k] || ""));
  for (const n of state.notes) {
    const want = mirrorOf(n), have = state.publicNotes.find((p) => p.id === n.id);
    if (!want && have) await fb.removeItem("publicNotes", n.id);
    else if (want && (!have || !same(have, want))) await fb.setItem("publicNotes", n.id, want);
  }
  for (const p of state.publicNotes) if (!state.notes.some((n) => n.id === p.id)) await fb.removeItem("publicNotes", p.id);
}
// Saves a meeting note. It needs a notes link or a slides link, at least one.
const saveNote = (id) => async (v) => {
  if (!v.url && !v.slides) throw new Error("Add a notes link or a slides link.");
  if (id) await fb.updateItem("notes", id, v); else id = (await fb.addItem("notes", v)).id;
  await mirror(id, v);
};
const pubNoteLi = (n) => `<li><div class="row"><span><a target="_blank" rel="noopener" href="${url(n.url || n.slides)}"><strong>${esc(n.title)}</strong></a>${n.url && n.slides ? ` <a class="btn sm" target="_blank" rel="noopener" href="${url(n.slides)}">Slides</a>` : ""} ${chip(n.team)}</span><span class="muted">${fmt(parse(n.date))}</span></div></li>`;

// ---------- Google Drive ----------
const drv = { stack: [{ id: drive.rootId(), name: drive.rootName() }], files: [], q: "", loading: false, error: "", need: true };
const ICON = { [drive.FOLDER]: "📁", [drive.TYPES.doc]: "📄", [drive.TYPES.sheet]: "📊", [drive.TYPES.slides]: "📽️", "application/vnd.google-apps.form": "📝", "application/pdf": "📕" };
async function loadDrive(show = true) {
  drv.loading = true; drv.error = "";
  if (show) render();
  try { drv.files = await drive.list(drv.stack[drv.stack.length - 1].id, drv.q); }
  catch (e) { drv.error = e.message === "expired" ? "Your Drive connection expired. Please reconnect." : e.message; drv.files = []; }
  drv.loading = false; render();
}
function viewDrive() {
  if (C.driveMode !== "oauth" && fb.configured) {
    const id = C.driveRootId;
    return `<h1>Drive</h1>` + (id ? `<p class="muted">Shows the files your own Google account can access. <a target="_blank" rel="noopener" href="https://drive.google.com/drive/folders/${esc(id)}">Open in Drive</a></p><iframe src="https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}#list" style="height:70vh" title="Drive folder"></iframe>` : `<p class="empty">Set <code>driveRootId</code> in js/config.js to show your Drive folder here.</p>`);
  }
  if (!drive.connected()) return `<h1>Drive</h1><div class="card"><p>Connect Google Drive to browse and manage the org's shared files here. You'll only see and change what your own Google account already has access to.</p><button class="btn pri" data-a="drv-connect">Connect Google Drive</button>${tip(`Google will ask for permission. You can revoke it anytime at myaccount.google.com/permissions.`)}</div>`;
  const crumbs = drv.stack.map((s, i) => `<a href="#drive" data-a="drv-crumb" data-i="${i}">${esc(s.name)}</a>`).join(" / ");
  const rows = drv.files.map((f) => {
    const isF = f.mimeType === drive.FOLDER, n = esc(f.name);
    return `<li><div class="row"><span>${ICON[f.mimeType] || "📎"} ${isF ? `<a href="#drive" data-a="drv-open" data-id="${esc(f.id)}" data-n="${n}"><strong>${n}</strong></a>` : `<a target="_blank" rel="noopener" href="${url(f.webViewLink)}"><strong>${n}</strong></a>`}
      <span class="muted">${f.modifiedTime ? fmt(new Date(f.modifiedTime)) : ""}</span></span>
      <span>${isF ? "" : `<button class="btn sm" data-a="drv-prev" data-l="${esc(f.webViewLink)}">Preview</button> `}${!isF && state.officer && f.mimeType === drive.TYPES.doc ? `<button class="btn sm" data-a="drv-note" data-n="${n}" data-l="${esc(f.webViewLink)}">Log as meeting note</button> ` : ""}<button class="btn sm" data-a="drv-rename" data-id="${esc(f.id)}" data-n="${n}">Rename</button> <button class="btn sm del" data-a="drv-trash" data-id="${esc(f.id)}">Trash</button></span></div></li>`;
  }).join("");
  return `<div class="row"><h1>Drive</h1><span class="muted">Opens in Google Docs/Sheets to edit</span></div>
  <p>${crumbs}</p>
  <div class="tools"><input id="dq" placeholder="Search this folder (press Enter)…" value="${esc(drv.q)}">
    ${["doc", "sheet", "slides", "folder"].map((t) => `<button class="btn sm" data-a="drv-new" data-t="${t}">+ ${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
    <button class="btn sm" data-a="drv-refresh">Refresh</button></div>
  ${drv.error ? `<div class="banner">${esc(drv.error)} <button class="btn sm" data-a="drv-connect">Reconnect</button></div>` : ""}
  <div class="card">${drv.loading ? `<p class="empty">Loading…</p>` : rows ? `<ul class="list">${rows}</ul>` : `<p class="empty">This folder is empty.</p>`}</div>`;
}
async function driveAction(a, b) {
  const top = drv.stack[drv.stack.length - 1];
  try {
    if (a === "drv-connect") { await drive.connect(); drv.need = true; render(); }
    else if (a === "drv-open") { drv.stack.push({ id: b.dataset.id, name: b.dataset.n }); drv.q = ""; await loadDrive(); }
    else if (a === "drv-crumb") { drv.stack = drv.stack.slice(0, Number(b.dataset.i) + 1); drv.q = ""; await loadDrive(); }
    else if (a === "drv-refresh") await loadDrive();
    else if (a === "drv-new") {
      const t = b.dataset.t, name = prompt("Name for the new " + t + ":"); if (!name?.trim()) return;
      await drive.create(name.trim(), drive.TYPES[t], top.id); await loadDrive();
    } else if (a === "drv-rename") {
      const name = prompt("New name:", b.dataset.n); if (!name?.trim() || name === b.dataset.n) return;
      await drive.rename(b.dataset.id, name.trim()); await loadDrive();
    } else if (a === "drv-trash") {
      if (!confirm("Move this to the Drive trash? You can restore it from Drive for 30 days.")) return;
      await drive.trash(b.dataset.id); await loadDrive();
    } else if (a === "drv-prev") {
      const link = b.dataset.l, pv = link.replace(/\/(edit|view)(\?.*)?$/, "/preview");
      $("#dform").onsubmit = null;
      $("#dform").innerHTML = `<div class="row"><h2>Preview</h2><span><a class="btn sm" target="_blank" rel="noopener" href="${url(link)}">Open in Google</a> <button type="button" class="btn sm" id="cancel">Close</button></span></div><iframe src="${url(pv)}" style="height:60vh;margin-top:10px" title="Preview"></iframe>`;
      $("#cancel").onclick = () => $("#dlg").close(); $("#dlg").style.maxWidth = "900px"; $("#dlg").showModal();
    } else if (a === "drv-note") {
      $("#dlg").style.maxWidth = "";
      openForm("Add meeting notes", noteFields({ title: b.dataset.n, url: b.dataset.l, date: new Date().toISOString().slice(0, 10) }), saveNote());
    }
  } catch (err) { drv.loading = false; drv.error = err.message === "expired" ? "Your Drive connection expired. Please reconnect." : err.message; render(); }
}

// ---------- People (officers approve members) ----------
// One entry per person, even if their email is saved in different capitals or with a stray space.
// When there are several records for one person, the one that has a name wins over an email-only one.
const key = (id) => id.trim().toLowerCase();
const dedupe = (list) => {
  const best = new Map();
  for (const d of list) { const k = key(d.id), cur = best.get(k); if (!cur || (!cur.name && d.name)) best.set(k, d); }
  return [...best.values()];
};
function rebuildDir() {
  const names = new Map([...state.members, ...state.officers].filter((d) => d.name).map((d) => [key(d.id), d.name]));
  state.users = dedupe(state.officers).map((d) => ({ email: key(d.id), name: d.name || names.get(key(d.id)) || d.id }));
}
// "Jane Doe jane@utexas.edu", "jane@utexas.edu" or "Jane <jane@utexas.edu>", one per line. Returns valid people and the lines it couldn't read.
// ---------- Officer levels ----------
// Senior officers have full access. Junior officers can do only what the senior officers of their team allow
// (set on the team's page). The officer titled "President" decides everyone's title, level and team, and who is an officer.
// No level set = senior, so officers from before levels existed keep full access. (The database rules enforce all of this.)
const DEFAULT_TITLES = ["President", "Vice President", "Treasurer", "Secretary"]; // teams are added to the Role dropdown automatically
const titles = () => { const t = C.officerTitles?.length ? C.officerTitles : DEFAULT_TITLES; return t.includes("President") ? t : ["President", ...t]; };
const myOfficer = () => state.officers.find((o) => key(o.id) === me());
const isPresident = () => state.officer && myOfficer()?.title === "President";
const isSenior = () => state.officer && (isPresident() || myOfficer()?.level !== "junior");
const isJunior = () => state.officer && !isSenior();
const myTeam = () => myOfficer()?.team || "";
const manages = (team) => isPresident() || (isSenior() && (myTeam() === "" || myTeam() === team)); // president, or a senior officer of this team (or of no single team)
const juniorCan = (perm, team) => isJunior() && !!team && myTeam() === team && !!state.teamPerms[team]?.[perm];
const canDates = (p) => isSenior() || juniorCan("editProjects", p.owner); // edit a project's dates and checkpoints
const canRoster = (team) => manages(team) || juniorCan("manageTeam", team); // add officers to a team

const LEVELS = [{ value: "senior", label: "Senior officer (full access)" }, { value: "junior", label: "Junior officer (only what their team's senior officers allow)" }];
// One Role dropdown holds the organization-level roles (President, Treasurer…) AND every team.
// Picking a team puts the officer on that team; picking a role clears the team. (Stored as the officer's title and team.)
const roleValue = (o) => (o.title === "President" ? "title:President" : o.team ? "team:" + o.team : o.title ? "title:" + o.title : "");
const splitRole = (v) => (v.startsWith("team:") ? { title: "", team: v.slice(5) } : v.startsWith("title:") ? { title: v.slice(6), team: "" } : { title: "", team: "" });
const roleLabel = (o) => { const v = roleValue(o); return v.startsWith("team:") ? C.teams.find((t) => t.id === v.slice(5))?.name || v.slice(5) : v.slice(6); };
const roleOpts = (o = {}) => {
  const cur = roleValue(o);
  const opts = [{ value: "", label: "(no role)" }, ...titles().map((t) => ({ value: "title:" + t, label: t })), ...C.teams.map((t) => ({ value: "team:" + t.id, label: t.name }))];
  return cur && !opts.some((x) => x.value === cur) ? [...opts, { value: cur, label: roleLabel(o) }] : opts; // keep a role that's no longer in the lists
};
const officerFields = (o = {}, isSelf = false, defLevel = "senior") => [
  { name: "role", label: "Role (an organization role, or a team)", type: "select", value: roleValue(o), options: roleOpts(o) },
  ...(isSelf ? [] : [{ name: "level", label: "Level", type: "select", value: o.level || defLevel, options: LEVELS }]),
];

// "Jane Doe jane@utexas.edu", "jane@utexas.edu" or "Jane <jane@utexas.edu>", one per line. Returns valid people and the lines it couldn't read.
const parsePeople = (text) => {
  const ok = [], bad = [];
  for (const line of text.split(/[\n;]+/)) {
    if (!line.trim()) continue;
    const m = line.match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/);
    if (!m) { bad.push(line.trim()); continue; }
    const email = m[0].toLowerCase();
    ok.push({ email, name: line.replace(m[0], "").replace(/[<>,"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || email.split("@")[0] });
  }
  return { ok, bad };
};
const SENIOR_WARNING = "A senior officer can edit almost everything, approve people, and see the text-alert phone list. Make them a senior officer?";

function viewPeople() {
  if (!isSenior()) return `<p class="empty">Senior officers only.</p>`;
  const pres = isPresident();
  const uniq = dedupe; // same email in different capitals = one person
  const offs = uniq(state.officers), mems = uniq(state.members);
  const have = new Set([...offs, ...mems].map((d) => key(d.id))), offIds = new Set(offs.map((o) => key(o.id)));
  const names = new Map([...mems, ...offs].filter((d) => d.name).map((d) => [key(d.id), d.name])); // so an email-only record can borrow the person's name
  const pending = uniq(state.signups).filter((u) => !have.has(key(u.id))).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const members = mems.filter((m) => !offIds.has(key(m.id))).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const who = (d, n) => `<span style="display:flex;gap:10px;align-items:center">${av(n || d.name || d.id)}<span><strong>${esc(n || d.name || d.id)}</strong><div class="muted">${esc(d.id)}</div></span></span>`;
  const src = (o) => o.source === "slack" ? ' <span class="chip" style="--c:#10204a">via Slack</span>' : o.source === "hub" ? ' <span class="chip" style="--c:#2f6b4f">added here</span>' : ' <span class="chip" style="--c:#555">set in Firebase</span>';
  const sel = (o, f, opts, v, dis) => `<select data-off="${esc(o.id)}" data-f="${f}" ${dis ? "disabled" : ""} aria-label="${f}" style="width:auto;padding:4px 8px;font-size:.85rem">${opts.map((x) => `<option value="${esc(x.value)}" ${x.value === v ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select>`;
  const lv = (o) => (o.level === "junior" ? "junior" : "senior");
  const offRow = (o) => {
    const self = key(o.id) === me(), label = o.name || names.get(key(o.id)) || o.id;
    // Only the president gets dropdowns. Everyone else sees the same information as plain labels.
    const controls = pres
      ? `<span style="display:flex;gap:6px;flex-wrap:wrap">${sel(o, "role", roleOpts(o), roleValue(o), false)}${sel(o, "level", [{ value: "senior", label: "Senior" }, { value: "junior", label: "Junior" }], lv(o), self)}</span>`
      : `<span>${roleLabel(o) ? `<span class="chip" style="--c:#555">${esc(roleLabel(o))}</span>` : ""}<span class="chip" style="--c:${lv(o) === "junior" ? "#8b2a33" : "#10204a"}">${lv(o)}</span></span>`;
    const btns = pres && !self ? `<span><button class="btn sm" data-a="ppl-demote" data-id="${esc(o.id)}" data-n="${esc(label)}">Make member</button> <button class="btn sm del" data-a="ppl-rm-officer" data-id="${esc(o.id)}">Remove</button></span>` : "";
    return `<li><div class="row"><span><strong>${esc(label)}</strong>${src(o)}<div class="muted">${esc(o.id)}</div></span>${controls}${btns}</div></li>`;
  };
  const blockedCard = pres ? `<div class="card"><h2>Removed from Slack sync <span class="badge">${state.blocked.length}</span></h2><p class="muted">Officers you removed who are still in Slack. They won't be added back automatically.</p>${state.blocked.length ? `<ul class="list">${state.blocked.map((x) => `<li><div class="row"><span><strong>${esc(x.name || x.id)}</strong><div class="muted">${esc(x.id)}</div></span><button class="btn sm" data-a="ppl-unblock" data-id="${esc(x.id)}">Allow again</button></div></li>`).join("")}</ul>` : `<p class="empty">No one.</p>`}</div>` : "";
  const noPres = !offs.some((o) => o.title === "President");
  return `<div class="row"><h1>People</h1><span>${pres ? officerBtn("+ Add officers", "ppl-add", 'data-role="officer"') : ""} ${officerBtn("+ Add members", "ppl-add", 'data-role="member"')}</span></div>
  ${noPres ? `<div class="banner">No one has the <strong>President</strong> role yet. Until someone does, nobody can add or remove officers or change their role, level or team. Once, in the Firebase console, open Firestore &gt; <code>officers</code> &gt; the president's email &gt; add a field <code>title</code> with the text <code>President</code>. After that it all happens here.</div>` : ""}
  <p class="muted">Add people by email so they skip the waiting line, or approve people who signed in on their own. <strong>Members</strong> see the member home page, calendar and profile. <strong>Officers</strong> see everything, and only the <strong>President</strong> can add officers or change an officer's role, level or team.</p>
  <div class="grid cols-2">
   <div class="card"><h2>Waiting for approval <span class="badge">${pending.length}</span></h2>
    ${pending.length ? `<ul class="list">${pending.map((u) => `<li><div class="row">${who(u)}<span><button class="btn pri sm" data-a="ppl-approve" data-id="${esc(u.id)}" data-n="${esc(u.name || "")}">Member</button> ${pres ? `<button class="btn sm" data-a="ppl-approve-officer" data-id="${esc(u.id)}" data-n="${esc(u.name || "")}">Officer</button> ` : ""}<button class="btn sm del" data-a="ppl-decline" data-id="${esc(u.id)}">Decline</button></span></div></li>`).join("")}</ul>` : `<p class="empty">No one is waiting.</p>`}
    <p class="muted">Decline just clears the request. They'll reappear if they sign in again.</p></div>
   <div class="card"><h2>Members <span class="badge">${members.length}</span></h2>
    ${members.length ? `<ul class="list">${members.map((m) => `<li><div class="row">${who(m)}<span>${pres ? `<button class="btn sm" data-a="ppl-promote" data-id="${esc(m.id)}" data-n="${esc(m.name || "")}">Make officer</button> ` : ""}<button class="btn sm del" data-a="ppl-remove" data-id="${esc(m.id)}">Remove</button></span></div></li>`).join("")}</ul>` : `<p class="empty">No members yet.</p>`}</div>
   ${smsListCard()}
   <div class="card"><h2>Officers <span class="badge">${offs.length}</span></h2><ul class="list">${offs.map(offRow).join("")}</ul>
    ${tip(`Senior officers have full access. Junior officers can do only what their team's senior officers allow (set on the team's page). New officers from Slack start as junior. ${pres ? "You're the President, so you can change all of this." : "Only the President can change these."}`)}</div>
   ${blockedCard}
  </div>`;
}
async function peopleAction(a, b) {
  const id = b.dataset.id, name = (b.dataset.n || id || "").slice(0, 40), by = me();
  const addMember = (e, n) => fb.setItem("members", e, { email: e, name: n, approvedBy: by });
  const addOfficer = (e, n, x = {}) => fb.setItem("officers", e, { name: n, source: "hub", addedBy: by, title: x.title || "", level: x.level || "junior", team: x.team || "" });
  const found = (e) => state.officers.find((x) => key(x.id) === key(e));
  // Removing someone who came from Slack would be undone the next time they sign in, so the president's removal is remembered.
  const blockIfSlack = async (e) => { const o = found(e); if (o?.source === "slack") await fb.setItem("blockedOfficers", key(e), { by, name: o.name || e }); };
  try {
    if (a === "ppl-approve") await addMember(id, name);
    else if (a === "ppl-approve-officer" || a === "ppl-promote") openForm("Make an officer", officerFields({}, false, "junior"), async (v) => {
      if (v.level === "senior" && !confirm(SENIOR_WARNING)) return;
      await addOfficer(id, name, { level: v.level, ...splitRole(v.role) });
      if (a === "ppl-promote") await fb.removeItem("members", id);
    });
    else if (a === "ppl-demote") { if (confirm("Make this person a regular member? They'll lose officer access.")) { await blockIfSlack(id); await addMember(id, name); await fb.removeItem("officers", id); } }
    else if (a === "ppl-rm-officer") {
      const fromSlack = found(id)?.source === "slack";
      if (confirm("Remove this officer? They lose all access." + (fromSlack ? " They came from Slack, so they also won't be added back automatically. You can undo that under Removed from Slack sync." : ""))) { await blockIfSlack(id); await fb.removeItem("officers", id); }
    }
    else if (a === "ppl-unblock") await fb.removeItem("blockedOfficers", id);
    else if (a === "ppl-decline") { if (confirm("Clear this request?")) await fb.removeItem("users", id); }
    else if (a === "ppl-remove") { if (confirm("Remove this member? They'll lose access until approved again.")) await fb.removeItem("members", id); }
    else if (a === "ppl-add") {
      const role = b.dataset.role === "officer" ? "officer" : "member";
      openForm(role === "officer" ? "Add officers" : "Add members", [
        { name: "people", label: "Emails, one per line. Put a name before the email if you like (Jane Doe jane@utexas.edu).", type: "textarea", rows: 8 },
        ...(role === "officer" ? officerFields({}, false, "junior") : []),
      ], async (v) => {
        const { ok, bad } = parsePeople(v.people);
        if (!ok.length) throw new Error("No email addresses found.");
        if (role === "officer" && v.level === "senior" && !confirm(SENIOR_WARNING.replace("them a senior officer", "everyone on this list a senior officer"))) return;
        const isO = new Set(state.officers.map((o) => key(o.id))), isM = new Set(state.members.map((m) => key(m.id))), skipped = [];
        let added = 0;
        for (const p of ok) {
          if (role === "officer" ? isO.has(p.email) : isO.has(p.email) || isM.has(p.email)) { skipped.push(p.email); continue; } // never overwrite someone's existing record or nickname
          if (role === "officer") await addOfficer(p.email, p.name, { level: v.level, ...splitRole(v.role) }); else await addMember(p.email, p.name);
          added++;
        }
        alert(`Added ${added}.` + (skipped.length ? `\nAlready here, left alone: ${skipped.join(", ")}.` : "") + (bad.length ? `\nCouldn't read: ${bad.join("; ")}.` : "") + "\nThey can sign in with that Google email and go straight in.");
      });
    }
  } catch (err) { alert("Could not update: " + err.message); }
}

// ---------- Teams: who's on the team, and what its junior officers are allowed to do ----------
function teamRosterCards(t) {
  if (!state.officer) return "";
  const roster = dedupe(state.officers).filter((o) => (o.team || "") === t.id), mine = canRoster(t.id), perms = state.teamPerms[t.id] || {};
  const tag = (o) => `${o.title ? `<span class="chip" style="--c:#555">${esc(o.title)}</span>` : ""}<span class="chip" style="--c:${o.level === "junior" ? "#8b2a33" : "#10204a"}">${o.level === "junior" ? "junior" : "senior"}</span>`;
  return `<div class="card"><div class="row"><h2>Team officers</h2>${mine ? `<button class="btn pri sm" data-a="team-add" data-team="${esc(t.id)}">+ Add officer</button>` : ""}</div>
    ${roster.length ? `<ul class="list">${roster.map((o) => `<li><div class="row"><span><strong>${esc(o.name || o.id)}</strong> ${tag(o)}</span>${mine ? `<button class="btn sm del" data-a="team-rm" data-team="${esc(t.id)}" data-id="${esc(o.id)}">Remove</button>` : ""}</div></li>`).join("")}</ul>` : `<p class="empty">No officers on this team yet.</p>`}</div>
  ${manages(t.id) ? `<div class="card"><div class="row"><h2>Junior officer permissions</h2><button class="btn sm" data-a="team-perms" data-team="${esc(t.id)}">Edit</button></div><p class="muted">Junior officers on ${esc(t.name)} can do only what you allow here.</p><ul class="list"><li>${perms.editProjects ? "✅" : "⬜"} Edit the dates and checkpoints of projects that ${esc(t.name)} owns</li><li>${perms.manageTeam ? "✅" : "⬜"} Add officers to the team and remove them</li></ul></div>` : ""}`;
}
async function teamAction(a, b) {
  const team = b.dataset.team, id = b.dataset.id;
  try {
    if (a === "team-add") {
      // A junior officer can only pick up officers who are on no team yet. Senior officers can move anyone.
      const cand = dedupe(state.officers).filter((o) => (o.team || "") !== team && (isJunior() ? !o.team : true));
      if (!cand.length) { alert("There's no one to add."); return; }
      openForm("Add an officer to this team", [{ name: "who", label: "Officer", type: "select", options: cand.map((o) => ({ value: o.id, label: (o.name || o.id) + (o.team ? ` (now on ${C.teams.find((x) => x.id === o.team)?.name || o.team})` : "") })) }], (v) => fb.updateItem("officers", v.who, { team }));
    } else if (a === "team-rm") { if (confirm("Take this officer off the team?")) await fb.updateItem("officers", id, { team: "" }); }
    else if (a === "team-perms") {
      const p = state.teamPerms[team] || {};
      openForm("Junior officer permissions", [
        { name: "editProjects", label: "Edit the dates and checkpoints of this team's projects", type: "check", value: !!p.editProjects },
        { name: "manageTeam", label: "Add officers to the team and remove them", type: "check", value: !!p.manageTeam },
      ], (v) => fb.setItem("teamPerms", team, v));
    }
  } catch (err) { alert("Could not update: " + err.message); }
}

// ---------- Text alerts (consent capture + officer export) ----------
// ---------- Nickname: the name other members see ----------
const myName = () => state.nick || state.user.displayName || me();
const nickInner = () => `<h2>Your nickname</h2><p class="muted">This is the name other members see. You can change it any time under Profile.</p>
  <form id="nickform" class="row" style="flex-wrap:nowrap"><input name="nick" required maxlength="40" placeholder="Nickname" value="${esc(state.nick)}"><button class="btn pri">Save</button></form>
  ${state.nick ? `<p class="muted">Currently shown as <strong>${esc(state.nick)}</strong>.</p>` : ""}`;
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "nickform") return;
  e.preventDefault();
  const name = e.target.elements.nick.value.trim().slice(0, 40);
  if (!name) return;
  try {
    await fb.updateItem("users", me(), { name });
    // keep the member directory and text-alert record in step; a failure here doesn't undo the nickname
    const extra = [];
    if (!state.pending) extra.push(fb.updateItem(state.officer ? "officers" : "members", me(), { name }));
    if (state.sms) extra.push(fb.updateItem("smsConsent", me(), { name }));
    if (!state.pending) extra.push(fb.mergeItem("directory", me(), { name }));
    await Promise.allSettled(extra);
    state.nick = name;
    if (state.pending) $("#nickcard").innerHTML = nickInner(); else render();
  } catch (err) { alert("Could not save: " + err.message); }
});

const normPhone = (s) => { const d = String(s).replace(/\D/g, ""); return d.length === 10 ? "+1" + d : d.length === 11 && d[0] === "1" ? "+" + d : null; };
const disclosure = () => C.sms.disclosure.replace("{org}", C.orgName);
function smsInner() {
  if (!C.sms?.enabled) return "";
  const s = state.sms;
  if (s && s.consent) return `<h2>Text alerts: on</h2><p>We'll text <strong>${esc(s.phone)}</strong>. You agreed on ${new Date(s.consentedAt).toLocaleDateString()}.</p><button class="btn sm del" data-a="sms-stop">Turn off text alerts</button>`;
  return `<h2>Text alerts <span class="muted">(optional)</span></h2>${s && s.optedOutAt ? `<p class="muted">Text alerts are currently off.</p>` : ""}
  <form id="smsform"><label>Mobile number (US)<input name="phone" type="tel" placeholder="(512) 555-0123" required value="${esc(s?.phone || "")}"></label>
  <label class="inline" style="align-items:flex-start;margin-top:10px"><input type="checkbox" name="agree" required style="margin-top:4px"><span>${esc(disclosure())}</span></label>
  <button class="btn pri" style="margin-top:10px">Sign up for texts</button></form>`;
}
const refreshSms = () => { if (state.pending) $("#smscard").innerHTML = smsInner(); else render(); };
function viewProfile() {
  return `<h1>Profile</h1><div class="card"><strong>${esc(myName())}</strong><div class="muted">${esc(state.user.email)} · ${state.officer ? "officer" : "member"}</div></div>
  <div class="card" style="margin-top:16px">${nickInner()}</div>
  ${C.sms?.enabled ? `<div class="card" id="smscard" style="margin-top:16px">${smsInner()}</div>` : ""}`;
}
// Only approved people count: anyone can type someone else's number, and nothing here can prove who owns it.
const optIns = () => {
  const ok = new Set([...state.members, ...state.officers].map((d) => key(d.id)));
  return state.smsList.filter((x) => x.consent && ok.has(key(x.id))).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
};
function smsListCard() {
  if (!C.sms?.enabled) return "";
  const on = optIns();
  return `<div class="card"><h2>Text alerts list <span class="badge">${on.length}</span></h2>
  ${tip(`Approved people who ticked the opt-in box, each with a saved record of when and what they agreed to. We can't check who owns a number, so have your texting service send a confirmation text ("Reply YES") before the first real message.`)}
  ${on.length ? `<ul class="list" style="max-height:260px;overflow:auto">${on.map((x) => `<li><div class="row"><span><strong>${esc(x.name || x.id)}</strong> <span class="muted">${esc(x.phone)}</span></span><button class="btn sm del" data-a="sms-optout" data-id="${esc(x.id)}">Mark STOP</button></div></li>`).join("")}</ul>` : `<p class="empty">No one has opted in yet.</p>`}
  <button class="btn sm" data-a="sms-csv">Download CSV</button> <button class="btn sm" data-a="sms-copy">Copy numbers</button>
  ${tip(`This site can't send texts itself. Upload the list to your texting service. If someone replies STOP, click "Mark STOP" here too so they drop off the list.`)}</div>`;
}
async function smsAction(a, b) {
  try {
    const stamp = new Date().toISOString();
    if (a === "sms-stop") { if (!confirm("Turn off text alerts?")) return; await fb.updateItem("smsConsent", me(), { consent: false, optedOutAt: stamp }); state.sms = { ...state.sms, consent: false, optedOutAt: stamp }; refreshSms(); }
    else if (a === "sms-optout") { if (confirm("Mark this person as opted out of texts?")) await fb.updateItem("smsConsent", b.dataset.id, { consent: false, optedOutAt: stamp }); }
    else {
      const on = optIns();
      if (a === "sms-copy") { await navigator.clipboard.writeText(on.map((x) => x.phone).join("\n")); alert(on.length + " numbers copied."); }
      if (a === "sms-csv") {
        const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
        const csv = "name,email,phone,consented_at\n" + on.map((x) => [x.name, x.email, x.phone, x.consentedAt].map(q).join(",")).join("\n");
        const el = document.createElement("a"); el.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); el.download = "text-alerts-optins.csv"; el.click();
      }
    }
  } catch (err) { alert("Could not update: " + err.message); }
}
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "smsform") return;
  e.preventDefault();
  const phone = normPhone(e.target.elements.phone.value);
  if (!phone) { alert("Enter a valid 10-digit US mobile number."); return; }
  if (!e.target.elements.agree.checked) return;
  const data = { email: me(), name: myName(), phone, consent: true, disclosure: disclosure(), consentedAt: new Date().toISOString() };
  try { await fb.setItem("smsConsent", me(), data); state.sms = { id: me(), ...data }; refreshSms(); } catch (err) { alert("Could not save: " + err.message); }
});

// ---------- Start here (officers can edit the text) ----------
const DEFAULT_START = `## Welcome to {org}
This is the officer hub. Plans, decisions and links live here so nothing gets lost in chat.

## The tools and what each is for
- This hub: projects and who's doing what, team and project chats, meeting notes, requests and forms, announcements, links.
- Google Drive: our shared files (Drive tab).
- Google Calendar: meetings and deadlines (Calendar tab).
- Google Forms: media requests, event proposals and reimbursements (Requests tab).

## Where to put things
- A new event or task: make a project (Operations > Projects), choose its checkpoints, and say who does each one.
- Stuck waiting on someone? Open the project and hand the checkpoint off. Everyone can see who has it.
- Talking about a team or project: use its chat. Chatting with one person: Communications > Messages.
- Meeting notes: write them in a Google Doc, then add the link under Meeting notes.
- Something everyone should see: post an announcement on Home.

## Who to ask
- Hub or website problems: [add a name]
- Media requests: [add a name]
- Reimbursements and budget: [add a name]
- Event proposals: [add a name]
- Anything else: [add a name]`;
const startBody = () => state.pages.find((p) => p.id === "start")?.body ?? DEFAULT_START.replace("{org}", C.orgName);
// Tiny formatter: "## " heading, "- " bullet, links. Everything is escaped first.
const rich = (t) => esc(t).split("\n").map((l) => l.startsWith("## ") ? `<h3 style="margin-top:14px">${l.slice(3)}</h3>` : l.startsWith("- ") ? `<p style="margin:4px 0">• ${l.slice(2)}</p>` : l.trim() ? `<p>${l}</p>` : "").join("").replace(/(https?:\/\/[^\s<]+)/g, '<a target="_blank" rel="noopener" href="$1">$1</a>');
function viewStart() {
  return `<div class="row"><h1>Start here</h1>${officerBtn("Edit this page", "startEdit")}</div>
  <div class="card">${rich(startBody())}</div>`;
}

// Sends an officer announcement to Slack through the Worker. The hub copy is already saved by the time this runs.
async function postToSlack(a) {
  if (!fb.configured) return; // demo mode
  const r = await fetch(C.slack.endpoint.replace(/\/$/, "") + "/announce", { method: "POST", headers: { Authorization: "Bearer " + (await fb.idToken()), "Content-Type": "application/json" }, body: JSON.stringify({ title: a.title, body: a.body }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Error " + r.status);
}

// ---------- direct messages ----------
const me = () => state.user.email.toLowerCase();
const nameOf = (e) => state.users.find((u) => u.email === e)?.name || state.dir.find((u) => key(u.id) === e)?.name || e;
const getRead = (p) => { try { return Number(localStorage.getItem("read:" + p)) || 0; } catch { return 0; } };
const setRead = (p) => { try { localStorage.setItem("read:" + p, String(Date.now())); } catch {} };
const mt = (m) => ms(m.created) || Infinity;
const stamp = (m) => (m.created && mt(m) !== Infinity ? new Date(mt(m)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "sending…");
const ckey = (p) => key(p).replace(/\./g, "_"); // field names can't contain dots
const clearedAt = (p) => state.userState.cleared?.[ckey(p)] || 0;
function convos() {
  const g = {};
  state.messages.forEach((m) => { const o = m.participants.find((p) => p !== me()); if (o && mt(m) > clearedAt(o)) (g[o] = g[o] || []).push(m); }); // messages from before you deleted the conversation stay hidden
  Object.values(g).forEach((l) => l.sort((a, b) => mt(a) - mt(b)));
  return g;
}
const isUnread = (p, l) => { const last = l[l.length - 1]; return last.from !== me() && mt(last) > getRead(p); };
function unreadCount() {
  if (!state.user) return 0;
  const [r, arg] = (location.hash.slice(1) || "home").split("/");
  const viewing = r === "messages" && arg ? decodeURIComponent(arg) : "";
  const dms = state.officer ? Object.entries(convos()).filter(([p, l]) => viewing !== p && isUnread(p, l)).length : 0;
  return dms + state.groups.filter((g) => viewing !== "group:" + g.id && (groupUnread(g) || mentioned("group-" + g.id))).length;
}
// "Delete conversation" hides it for you only. The other person keeps their copy, and new messages show up again.
async function clearConversation(peer) {
  if (!confirm(`Delete this conversation for you? ${nameOf(peer)} keeps their copy, and any new messages will show up again.`)) return;
  const k = ckey(peer), t = Date.now();
  state.userState.cleared = { ...(state.userState.cleared || {}), [k]: t };
  location.hash = "#messages"; render();
  try { await fb.mergeItem("userState", me(), { cleared: { [k]: t } }); } catch (err) { alert("Couldn't save that: " + err.message); }
}

// ---------- Group chats: anyone approved can start one. The owner renames it and edits who is in it; others can only leave ----------
const groupOf = (id) => state.groups.find((g) => g.id === id);
const isOwner = (g) => !!g && key(g.owner || "") === me();
const groupArg = (arg) => (arg && decodeURIComponent(arg).startsWith("group:") ? decodeURIComponent(arg).slice(6) : "");
const groupUnread = (g) => { const l = state.groupLast[g.id]; return !!l && key(l.from || "") !== me() && mt(l) > getRead("group:" + g.id); };
// Everyone who has signed in to the hub: officers and members (from the shared name list), minus yourself.
function people() {
  const m = new Map();
  for (const u of state.dir) m.set(key(u.id), { email: key(u.id), name: u.name || u.id });
  for (const u of state.users) m.set(u.email, { email: u.email, name: u.name });
  m.delete(me());
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function personFields(g) {
  const ppl = people(), cur = g ? g.members.map(key).filter((e) => e !== key(g.owner)) : [];
  return [{ name: "picked", label: "People in this group", type: "people", value: cur, options: ppl.map((p) => ({ value: p.email, label: p.name + (ppl.filter((q) => q.name === p.name).length > 1 ? " (" + p.email + ")" : "") })) }];
}
const resolvePeople = (v) => [...new Set(v.picked)];
function groupHeader(g) {
  const own = isOwner(g);
  return `<div class="card"><div class="row"><h2>${esc(g.name)}</h2><span>${own ? `<button class="btn sm" data-a="grp-rename" data-id="${esc(g.id)}">Rename</button> <button class="btn sm" data-a="grp-people" data-id="${esc(g.id)}">People</button> <button class="btn sm del" data-a="grp-delete" data-id="${esc(g.id)}">Delete group</button>` : `<button class="btn sm del" data-a="grp-leave" data-id="${esc(g.id)}">Leave group</button>`}</span></div>
    <p class="muted">${g.members.map((e) => esc(key(e) === me() ? "you" : nameOf(key(e))) + (key(e) === key(g.owner) ? " (owner)" : "")).join(", ")}</p></div>`;
}
async function groupAction(a, b) {
  const g = groupOf(b.dataset.id);
  if (a === "grp-new") return openForm("New group chat", [{ name: "name", label: "Group name", required: true, ph: "Gala planning" }, ...personFields(null)], async (v) => {
    const members = [me(), ...resolvePeople(v).filter((e) => e !== me())].slice(0, 30);
    const r = await fb.addItem("groups", { name: v.name.slice(0, 60), owner: me(), members });
    location.hash = "#messages/" + encodeURIComponent("group:" + r.id);
  });
  if (!g) return;
  if (a === "grp-rename") return openForm("Rename group", [{ name: "name", label: "Group name", required: true, value: g.name }], (v) => fb.updateItem("groups", g.id, { name: v.name.slice(0, 60) }));
  if (a === "grp-people") return openForm("Add or remove people", personFields(g), (v) => fb.updateItem("groups", g.id, { members: [key(g.owner), ...resolvePeople(v).filter((e) => e !== key(g.owner))].slice(0, 30) }));
  if (a === "grp-leave" && confirm(`Leave "${g.name}"? You won't see it anymore unless the owner adds you back.`)) { location.hash = "#messages"; await fb.updateItem("groups", g.id, { members: g.members.filter((e) => key(e) !== me()) }).catch((err) => alert("Couldn't leave: " + err.message)); }
  if (a === "grp-delete" && confirm(`Delete "${g.name}" for everyone? All its messages are erased and this can't be undone.`)) { location.hash = "#messages"; await fb.deleteGroup(g.id).catch((err) => alert("Couldn't delete: " + err.message)); }
}

function viewMessages(arg) {
  const gid = groupArg(arg), grp = gid ? groupOf(gid) : null;
  const peer = arg && !gid ? decodeURIComponent(arg) : "", g = state.officer ? convos() : {};
  const groupList = [...state.groups].sort((a, b) => a.name.localeCompare(b.name));
  const groupsHtml = `<h3 style="margin-top:14px">Group chats</h3><button class="btn pri sm" data-a="grp-new">+ New group</button><ul class="list">${groupList.map((x) => `<li><a class="${x.id === gid ? "on" : ""}" href="#messages/${encodeURIComponent("group:" + x.id)}" style="text-decoration:none"><strong>${esc(x.name)}</strong>${x.id !== gid && mentioned("group-" + x.id) ? atBadge("group-" + x.id) : x.id !== gid && groupUnread(x) ? ' <span class="badge">new</span>' : ""}<div class="muted">${x.members.length} people${isOwner(x) ? " · you own it" : ""}</div></a></li>`).join("") || `<li class="empty">No group chats yet.</li>`}</ul>`;
  const right = grp ? `<div>${groupHeader(grp)}${chatCard("group-" + grp.id, "Chat", true)}</div>` : null;
  if (!state.officer) return `<h1>Messages</h1><div class="dm"><div class="card">${groupsHtml.replace('<h3 style="margin-top:14px">Group chats</h3>', "")}<p class="muted">Start a group with anyone in the org. You own the groups you start.</p></div>${right || `<div class="card"><p class="empty">Pick a group or start a new one.</p></div>`}</div>`;
  const list = Object.entries(g).sort((a, b) => mt(b[1][b[1].length - 1]) - mt(a[1][a[1].length - 1]));
  if (peer) setRead(peer);
  if (gid) setRead("group:" + gid);
  const thread = g[peer] || [];
  const others = state.users.filter((u) => u.email !== me());
  return `<h1>Messages</h1><div class="dm">
   <div class="card"><select id="dmnew"><option value="">+ New message…</option>${others.map((u) => `<option value="${esc(u.email)}">${esc(u.name)}</option>`).join("")}</select>
    <ul class="list">${list.map(([p, l]) => `<li><a class="${p === peer ? "on" : ""}" href="#messages/${encodeURIComponent(p)}" style="text-decoration:none"><strong>${esc(nameOf(p))}</strong>${p !== peer && isUnread(p, l) ? ' <span class="badge">new</span>' : ""}<div class="muted">${esc(l[l.length - 1].text.slice(0, 40))}</div></a></li>`).join("") || `<li class="empty">No conversations yet.</li>`}</ul>
    ${groupsHtml}<p class="muted">Direct messages are for officers. Group chats are for everyone.</p></div>
   ${right || `<div class="card">${peer ? `<div class="row"><h2>${esc(nameOf(peer))}</h2>${g[peer] ? `<button class="btn sm del" data-a="dm-clear" data-peer="${esc(peer)}">Delete conversation</button>` : ""}</div><div id="thread" class="thread">${thread.map((m) => `<div class="bubble ${m.from === me() ? "mine" : ""}">${esc(m.text)}<div class="muted">${stamp(m)}</div></div>`).join("") || `<p class="empty">Say hi 👋</p>`}</div>
     <form id="dmform" data-peer="${esc(peer)}" class="row" style="flex-wrap:nowrap;margin-top:10px"><input id="dmtext" name="text" autocomplete="off" maxlength="2000" placeholder="Write a message…"><button class="btn pri">Send</button></form>` : `<p class="empty">Pick a conversation or start a new one.</p>`}</div>`}</div>`;
}

// ---------- Team and project chats: only the people on the team or project, plus the President ----------
const canChatTeam = (id) => isPresident() || (state.officer && !!id && myTeam() === id);
const canChatProject = (p) => isPresident() || (state.officer && (onMe(p) || (!!myTeam() && (myTeam() === p.owner || (p.needsFrom || []).includes(myTeam())))));
const chatFor = (r, arg) => {
  if (r === "messages" && groupArg(arg)) return groupOf(groupArg(arg)) ? "group-" + groupArg(arg) : ""; // members too
  if (!state.officer || !arg) return "";
  const id = decodeURIComponent(arg);
  if (r === "teams") return team(id) && canChatTeam(id) ? "team-" + id : "";
  if (r === "projects") { const p = projOf(id); return p && canChatProject(p) ? "project-" + id : ""; }
  return "";
};
// Listens to one chat at a time: the one on the page you're looking at.
function syncChat(id) {
  if (state.chat.id === id) return;
  state.chat.unsub?.();
  state.chat = { id, msgs: [], unsub: null };
  if (id) state.chat.unsub = fb.watchChat(id, (msgs) => { if (state.chat.id === id) { state.chat.msgs = msgs; render(); } });
}
const av = (name) => `<span class="av">${esc(String(name || "?").trim().slice(0, 1).toUpperCase())}</span>`;
function chatCard(id, heading, isGroup) {
  const msgs = state.chat.id === id ? state.chat.msgs : [];
  return `<div class="card chat"><h2>${esc(heading)}</h2><div id="chatthread" class="thread">${msgs.map((m) => {
    const mine = key(m.from) === me(), who = m.name || nameOf(m.from);
    return `<div class="msg ${mine ? "mine" : ""}">${av(who)}<div class="bubble ${mine ? "mine" : ""}"><div class="who">${esc(who)}</div>${mentionHtml(m)}<div class="muted">${stamp(m)}${mine || (isGroup ? isOwner(groupOf(id.slice(6))) : isPresident()) ? ` <button type="button" class="lnk" data-a="chat-del" data-chat="${esc(id)}" data-id="${esc(m.id)}">delete</button>` : ""}</div></div></div>`;
  }).join("") || `<p class="empty">No messages yet. Say hi 👋</p>`}</div>
  <div id="mentionbox" class="mbox" hidden></div>
  <form id="chatform" data-chat="${esc(id)}" class="row" style="flex-wrap:nowrap;margin-top:10px"><input id="chattext" name="text" autocomplete="off" maxlength="2000" placeholder="Write a message… (type @ to mention someone)"><button class="btn pri">Send</button></form></div>`;
}

// Officers can preview exactly what a member sees: while previewing, the page is drawn as if they weren't an officer.
function render() {
  const real = state.officer;
  if (state.preview) state.officer = false;
  try { renderNow(); } finally { state.officer = real; }
}
function renderNow() {
  if (!state.user || state.pending) return;
  let [r, arg] = (location.hash.slice(1) || "home").split("/");
  if (!state.officer && !MEMBER_TABS.includes(r)) r = "home";
  const views = { home: state.officer ? viewHome : viewMemberHome, teams: () => viewTeams(arg), projects: () => viewProjects(arg), notes: viewNotes, calendar: viewCalendar, requests: viewRequests, messages: () => viewMessages(arg), archive: viewArchive, drive: viewDrive, people: viewPeople, settings: viewSettings, profile: viewProfile, start: viewStart };
  if (r === "drive" && drv.need && drive.connected()) { drv.need = false; loadDrive(false); }
  const cid = chatFor(r, arg);
  syncChat(cid);
  if (cid) clearMentionsFor(cid);
  if (r === "projects" && arg) markSeen(decodeURIComponent(arg)); // opening a project you were added to clears its alert
  const keep = document.activeElement?.id, dmv = $("#dmtext")?.value, cmv = $("#chattext")?.value;
  $("#view").innerHTML = (views[r] || viewHome)();
  const navX = $("#nav").scrollLeft;
  $("#nav").innerHTML = navHtml(r);
  $("#nav").scrollLeft = navX;
  if (openMenu) toggleMenu(openMenu, true); // a data refresh shouldn't close a menu you're using
  const onTab = $("#nav > a.on, #nav .grpbtn.on"); if (onTab && r !== renderNow.last) onTab.scrollIntoView({ inline: "center", block: "nearest" });
  renderNow.last = r;
  if (dmv && $("#dmtext")) $("#dmtext").value = dmv;
  if (cmv && $("#chattext")) $("#chattext").value = cmv;
  for (const tid of ["thread", "chatthread"]) { const th = $("#" + tid); if (th) th.scrollTop = th.scrollHeight; }
  if (keep && $("#" + keep)) { const el = $("#" + keep); el.focus?.(); if (el.setSelectionRange && el.type === "text") el.setSelectionRange(99, 99); }
  $("#who").innerHTML = `<span class="muted who-email">${esc(state.user.email)}</span><span class="chip" style="--c:#10204a;margin:0">${state.officer ? "officer" : state.preview ? "member view" : "member"}</span>${state.canPreview ? `<button class="btn sm" id="pv" title="${state.preview ? "Go back to the officer view" : "See exactly what a member sees"}">${state.preview ? "Officer view" : "Member view"}</button>` : ""}<button class="btn sm" id="out">Sign out</button>`;
  if ($("#pv")) $("#pv").onclick = () => { state.preview = !state.preview; location.hash = "#home"; render(); };
  $("#out").onclick = async () => { await fb.signOutUser(); location.href = "index.html"; };
}

// ---------- events ----------
document.addEventListener("input", (e) => {
  if (e.target.id === "nq") { noteFilter.q = e.target.value; render(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "chattext") return;
  const box = $("#mentionbox"), el = e.target, m = /(?:^|\s)@([^@\n]{0,30})$/.exec(el.value.slice(0, el.selectionStart));
  if (!m) { box.hidden = true; return; }
  const q = m[1].toLowerCase(), list = chatAudience($("#chatform").dataset.chat).map((x) => nameOf(x)).filter((n) => n.toLowerCase().startsWith(q)).slice(0, 6);
  box.innerHTML = list.map((n) => `<button type="button" class="btn sm" data-a="mention-pick" data-n="${esc(n)}">@${esc(n)}</button>`).join("");
  box.hidden = !list.length;
});
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "chatform") return;
  e.preventDefault();
  const text = e.target.elements.text.value.trim(), chatId = e.target.dataset.chat;
  if (!text) return;
  e.target.elements.text.value = "";
  const mentions = parseMentions(chatId, text), label = chatLabel(chatId);
  try {
    await fb.sendChat(chatId, { from: me(), name: myName(), text, ...(mentions.length ? { mentions } : {}) });
    for (const to of mentions) fb.sendMention(to, { chat: chatId, label, from: me(), name: myName(), text: text.slice(0, 140) }).catch(() => {});
  } catch (err) { alert("Could not send: " + err.message); }
});
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "dmform") return;
  e.preventDefault();
  const peer = e.target.dataset.peer, text = e.target.elements.text.value.trim();
  if (!text || peer === me()) return;
  e.target.elements.text.value = "";
  try { await fb.addItem("messages", { from: me(), to: peer, participants: [me(), peer], text }); } catch (err) { alert("Could not send: " + err.message); }
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.off) {
    const { off, f } = e.target.dataset, v = e.target.value, change = f === "role" ? splitRole(v) : { [f]: v };
    if (key(off) === me() && f === "role" && change.title !== "President" && !confirm("You'd stop being the President and lose these controls. Continue?")) { render(); return; }
    fb.updateItem("officers", off, change).catch((err) => { alert("Could not save: " + err.message); render(); });
  }
  if (e.target.id === "dq") { drv.q = e.target.value.trim(); loadDrive(); }
  if (e.target.id === "dmnew" && e.target.value) location.hash = "#messages/" + encodeURIComponent(e.target.value);
  if (e.target.id === "nt") { noteFilter.team = e.target.value; render(); }
  if (e.target.id === "np") { noteFilter.project = e.target.value; render(); }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const a = b.dataset.a;
  if (b.tagName === "A") e.preventDefault();
  if (a.startsWith("drv-")) return driveAction(a, b);
  if (a.startsWith("ppl-")) return peopleAction(a, b);
  if (a.startsWith("set-")) return settingsAction(a, b);
  if (a.startsWith("team-")) return teamAction(a, b);
  if (a.startsWith("sms-")) return smsAction(a, b);
  if (a.startsWith("proj-")) return projAction(a, b);
  if (a.startsWith("task-")) return taskAction(a, b);
  if (a === "home-tab") { state.homeTab = b.dataset.t; return render(); }
  if (a.startsWith("grp-")) return groupAction(a, b);
  if (a.startsWith("arch-")) return archAction(a, b);
  if (a === "mention-pick") {
    const el = $("#chattext"), at = el.selectionStart ?? el.value.length, before = el.value.slice(0, at).replace(/@([^@\n]{0,30})$/, "@" + b.dataset.n + " ");
    el.value = before + el.value.slice(at); el.focus(); el.setSelectionRange(before.length, before.length); $("#mentionbox").hidden = true; return;
  }
  if (a === "dm-clear") return clearConversation(b.dataset.peer);
  if (a === "chat-del") { try { await fb.removeChat(b.dataset.chat, b.dataset.id); } catch (err) { alert("Could not delete: " + err.message); } return; }
  if (a === "del" && confirm("Delete this item?")) { await fb.removeItem(b.dataset.c, b.dataset.id); if (b.dataset.c === "notes") await fb.removeItem("publicNotes", b.dataset.id).catch(() => {}); }
  if (a === "tog") {
    const p = state.projects.find((x) => x.id === b.dataset.id), i = Number(b.dataset.i), d = new Set(p.done || []);
    d.has(i) ? d.delete(i) : d.add(i); await fb.updateItem("projects", p.id, { done: [...d] });
  }
  if (a === "startEdit") openForm("Edit the Start here page", [{ name: "body", label: "Page text (## for a heading, - for a bullet)", type: "textarea", rows: 16, value: startBody() }], (v) => fb.setItem("pages", "start", { body: v.body }));
  if (a === "note-edit") { const n = state.notes.find((x) => x.id === b.dataset.id); if (n) openForm("Edit meeting notes", noteFields(n), saveNote(n.id)); }
  if (a === "addPubLink") openForm("Add a link for members", [{ name: "name", label: "Label", required: true, ph: "Join our Discord" }, { name: "url", label: "URL", type: "url", required: true }], (v) => fb.addItem("publicLinks", v));
  if (a === "addLink") openForm("Add a link", [{ name: "name", label: "Label", required: true, ph: "Trello board" }, { name: "url", label: "URL", type: "url", required: true }], (v) => fb.addItem("links", v));
  if (a === "addAnn") openForm(b.dataset.aud === "members" ? "New member announcement" : "New officer announcement", [{ name: "title", label: "Title", required: true }, { name: "body", label: "Details", type: "textarea" }, { name: "pinned", label: "Pin to top", type: "check" }, ...(b.dataset.aud !== "members" && (C.slack?.endpoint || !fb.configured) ? [{ name: "slack", label: "Also post to Slack", type: "check", value: true }] : [])], async (v) => {
    const { slack, ...ann } = v;
    await fb.addItem("announcements", { ...ann, audience: b.dataset.aud === "members" ? "members" : "officers" });
    if (slack) await postToSlack(ann).catch((err) => alert("Saved in the hub, but it couldn't be posted to Slack: " + err.message));
  });
  if (a === "addProj") openForm("New project", projectFields(), (v) => fb.addItem("projects", { ...v, links: [], done: [], cp: "tasks" }));
  if (a === "addNote") openForm("Add meeting notes", noteFields(), saveNote());
});
window.addEventListener("hashchange", () => { openMenu = ""; render(); window.scrollTo(0, 0); });

// A list that can't load (rules not published, access removed) used to just look empty. Say so at the top of the page.
const failed = new Set();
window.addEventListener("watch-error", (e) => {
  failed.add(e.detail);
  const el = $("#demo");
  el.hidden = false;
  el.textContent = `Couldn't load: ${[...failed].join(", ")}. Check your connection, and make sure the latest firestore.rules are published in Firebase.`;
});

// ---------- Settings: what used to live in config.js, now editable by officers in the hub ----------
const applyAll = () => { applySettings(C, state.pubDoc, state.setDoc); setBrand(); };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "team";
const driveId = (s) => (String(s).match(/folders\/([\w-]+)/) || [, String(s).trim()])[1]; // accepts the folder's web address or just its ID
const parseMs = (t) => t.split("\n").map((l) => l.match(/^\s*(\d+)\s*\|\s*(.+?)\s*$/)).filter(Boolean).map((m) => ({ weeks: Number(m[1]), label: m[2] })).sort((a, b) => b.weeks - a.weeks);
async function saveSettings(patch) {
  Object.assign(C, patch);
  const pub = { orgName: C.orgName, tagline: C.tagline, about: C.about, meetingInfo: C.meetingInfo, joinUrl: C.joinUrl, smsDisclosure: C.sms?.disclosure || "", slackEndpoint: C.slack?.endpoint || "", teams: C.teams.map(({ id, name, color, desc }) => ({ id, name, color, desc })) };
  const set = { calendarId: C.calendarId, calendarTimezone: C.calendarTimezone, driveRootId: C.driveRootId, turnaround: C.turnaround, forms: C.forms, milestones: C.milestones, teams: C.teams, officerTitles: titles() };
  await fb.setItem("public", "site", pub);
  await fb.setItem("settings", "site", set);
  state.pubDoc = pub; state.setDoc = set;
  setBrand();
  render();
}
const teamFields = (t = {}) => [
  { name: "name", label: "Team name", required: true, value: t.name },
  { name: "color", label: "Color", type: "color", value: t.color || "#10204a" },
  { name: "desc", label: "What the team does", value: t.desc },
  { name: "slack", label: "Slack channel link (optional)", type: "url", value: t.slack === "#" ? "" : t.slack },
  { name: "drive", label: "Drive folder link (optional)", type: "url", value: t.drive === "#" ? "" : t.drive },
];
const formFields = (f = {}) => [
  { name: "name", label: "Form name", required: true, value: f.name },
  { name: "desc", label: "What it's for", value: f.desc },
  { name: "url", label: "Link", type: "url", required: true, value: f.url },
];
function viewSettings() {
  if (!isSenior()) return `<p class="empty">Senior officers only.</p>`;
  const kv = (k, v) => `<div class="row" style="justify-content:flex-start;align-items:flex-start;gap:8px;flex-wrap:nowrap;margin:4px 0"><span class="muted" style="min-width:96px;flex:none">${k}</span><span style="min-width:0">${esc(v) || '<span class="muted">not set</span>'}</span></div>`;
  const btn = (label, a, extra = "") => `<button class="btn sm" data-a="${a}" ${extra}>${label}</button>`;
  return `<h1>Settings</h1><p class="muted">Change how the hub looks and what it links to. Saved for everyone, and no need to touch GitHub or Firebase. The first save keeps everything currently in <code>config.js</code> as your starting point.</p>
  <div class="grid cols-2">
   <div class="card"><div class="row"><h2>Organization</h2>${btn("Edit", "set-org")}</div>${kv("Name", C.orgName)}${kv("Tagline", C.tagline)}${kv("About", C.about)}${kv("Meetings", C.meetingInfo)}${kv("Join link", C.joinUrl === "#" ? "" : C.joinUrl)}${kv("Turnaround", C.turnaround)}</div>
   <div class="card"><div class="row"><h2>Calendar and Drive</h2>${btn("Edit", "set-cal")}</div>${kv("Calendar", C.calendarId)}${kv("Time zone", C.calendarTimezone)}${kv("Drive folder", C.driveRootId)}</div>
   <div class="card"><div class="row"><h2>Teams</h2>${btn("+ Add team", "set-team-add")}</div>
    <ul class="list">${C.teams.map((t) => `<li><div class="row"><span><span class="chip" style="--c:${esc(t.color)}">${esc(t.name)}</span> <span class="muted">${esc(t.desc || "")}</span></span><span>${btn("Edit", "set-team-edit", `data-id="${esc(t.id)}"`)} <button class="btn sm del" data-a="set-team-del" data-id="${esc(t.id)}">Delete</button></span></div></li>`).join("")}</ul></div>
   <div class="card"><div class="row"><h2>Request forms</h2>${btn("+ Add form", "set-form-add")}</div>
    ${C.forms.length ? `<ul class="list">${C.forms.map((f, i) => `<li><div class="row"><span><strong>${esc(f.name)}</strong><div class="muted">${esc(f.desc || "")}</div></span><span>${btn("Edit", "set-form-edit", `data-i="${i}"`)} <button class="btn sm del" data-a="set-form-del" data-i="${i}">Delete</button></span></div></li>`).join("")}</ul>` : `<p class="empty">No forms yet.</p>`}</div>
   <div class="card"><div class="row"><h2>Text-alert wording</h2>${btn("Edit", "set-sms")}</div><p class="muted" style="white-space:pre-wrap">${esc(C.sms?.disclosure || "")}</p></div>
   <div class="card"><div class="row"><h2>Slack connection</h2>${btn("Edit", "set-slack")}</div>${kv("Worker address", C.slack?.endpoint)}${tip(`Used to approve officers from Slack and to post officer announcements there. Leave it blank to turn both off.`)}</div>
   <div class="card"><div class="row"><h2>Starter checkpoints</h2>${btn("Edit", "set-ms")}</div>${tip(`Each project picks its own checkpoints. This set is what "Add a starter set" adds, with dates counted back from the project's due date.`)}${C.milestones.map((m) => kv(m.weeks + " wk before", m.label)).join("")}</div>
   <div class="card"><div class="row"><h2>Officer roles</h2>${btn("Edit", "set-titles")}</div><p class="muted">Organization roles in the Role dropdown: ${titles().map(esc).join(" · ")}. Every team is added to that dropdown automatically. Keep <strong>President</strong>, it is what gives the president their powers.</p></div>
   <div class="card"><h2>Start over</h2><p class="muted">Delete everything saved on this page and go back to the defaults in <code>config.js</code>.</p><button class="btn sm del" data-a="set-reset">Reset to defaults</button></div>
  </div>`;
}
async function settingsAction(a, b) {
  const id = b.dataset.id, i = Number(b.dataset.i);
  try {
    if (a === "set-org") openForm("Organization", [
      { name: "orgName", label: "Organization name", required: true, value: C.orgName },
      { name: "tagline", label: "Tagline", value: C.tagline },
      { name: "about", label: "About (shown on the public page)", type: "textarea", rows: 4, value: C.about },
      { name: "meetingInfo", label: "Meeting info (shown on the public page)", value: C.meetingInfo },
      { name: "joinUrl", label: "Join or interest-form link", type: "url", value: C.joinUrl === "#" ? "" : C.joinUrl },
      { name: "turnaround", label: "Turnaround note shown with the request forms", value: C.turnaround },
    ], (v) => saveSettings({ ...v, joinUrl: v.joinUrl || "#" }));
    else if (a === "set-cal") openForm("Calendar and Drive", [
      { name: "calendarId", label: "Google Calendar ID (Calendar settings > Integrate calendar)", value: C.calendarId },
      { name: "calendarTimezone", label: "Time zone", value: C.calendarTimezone },
      { name: "driveRootId", label: "Drive folder (paste its web address or its ID)", value: C.driveRootId },
    ], (v) => saveSettings({ calendarId: v.calendarId, calendarTimezone: v.calendarTimezone || "America/Chicago", driveRootId: driveId(v.driveRootId) }));
    else if (a === "set-sms") openForm("Text-alert wording", [{ name: "disclosure", label: "Exactly what people agree to. {org} becomes your organization's name. Each person's agreement saves the wording they saw.", type: "textarea", rows: 6, required: true, value: C.sms?.disclosure }], (v) => saveSettings({ sms: { ...C.sms, disclosure: v.disclosure } }));
    else if (a === "set-slack") openForm("Slack connection", [{ name: "endpoint", label: "Cloudflare Worker address (https://…workers.dev). Blank turns off Slack sign-in approval and announcement posting.", type: "url", value: C.slack?.endpoint }], (v) => saveSettings({ slack: { ...C.slack, endpoint: v.endpoint } }));
    else if (a === "set-titles") openForm("Officer roles", [{ name: "t", label: "One organization-level role per line, for example Treasurer. Keep President. Teams are added to the dropdown on their own.", type: "textarea", rows: 8, value: titles().join("\n") }], (v) => {
      const t = v.t.split("\n").map((x) => x.trim().slice(0, 40)).filter(Boolean);
      if (!t.length) throw new Error("Add at least one role.");
      return saveSettings({ officerTitles: t });
    });
    else if (a === "set-ms") openForm("Starter checkpoints", [{ name: "ms", label: "One per line: weeks before the due date | what to do.", type: "textarea", rows: 7, value: C.milestones.map((m) => `${m.weeks} | ${m.label}`).join("\n") }], (v) => {
      const ms = parseMs(v.ms);
      if (!ms.length) throw new Error("Use lines like: 6 | Kickoff and budget plan");
      return saveSettings({ milestones: ms });
    });
    else if (a === "set-team-add") openForm("Add a team", teamFields(), (v) => {
      let tid = slug(v.name);
      while (C.teams.some((t) => t.id === tid)) tid += "x";
      return saveSettings({ teams: [...C.teams, { id: tid, name: v.name, color: v.color, desc: v.desc, slack: v.slack || "#", drive: v.drive || "#" }] });
    });
    else if (a === "set-team-edit") openForm("Edit team", teamFields(C.teams.find((t) => t.id === id)), (v) => saveSettings({ teams: C.teams.map((t) => (t.id === id ? { ...t, ...v, slack: v.slack || "#", drive: v.drive || "#" } : t)) }));
    else if (a === "set-team-del") {
      if (C.teams.length < 2) { alert("Keep at least one team."); return; }
      if (confirm("Delete this team? Projects that used it will just stop showing its label.")) await saveSettings({ teams: C.teams.filter((t) => t.id !== id) });
    }
    else if (a === "set-form-add") openForm("Add a request form", formFields(), (v) => saveSettings({ forms: [...C.forms, { ...v, embed: "" }] }));
    else if (a === "set-form-edit") openForm("Edit request form", formFields(C.forms[i]), (v) => saveSettings({ forms: C.forms.map((f, j) => (j === i ? { ...f, ...v } : f)) }));
    else if (a === "set-form-del") { if (confirm("Delete this form?")) await saveSettings({ forms: C.forms.filter((_, j) => j !== i) }); }
    else if (a === "set-reset") {
      if (!confirm("Delete everything saved on the Settings page and go back to the defaults in config.js?")) return;
      await fb.removeItem("public", "site"); await fb.removeItem("settings", "site");
      location.reload();
    }
  } catch (err) { alert("Could not save: " + err.message); }
}

// ---------- boot ----------
fb.onAuth(async (user) => {
  if (!user) {
    $("#view").innerHTML = `<div class="hero"><h1>Sign in to continue</h1><p>Use your Google account.</p><button class="btn pri" id="in">Sign in with Google</button></div>`;
    $("#in").onclick = () => fb.signIn();
    return;
  }
  state.user = user;
  try { state.pubDoc = await fb.getItem("public", "site"); applyAll(); } catch {} // org name, wording and Slack address officers saved in the hub
  await fb.upsertUser(user).catch(() => {});
  if (fb.configured && C.slack?.endpoint) { // Slack membership decides officer status; if this fails, nothing changes
    try { await fetch(C.slack.endpoint.replace(/\/$/, "") + "/sync", { method: "POST", headers: { Authorization: "Bearer " + (await fb.idToken()) }, signal: AbortSignal.timeout(8000) }); } catch {} // 8s cap so a slow Slack can't freeze sign-in
  }
  const role = await fb.getRole(user);
  if (role === "error") { // the check itself failed, which is not the same as "not approved"
    state.pending = true; // stops the normal page from drawing
    $("#nav").innerHTML = ""; $("#who").innerHTML = "";
    $("#view").innerHTML = `<div class="hero"><h1>Couldn't check your access</h1><p>Check your connection and try again. If it keeps happening, tell an officer. The latest rules may not be published yet.</p><button class="btn pri" id="chk">Try again</button> <button class="btn" id="so">Sign out</button></div>`;
    $("#chk").onclick = () => location.reload();
    $("#so").onclick = async () => { await fb.signOutUser(); location.href = "index.html"; };
    return;
  }
  try { state.sms = await fb.getItem("smsConsent", user.email.toLowerCase()); } catch { state.sms = null; }
  try { state.nick = (await fb.getItem("users", user.email.toLowerCase()))?.name || ""; } catch { state.nick = ""; }
  if (role === "pending") {
    state.pending = true;
    $("#nav").innerHTML = ""; $("#who").innerHTML = "";
    $("#view").innerHTML = `<div class="hero"><h1>Waiting for approval</h1><p>You're signed in as ${esc(user.email)}. An officer needs to approve your account before you can see the hub.</p><button class="btn pri" id="chk">Check again</button> <button class="btn" id="so">Sign out</button></div><div class="card" id="nickcard" style="max-width:520px;margin:0 auto 16px"></div><div class="card" id="smscard" style="max-width:520px;margin:0 auto 40px"></div>`;
    $("#nickcard").innerHTML = nickInner();
    $("#smscard").innerHTML = smsInner();
    $("#chk").onclick = () => location.reload();
    $("#so").onclick = async () => { await fb.signOutUser(); location.href = "index.html"; };
    return;
  }
  state.officer = role === "officer";
  state.canPreview = state.officer;
  { // the shared name list (so people can add each other to chats by nickname), and the chats I'm in
    const em = user.email.toLowerCase();
    fb.watch("directory", (d) => { state.dir = d; render(); });
    fb.watchMentions(em, (d) => { state.mentions = d; render(); });
    fb.getItem(role === "officer" ? "officers" : "members", em).catch(() => null).then((doc) => fb.mergeItem("directory", em, { name: (state.nick || doc?.name || user.displayName || em).slice(0, 40) })).catch(() => {});
    const lastSubs = {};
    fb.watchGroups(em, (d) => { // one tiny listener per chat for the newest message, to know when something is unread
      state.groups = d;
      for (const g of d) if (!lastSubs[g.id]) lastSubs[g.id] = fb.watchChat("group-" + g.id, (l) => { state.groupLast[g.id] = l[l.length - 1] || null; render(); }, 1);
      for (const id of Object.keys(lastSubs)) if (!d.some((g) => g.id === id)) { lastSubs[id](); delete lastSubs[id]; delete state.groupLast[id]; }
      render();
    });
  }
  try { state.setDoc = await fb.getItem("settings", "site"); applyAll(); } catch {} // calendar, Drive, forms, team links, checkpoints
  if (state.officer) {
    try { state.userState = (await fb.getItem("userState", user.email.toLowerCase())) || {}; } catch { state.userState = {}; }
    fb.watchDMs(user.email.toLowerCase(), (d) => { state.messages = d; render(); });
    const seen = new Set(), trySync = () => { if (seen.has("notes") && seen.has("publicNotes") && !state.mirrored) { state.mirrored = true; syncMirrors().catch((e) => console.error("notes sync", e)); } };
    for (const c of ["announcements", "projects", "notes", "links", "publicLinks", "publicNotes", "pages", "tasks"]) fb.watch(c, (d) => {
      if (c === "projects") state.allProjects = d; else if (c === "tasks") state.allTasks = d; else state[c] = d;
      seen.add(c);
      state.projects = state.allProjects.filter((p) => !p.completed); // completed projects live in the archive
      state.archive = state.allProjects.filter((p) => p.completed);
      const live = new Set(state.projects.map((p) => p.id));
      state.tasks = state.allTasks.filter((t) => live.has(t.projectId));
      if (c === "projects") initSeen();
      render(); trySync();
    });
    fb.watch("members", (d) => { state.members = d; rebuildDir(); render(); });
    fb.watch("officers", (d) => { state.officers = d; rebuildDir(); render(); });
    fb.watch("users", (d) => { state.signups = d; render(); });
    fb.watch("smsConsent", (d) => { state.smsList = d; render(); });
    fb.watch("teamPerms", (d) => { state.teamPerms = Object.fromEntries(d.map((x) => [x.id, x])); render(); });
    try { // the list of removed Slack officers is only readable by the president
      if ((await fb.getItem("officers", user.email.toLowerCase()))?.title === "President") fb.watch("blockedOfficers", (d) => { state.blocked = d; render(); });
    } catch {}
  } else { // members: only member announcements, notes tagged public, and the links list
    fb.watchWhere("announcements", "audience", "members", (d) => { state.announcements = d; render(); });
    fb.watch("publicNotes", (d) => { state.publicNotes = d; render(); });
    fb.watch("publicLinks", (d) => { state.publicLinks = d; render(); });
  }
  render();
});
