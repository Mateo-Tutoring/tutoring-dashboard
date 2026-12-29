// Encrypts a private roster file into roster.json, the only shift data this public site holds.
//   node shifts/publish.mjs /path/to/private.json
// private.json stays out of the repo: { "key", "person", "name", "updated", "cycleStart", "base"?, "baseFrom"?,
//   "shifts": [["2027-01-04","08:00","15:00"], …] }. Leave "key" out the first time and one is made and saved.
// Keep every past shift in it: a shift missing from the file is treated as cancelled.
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";

const file = process.argv[2];
const roster = JSON.parse(readFileSync(file, "utf8"));
const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const need = (ok, message) => { if (!ok) { console.error("Not published: " + message); process.exit(1); } };

need(roster.person && roster.name, "person and name are required");
need(isDate(roster.updated) && isDate(roster.cycleStart), "updated and cycleStart must be dates");
need(roster.base === undefined || (roster.base > 0 && isDate(roster.baseFrom)), "base needs a positive number and baseFrom a date");
for (const s of roster.shifts) need(s.length === 3 && isDate(s[0]) && isTime(s[1]) && isTime(s[2]) && s[1] !== s[2], "bad shift " + JSON.stringify(s));

if (!roster.key) {
  roster.key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  writeFileSync(file, JSON.stringify(roster, null, 2) + "\n");
}

// IDs come from the date, so a shift whose times change keeps any corrections made on the page
const perDay = {};
const shifts = [...roster.shifts].sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1])).map(([date, start, end]) => {
  perDay[date] = (perDay[date] || 0) + 1;
  return [`${date}-${perDay[date]}`, date, start, end];
});
const { person, name, updated, cycleStart, base, baseFrom } = roster;
// Padding hides how many shifts there are
const plain = JSON.stringify({ person, name, updated, cycleStart, base, baseFrom, shifts });
const padded = plain.padEnd(Math.ceil(plain.length / 4096) * 4096);
const key = await crypto.subtle.importKey("raw", Buffer.from(roster.key, "base64url"), "AES-GCM", false, ["encrypt"]);
const iv = crypto.getRandomValues(new Uint8Array(12));
const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(padded));
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
writeFileSync(new URL("./roster.json", import.meta.url), JSON.stringify({ iv: b64(iv), data: b64(data) }) + "\n");
console.log(`${shifts.length} shifts written to roster.json`);
