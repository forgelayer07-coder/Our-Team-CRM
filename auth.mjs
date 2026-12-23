// Passwords, sessions and login limits.
import crypto from "node:crypto";
import { promisify } from "node:util";
import { all, Err, now, one, run } from "./db.mjs";
import { text } from "./records.mjs";

export const ONLINE = process.env.ONLINE === "1"; // behind an HTTPS proxy, such as Render
const LONG = 30 * 86400, SHORT = 12 * 3600; // seconds: "keep me logged in", or a shared computer
const COOKIE = "flcrm";
const scrypt = promisify(crypto.scrypt);
export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export async function hash(p) { const salt = crypto.randomBytes(16); return salt.toString("hex") + ":" + (await scrypt(p, salt, 64)).toString("hex"); }
export async function verify(p, stored) {
  const [s, h] = stored.split(":");
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, "hex"), 64), Buffer.from(h, "hex"));
}
export const DUMMY = await hash("no such user"); // keeps the answer time the same for unknown emails
const COMMON = /^(.)\1+$|^(password|passw0rd|qwerty|welcome|admin|abcd|1234|forgelayer)[\w@!#$]{0,5}$|^12345678\d*$/i;
export const password = (v, current) => {
  if (typeof v !== "string" || v.length < 8 || v.length > 200) throw new Err(400, "Password must have at least 8 characters");
  if (COMMON.test(v)) throw new Err(400, "This password is easy to guess. Try three random words.");
  if (current && v === current) throw new Err(400, "Choose a password that is different from the current one");
  return v;
};
export const email = (v) => {
  v = text("Email", 200, true)(v).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(v)) throw new Err(400, "Enter a valid email");
  return v;
};

// ---------- limits ----------
const fails = new Map();
export function throttle(key) {
  const f = fails.get(key);
  if (f && f.until < Date.now()) fails.delete(key);
  else if (f && f.n >= 10) throw new Err(429, "Too many wrong passwords. Try again in 15 minutes.");
}
export function failed(key) {
  if (fails.size > 5000) fails.delete(fails.keys().next().value);
  fails.set(key, { n: (fails.get(key)?.n || 0) + 1, until: Date.now() + 15 * 60e3 });
}
export const passed = (key) => fails.delete(key);
export const ip = (req) => (ONLINE && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress;
let hits = new Map(), minute = 0;
export function limit(req) { // more than any team needs, less than a script would send
  const m = Math.floor(Date.now() / 60e3), k = ip(req);
  if (m !== minute) { minute = m; hits = new Map(); }
  hits.set(k, (hits.get(k) || 0) + 1);
  if (hits.get(k) > 1200) throw new Err(429, "Too many requests. Wait a minute and try again.");
}

// ---------- sessions ----------
const readToken = (req) => (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
export const tokenOf = (req) => sha(readToken(req) || "");
export const currentUser = (req) => (readToken(req) ? one("SELECT u.id,u.name,u.email,u.role,u.clusters,u.must_change FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1", tokenOf(req), Date.now()) : undefined);
const cookie = (res, value, age) => res.setHeader("Set-Cookie", `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/${age == null ? "" : `; Max-Age=${age}`}${ONLINE ? "; Secure" : ""}`);
const device = (ua = "") => `${/Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser"} on ${/Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone or iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "an unknown device"}`;
export function startSession(req, res, id, keep = true) {
  const t = crypto.randomBytes(32).toString("base64url");
  run("DELETE FROM sessions WHERE expires<?", Date.now());
  run("INSERT INTO sessions(token,user_id,expires,created_at,agent) VALUES(?,?,?,?,?)", sha(t), id, Date.now() + (keep ? LONG : SHORT) * 1000, now(), device(req.headers["user-agent"]));
  run("UPDATE users SET last_login=? WHERE id=?", now(), id);
  cookie(res, t, keep ? LONG : null); // without an age, the browser forgets it when it closes
}
export function endSession(req, res) { run("DELETE FROM sessions WHERE token=?", tokenOf(req)); cookie(res, "", 0); }
export const sessions = (req, user) => all("SELECT token,created_at,agent FROM sessions WHERE user_id=? AND expires>? ORDER BY created_at DESC", user.id, Date.now())
  .map((s) => ({ id: s.token.slice(0, 16), at: s.created_at, device: s.agent || "Unknown device", current: s.token === tokenOf(req) }));
