import { CONFIG } from "./config.js";

export const configured = !String(CONFIG.firebase.apiKey).startsWith("PASTE");

const BASE = "https://www.gstatic.com/firebasejs/10.12.2/";
let A, F, auth, db;

if (configured) {
  const app = await import(BASE + "firebase-app.js");
  A = await import(BASE + "firebase-auth.js");
  F = await import(BASE + "firebase-firestore.js");
  const fbApp = app.initializeApp(CONFIG.firebase);
  auth = A.getAuth(fbApp);
  db = F.getFirestore(fbApp);
}

// ---------- DEMO mode (no Firebase yet): in-memory sample data ----------
const iso = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
// Demo only: ?title=...&lvl=junior&team=events&perm=dates,roster lets you try the officer levels. Default: the president.
const q = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const demoOfficers = [
  { id: "demo@example.com", email: "demo@example.com", name: "Demo Officer", title: q.has("title") ? q.get("title") : "President", ...(q.get("lvl") ? { level: q.get("lvl") } : {}), team: q.get("team") || "" },
  { id: "console@example.com", email: "console@example.com", name: "Added in Firebase (demo)" },
  { id: "slack.person@example.com", email: "slack.person@example.com", name: "Slack Person", source: "slack", level: "junior", team: "media" },
  { id: "casey@example.com", email: "casey@example.com", name: "Casey (hub-made junior)", source: "hub", title: "Associate", level: "junior", team: "events" },
];
const mem = {
  announcements: [
    { id: "a1", title: "Officers: welcome to the hub", body: "This is demo data. Connect Firebase (README) to make it real.", audience: "officers", pinned: true, created: Date.now() },
    { id: "a2", title: "Fall Showcase tickets go on sale Friday", body: "Bring a friend! Details are in the links below.", audience: "members", pinned: true, created: Date.now() },
  ],
  projects: [
    { id: "p1", name: "Fall Showcase", owner: "events", needsFrom: ["media", "finance"], due: iso(30), trello: "", drive: "", done: [0] },
    { id: "p2", name: "Recruitment Week", owner: "outreach", needsFrom: ["media"], due: iso(12), trello: "", drive: "", done: [] },
    { id: "p3", name: "General meetings", owner: "events", needsFrom: [], due: "", description: "Every general meeting gets its own sub-project with the agenda, slides and notes.", assignees: ["jane@utexas.edu"], links: [{ name: "Agenda template", url: "#" }], done: [] },
    { id: "p4", name: "General meeting: Nov 4", owner: "events", parent: "p3", needsFrom: [], due: iso(-5), links: [{ name: "Slides", url: "#" }], done: [] },
    { id: "p5", name: "General meeting: Nov 18", owner: "events", parent: "p3", needsFrom: [], due: iso(9), links: [], done: [] },
    { id: "p7", name: "Spring Gala", owner: "events", needsFrom: ["media", "finance"], assignees: ["demo@example.com", "casey@example.com"], due: iso(40), description: "Our big spring event.", cp: "tasks", links: [], done: [] },
    { id: "p6", name: "Venue and food", owner: "events", parent: "p4", needsFrom: ["finance"], assignees: ["demo@example.com"], description: "Book the room and order food for 60 people.", due: "", links: [], done: [] },
  ],
  users: [ // sign-up requests (the name is the person's nickname)
    { id: "demo@example.com", email: "demo@example.com", name: "Demo Officer" },
    { id: "sam@utexas.edu", email: "sam@utexas.edu", name: "Sam (demo)" },
    { id: "alex@utexas.edu", email: "alex@utexas.edu", name: "Alex (demo)" },
  ],
  members: [{ id: "jane@utexas.edu", email: "jane@utexas.edu", name: "Jane (demo)" }],
  links: [],
  public: [],
  settings: [],
  publicNotes: [{ id: "n1", title: "General meeting", date: iso(-3), team: "all", url: "#", slides: "", created: 1 }],
  publicLinks: [
    { id: "l1", name: "Join our Discord", url: "#", created: 1 },
    { id: "l2", name: "Membership dues", url: "#", created: 2 },
    { id: "l3", name: "Instagram", url: "#", created: 3 },
  ],
  pages: [],
  smsConsent: [
    { id: "jane@utexas.edu", email: "jane@utexas.edu", name: "Jane (demo)", phone: "+15125550123", consent: true, disclosure: "demo", consentedAt: new Date().toISOString() },
    { id: "stranger@example.com", email: "stranger@example.com", name: "Not approved (demo)", phone: "+15125550000", consent: true, disclosure: "demo", consentedAt: new Date().toISOString() },
  ],
  officers: demoOfficers,
  tasks: [
    { id: "t1", projectId: "p7", label: "Book the venue", date: iso(3), team: "", assignee: "demo@example.com", done: false, history: [{ by: "casey@example.com", to: "demo@example.com", toTeam: "", at: new Date().toISOString(), note: "Added" }] },
    { id: "t2", projectId: "p7", label: "Design the poster", date: iso(5), team: "media", assignee: "", done: false, history: [{ by: "demo@example.com", to: "", toTeam: "media", at: new Date().toISOString(), note: "Added" }] },
    { id: "t3", projectId: "p7", label: "Approve the budget", date: iso(-2), team: "finance", assignee: "", done: false, history: [{ by: "demo@example.com", to: "", toTeam: "finance", at: new Date().toISOString(), note: "Added" }] },
    { id: "t4", projectId: "p7", label: "Order the food", date: iso(9), team: "", assignee: "casey@example.com", done: false, history: [{ by: "demo@example.com", to: "casey@example.com", toTeam: "", at: new Date().toISOString(), note: "Added" }] },
    { id: "t5", projectId: "p7", label: "Pick a date", date: iso(-6), team: "", assignee: "demo@example.com", done: true, doneAt: new Date().toISOString(), doneBy: "demo@example.com", history: [] },
  ],
  userState: [],
  chats: {},
  groups: [],
  mentions: [],
  directory: [
    { id: "demo@example.com", name: "Demo Officer" },
    { id: "jane@utexas.edu", name: "Jane (demo)" },
    { id: "sam@utexas.edu", name: "Sam (demo)" },
    { id: "alex@utexas.edu", name: "Alex (demo)" },
  ],
  teamPerms: q.get("perm") ? [{ id: q.get("team") || "events", editProjects: q.get("perm").includes("dates"), manageTeam: q.get("perm").includes("roster") }] : [],
  blockedOfficers: [],
  messages: [
    { id: "m1", from: "jane@utexas.edu", to: "demo@example.com", participants: ["jane@utexas.edu", "demo@example.com"], text: "Hey! Can Media cover the showcase on the 21st?", created: Date.now() - 3600e3 },
  ],
  notes: [
    { id: "n1", title: "General meeting", date: iso(-3), team: "all", project: "p4", url: "#", public: true },
    { id: "n2", title: "Media sync", date: iso(-8), team: "media", project: "p1", url: "#" },
  ],
};
const subs = {};
const emit = (c) => (subs[c] || []).forEach((f) => f([...mem[c]]));

