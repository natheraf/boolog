#!/usr/bin/env node
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

const REPO = process.env.BOOLOG_REPO || "natheraf/boolog";
const API = "https://api.github.com";
const DEFAULT_LAN_BASE = "http://192.168.1.202:8103";

function headers() {
  const token = process.env.GITHUB_PAT;
  if (!token) throw new Error("GITHUB_PAT is required");
  return { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
}

async function api(path) {
  const res = await fetch(API + path, { headers: headers(), signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GitHub API GET ${path} -> ${res.status} ${res.statusText}`);
  return res.json();
}

export function parseDeployComment(body) {
  const text = body || "";
  const m = /Preview deployed:\s*(\S+)\s*\(([0-9a-fA-F]{7,40})\)/.exec(text);
  if (!m) return null;
  const lan = /LAN:\s*(\S+)/.exec(text);
  return { url: m[1], sha: m[2].toLowerCase(), lanUrl: lan ? lan[1] : null };
}

function shaMatches(a, b) {
  a = (a || "").toLowerCase();
  b = (b || "").toLowerCase();
  if (a.length < 7 || b.length < 7) return false;
  return a === b || a.startsWith(b) || b.startsWith(a);
}

function isBot(comment) {
  const u = comment && comment.user;
  return Boolean(u && (u.type === "Bot" || /\[bot\]$/.test(u.login || "")));
}

// Exhaustive client-side scan. GitHub's issue-comments endpoint ignores
// sort/direction, so a "newest first" window can silently miss fresh comments;
// paging fully and sorting here cannot.
function deployComments(comments) {
  const out = [];
  for (const c of comments || []) {
    if (!isBot(c)) continue;
    const parsed = parseDeployComment(c.body);
    if (parsed) out.push({ ...parsed, created_at: c.created_at });
  }
  out.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  return out;
}

export function findDeployForSha(comments, targetSha) {
  const matches = deployComments(comments).filter((d) => shaMatches(d.sha, targetSha));
  return matches.length ? matches[matches.length - 1] : null;
}

export function newestDeployComment(comments) {
  const all = deployComments(comments);
  return all.length ? all[all.length - 1] : null;
}

async function fetchCommentsAll(prNumber, { perPage = 100, maxPages = 30 } = {}) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await api(`/repos/${REPO}/issues/${prNumber}/comments?per_page=${perPage}&page=${page}`);
    if (!Array.isArray(batch)) throw new Error(`comments for #${prNumber} page ${page} were not an array`);
    out.push(...batch);
    if (batch.length < perPage) break;
  }
  return out;
}

async function getPr(prNumber) {
  const pr = await api(`/repos/${REPO}/pulls/${prNumber}`);
  return { number: pr.number, title: pr.title, state: pr.state, headSha: pr.head.sha, headRef: pr.head.ref };
}

async function verifyLan(lanBase, prNumber) {
  const base = lanBase.replace(/\/$/, "");
  const result = { pageStatus: null, hasRoot: false, prefixed: false, chainOk: false, detail: "" };
  try {
    const res = await fetch(`${base}/${prNumber}/`, { signal: AbortSignal.timeout(10000) });
    const text = await res.text();
    result.pageStatus = res.status;
    result.hasRoot = /id=["']?root/.test(text);
    result.prefixed = text.includes(`/${prNumber}/`);
  } catch (e) {
    result.detail = `page fetch failed: ${e.message}`;
    return result;
  }
  try {
    await fetch(`${base}/${prNumber}/api/resources/get`, { signal: AbortSignal.timeout(10000) });
    result.chainOk = true;
  } catch (e) {
    result.detail += ` api chain failed: ${e.message}`;
  }
  return result;
}

function selfTest() {
  const checks = [];
  const ok = (name, cond) => checks.push({ name, pass: Boolean(cond) });
  const sha = "6e35188f29e349ed78bc4ef5d13982611e6ca315";
  const deploy = (s, t) => ({
    user: { login: "github-actions[bot]", type: "Bot" },
    created_at: t,
    body: `Preview deployed: https://previewboolog.ericma.net/115/ (${s})\nLAN: http://192.168.1.202:8103/115/`,
  });

  ok("finds a deploy comment for the matching sha", findDeployForSha([deploy(sha, "2026-12-31T02:40:41Z")], sha)?.sha === sha);
  ok("misses a non-matching sha", findDeployForSha([deploy(sha, "2026-12-31T02:40:41Z")], "0000000000000000000000000000000000000000") === null);

  const history = [
    { user: { login: "natheraf-LLM" }, created_at: "2026-12-30T23:40:23Z", body: "/deploy" },
    { user: { login: "natheraf-LLM" }, created_at: "2026-12-30T23:52:16Z", body: "/deploy root" },
    deploy("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "2026-12-30T23:53:15Z"),
    { user: { login: "natheraf" }, created_at: "2026-12-31T02:11:59Z", body: "/deploy" },
    deploy("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "2026-12-31T02:19:53Z"),
    deploy(sha, "2026-12-31T02:40:41Z"),
  ];
  ok("finds a target buried in an oldest-first history", findDeployForSha(history, sha)?.sha === sha);
  ok("does not confuse a different deploy in the same history", findDeployForSha(history, "cccccccccccccccccccccccccccccccccccccccc") === null);
  ok("picks the newest deploy when a sha shipped twice", findDeployForSha([deploy(sha, "2026-12-31T01:00:00Z"), deploy(sha, "2026-12-31T02:40:41Z")], sha)?.created_at === "2026-12-31T02:40:41Z");
  ok("parses the LAN url", parseDeployComment(deploy(sha, "x").body)?.lanUrl === "http://192.168.1.202:8103/115/");
  ok("newest deploy comment is the latest one", newestDeployComment(history)?.sha === sha);

  const failed = checks.filter((c) => !c.pass);
  for (const c of checks) console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name}`);
  console.log(`self-test: ${checks.length - failed.length}/${checks.length} passed`);
  return failed.length === 0;
}

function printHelp() {
  console.log(`Usage: node preview/watch-deploy.mjs --pr N [--pr M ...] [options]

Watches per-PR preview deploys, proves its detector first, and reports.

Options:
  --pr N          PR to watch (repeatable, or comma-separated)
  --sha SHA       Override the head sha to watch for (testing the miss path)
  --timeout SEC   Overall deadline, default 900 (0 with --once is a single pass)
  --interval SEC  Poll interval, default 15
  --lan-base URL  LAN router base, default ${DEFAULT_LAN_BASE}
  --once          Single detection pass, no polling
  --no-verify     Skip the LAN serving check
  --self-test     Run the detection proof and exit
  --help          Show this help`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      pr: { type: "string", multiple: true },
      sha: { type: "string" },
      timeout: { type: "string", default: "900" },
      interval: { type: "string", default: "15" },
      "lan-base": { type: "string", default: DEFAULT_LAN_BASE },
      once: { type: "boolean", default: false },
      "no-verify": { type: "boolean", default: false },
      "self-test": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) return printHelp(), 0;
  if (values["self-test"]) return selfTest() ? 0 : 1;

  const prNumbers = (values.pr || [])
    .flatMap((p) => p.split(","))
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  if (prNumbers.length === 0) {
    console.error("No PRs given. Use --pr N (repeatable), or --self-test to prove the detector.");
    return 2;
  }

  if (!selfTest()) {
    console.error("DETECTION PROOF FAILED - refusing to watch with an unproven detector.");
    return 1;
  }
  console.log("detection proof: OK");

  const timeoutSec = Number(values.timeout);
  const intervalSec = Number(values.interval);
  const lanBase = values["lan-base"];
  const verify = !values["no-verify"];

  const targets = [];
  for (const n of prNumbers) {
    const pr = await getPr(n);
    if (pr.state !== "open") console.log(`note: #${n} is ${pr.state}; still checking its head`);
    const sha = (values.sha || pr.headSha).toLowerCase();
    targets.push({ number: n, headSha: sha, title: pr.title, observed: false, comment: null, lan: null, commentsSeen: 0, error: null });
    console.log(`watching #${n} head ${sha.slice(0, 7)} - ${pr.title}`);
  }

  const deadline = values.once ? Date.now() : Date.now() + timeoutSec * 1000;
  for (;;) {
    for (const t of targets) {
      if (t.observed) continue;
      let comments;
      try {
        comments = await fetchCommentsAll(t.number);
      } catch (e) {
        t.error = e.message;
        continue;
      }
      t.commentsSeen = comments.length;
      const found = findDeployForSha(comments, t.headSha);
      if (found) {
        t.observed = true;
        t.comment = found;
        if (verify) t.lan = await verifyLan(lanBase, t.number);
        console.log(`#${t.number} OBSERVED deploy ${found.sha.slice(0, 7)} @ ${found.created_at}`);
      }
    }
    if (targets.every((t) => t.observed)) break;
    if (values.once || Date.now() >= deadline) break;
    await sleep(intervalSec * 1000);
  }

  let allOk = true;
  console.log("\n=== deploy watch report ===");
  for (const t of targets) {
    if (t.observed) {
      const lanInfo = t.lan
        ? ` | LAN page=${t.lan.pageStatus} root=${t.lan.hasRoot} prefixed=${t.lan.prefixed} chain=${t.lan.chainOk}`
        : " | LAN not verified";
      console.log(`#${t.number} ${t.headSha.slice(0, 7)}: DEPLOYED ${t.comment.url}${lanInfo}`);
      if (verify && t.lan && !(t.lan.pageStatus === 200 && t.lan.hasRoot && t.lan.prefixed && t.lan.chainOk)) allOk = false;
    } else {
      allOk = false;
      let diag = t.error ? `error: ${t.error}` : `head not seen after ${t.commentsSeen} comments scanned`;
      if (!t.error) {
        try {
          const newest = newestDeployComment(await fetchCommentsAll(t.number));
          if (newest) diag += `; newest deploy comment is for ${newest.sha.slice(0, 7)} @ ${newest.created_at}`;
        } catch {}
      }
      console.log(`#${t.number} ${t.headSha.slice(0, 7)}: NOT OBSERVED (${diag})`);
    }
  }
  console.log(allOk ? "RESULT: all deploys observed and serving" : "RESULT: one or more deploys not verified");
  return allOk ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`fatal: ${err.message}`);
    process.exit(1);
  },
);