const fail = (c, e) => { console.error(c, e); window.dispatchEvent(new CustomEvent("watch-error", { detail: c })); };

export function watch(c, cb) {
  if (configured) return F.onSnapshot(F.collection(db, c), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => fail(c, e));
  (subs[c] = subs[c] || []).push(cb);
  cb([...mem[c]]);
}
// Like watch, but only documents where field == value. Members' lists use this: the rules only let them read what matches.
export function watchWhere(c, field, value, cb) {
  if (configured) return F.onSnapshot(F.query(F.collection(db, c), F.where(field, "==", value)), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => fail(c, e));
  const f = (l) => cb(l.filter((i) => i[field] === value));
  (subs[c] = subs[c] || []).push(f);
  f([...mem[c]]);
}
export async function addItem(c, data) {
  if (configured) return F.addDoc(F.collection(db, c), { ...data, created: F.serverTimestamp() });
  const id = "x" + Math.random();
  mem[c].push({ id, ...data, created: Date.now() });
  emit(c);
  return { id };
}
export async function updateItem(c, id, data) {
  if (configured) return F.updateDoc(F.doc(db, c, id), data);
  Object.assign(mem[c].find((i) => i.id === id), data);
  emit(c);
}
export async function getItem(c, id) {
  if (!configured) return mem[c]?.find((i) => i.id === id) || null;
  const s = await F.getDoc(F.doc(db, c, id));
  return s.exists() ? { id, ...s.data() } : null;
}
export async function setItem(c, id, data) {
  if (configured) return F.setDoc(F.doc(db, c, id), { ...data, created: F.serverTimestamp() });
  mem[c] = mem[c].filter((i) => i.id !== id);
  mem[c].push({ id, ...data, created: Date.now() });
  emit(c);
}
// Writes only the fields given and keeps the rest (and merges inside maps), creating the document if needed.
export async function mergeItem(c, id, data) {
  if (configured) return F.setDoc(F.doc(db, c, id), data, { merge: true });
  const cur = mem[c].find((i) => i.id === id);
  if (!cur) mem[c].push({ id, ...data });
  else for (const [k, v] of Object.entries(data)) cur[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...cur[k], ...v } : v;
  emit(c);
}
// Group chats: the groups a person is in (members list contains their email).
export function watchGroups(email, cb) {
  if (configured) return F.onSnapshot(F.query(F.collection(db, "groups"), F.where("members", "array-contains", email)), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => fail("groups", e));
  const f = (l) => cb(l.filter((g) => g.members.includes(email)));
  (subs.groups = subs.groups || []).push(f);
  f([...mem.groups]);
}
// Team and project chats live under chats/<id>/msgs; group chats ("group-<id>") under groups/<id>/msgs.
const msgPath = (chatId) => (chatId.startsWith("group-") ? ["groups", chatId.slice(6), "msgs"] : ["chats", chatId, "msgs"]);
// ---- team, project and group chats: newest 100 messages ----
export function watchChat(chatId, cb, n = 100) {
  if (configured) return F.onSnapshot(F.query(F.collection(db, ...msgPath(chatId)), F.orderBy("created", "desc"), F.limit(n)), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()), (e) => fail("chat", e));
  const k = "chat:" + chatId, f = (l) => cb(l.slice(-n));
  (subs[k] = subs[k] || []).push(f);
  f(mem.chats[chatId] || []);
  return () => { subs[k] = (subs[k] || []).filter((x) => x !== f); };
}
export async function sendChat(chatId, data) {
  if (configured) return F.addDoc(F.collection(db, ...msgPath(chatId)), { ...data, created: F.serverTimestamp() });
  (mem.chats[chatId] = mem.chats[chatId] || []).push({ id: "m" + Math.random(), ...data, created: Date.now() });
  (subs["chat:" + chatId] || []).forEach((f) => f(mem.chats[chatId]));
}
// Deletes every message in a chat (used when a group or a project is deleted, so nothing is left behind in the database).
export async function deleteChat(chatId) {
  if (!configured) { mem.chats[chatId] = []; (subs["chat:" + chatId] || []).forEach((f) => f([])); return; }
  const snap = await F.getDocs(F.collection(db, ...msgPath(chatId)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = F.writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
}
export async function deleteGroup(gid) {
  await deleteChat("group-" + gid);
  await removeItem("groups", gid);
}
// Mentions: when someone is @mentioned in a chat, a small pointer goes into their own inbox (mentions/<email>/items).
export function watchMentions(email, cb) {
  if (configured) return F.onSnapshot(F.collection(db, "mentions", email, "items"), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => fail("mentions", e));
  const f = (l) => cb(l.filter((m) => m.to === email));
  (subs.mentions = subs.mentions || []).push(f);
  f([...mem.mentions]);
  return () => { subs.mentions = (subs.mentions || []).filter((x) => x !== f); };
}
export async function sendMention(to, data) {
  if (configured) return F.addDoc(F.collection(db, "mentions", to, "items"), { ...data, created: F.serverTimestamp() });
  mem.mentions.push({ id: "x" + Math.random(), to, ...data, created: Date.now() });
  emit("mentions");
}
export async function removeMention(email, id) {
  if (configured) return F.deleteDoc(F.doc(db, "mentions", email, "items", id));
  mem.mentions = mem.mentions.filter((m) => m.id !== id);
  emit("mentions");
}
export async function removeChat(chatId, id) {
  if (configured) return F.deleteDoc(F.doc(db, ...msgPath(chatId), id));
  mem.chats[chatId] = (mem.chats[chatId] || []).filter((m) => m.id !== id);
  (subs["chat:" + chatId] || []).forEach((f) => f(mem.chats[chatId]));
}
export async function removeItem(c, id) {
  if (configured) return F.deleteDoc(F.doc(db, c, id));
  mem[c] = mem[c].filter((i) => i.id !== id);
  emit(c);
}

// Creates the sign-up record once. Never overwrites it, so a nickname the person chose is kept.
export async function upsertUser(user) {
  if (!configured) return;
  const email = user.email.toLowerCase(), ref = F.doc(db, "users", email);
  if (!(await F.getDoc(ref)).exists()) await F.setDoc(ref, { email, name: user.displayName || email });
}
export function watchDMs(email, cb) {
  if (configured) return F.onSnapshot(F.query(F.collection(db, "messages"), F.where("participants", "array-contains", email)), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => fail("messages", e));
  const f = (l) => cb(l.filter((m) => m.participants.includes(email)));
  (subs.messages = subs.messages || []).push(f);
  f([...mem.messages]);
}

// ---------- Auth ----------
export function onAuth(cb) {
  if (!configured) return cb({ email: "demo@example.com", displayName: "Demo Officer" });
  A.onAuthStateChanged(auth, cb);
}
export async function signIn() {
  if (!configured) return;
  await A.signInWithPopup(auth, new A.GoogleAuthProvider());
}
// Asks for Google Drive access on top of normal sign-in. Returns a short-lived access token (about 1 hour).
export async function driveToken() {
  if (!configured) return null;
  const p = new A.GoogleAuthProvider();
  p.addScope("https://www.googleapis.com/auth/drive");
  if (auth.currentUser?.email) p.setCustomParameters({ login_hint: auth.currentUser.email });
  const r = await A.signInWithPopup(auth, p);
  return A.GoogleAuthProvider.credentialFromResult(r)?.accessToken || null;
}
export async function idToken() {
  return configured ? auth.currentUser.getIdToken() : null;
}
export async function signOutUser() {
  if (configured) await A.signOut(auth);
}
// "officer" | "member" | "pending" | "error". Demo mode: add ?as=pending (or member, error) to the URL to preview.
export async function getRole(user) {
  if (!configured) return new URLSearchParams(location.search).get("as") || "officer";
  const email = user.email.toLowerCase();
  let failed = false;
  for (const [c, role] of [["officers", "officer"], ["members", "member"]]) {
    try { if ((await F.getDoc(F.doc(db, c, email))).exists()) return role; } catch { failed = true; }
  }
  return failed ? "error" : "pending"; // a failed read is not the same as "not approved"
}
export async function isOfficer(user) {
  if (!configured) return true;
  try {
    const snap = await F.getDoc(F.doc(db, "officers", user.email));
    return snap.exists();
  } catch {
    return false;
  }
}
