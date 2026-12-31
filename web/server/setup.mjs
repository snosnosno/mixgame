#!/usr/bin/env node
/**
 * One-command setup of the credits server (server/README.md "배포 순서"), from web/:
 *
 *   npm run server:setup
 *
 * Steps, each skipped when already done, so it is safe to run again (and after any server change):
 * Cloudflare login → D1 database (created once, its id written into wrangler.jsonc) → migrations →
 * deploy → ADMIN_TOKEN (generated, shown once) → TOSS_SECRET_KEY (live key, optional, pasted into wrangler's prompt,
 * never through this script's output) → PayApp keys (the same way) → health check → the values to put in GitHub and Toss.
 *
 * Works on Windows, macOS and Linux (plain Node, no bash). Secrets never land in a file or the log.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DB_NAME = "dealer-master-credits";
/** PayApp keys and where the operator finds them. All four are needed. */
const PAYAPP_SECRETS = [
  ["PAYAPP_USERID", "페이앱 판매자 아이디"],
  ["PAYAPP_LINKKEY", "연동 KEY"],
  ["PAYAPP_LINKVAL", "연동 VALUE"],
  ["PAYAPP_REQUESTKEY", "결제 KEY"],
];
const PLACEHOLDER = "REPLACE_WITH_D1_DATABASE_ID";

/** The D1 id in wrangler.jsonc, or null while it is still the placeholder. */
export function configuredDatabaseId(jsonc) {
  const m = jsonc.match(/"database_id"\s*:\s*"([^"]*)"/);
  if (!m) throw new Error("wrangler.jsonc has no database_id");
  return m[1] === PLACEHOLDER || m[1] === "" ? null : m[1];
}

/** wrangler.jsonc with its database_id set (comments and layout kept). */
export function withDatabaseId(jsonc, id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error(`not a D1 id: ${id}`);
  return jsonc.replace(/("database_id"\s*:\s*")[^"]*(")/, `$1${id}$2`);
}

/** The id of the database named DB_NAME in `wrangler d1 list --json` output, or null. */
export function findDatabaseId(listJson) {
  const list = JSON.parse(listJson);
  const db = (Array.isArray(list) ? list : []).find((d) => d && d.name === DB_NAME);
  return db ? (db.uuid ?? db.id ?? null) : null;
}

/** The workers.dev (or custom) address `wrangler deploy` printed, or null. */
export function deployedUrl(output) {
  const m = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i);
  return m ? m[0] : null;
}

/** Secret names in `wrangler secret list` output (JSON array of {name}). */
export function secretNames(listJson) {
  try {
    const list = JSON.parse(listJson);
    return new Set((Array.isArray(list) ? list : []).map((s) => s && s.name).filter(Boolean));
  } catch {
    return new Set();
  }
}

// ---------------------------------------------------------------------------------------------

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = join(WEB, "server", "wrangler.jsonc");
const C = ["-c", "server/wrangler.jsonc"];

/** Runs wrangler. `capture` returns stdout; otherwise the user sees it (and can type into it). */
function wrangler(args, { capture = false, input } = {}) {
  const r = spawnSync("npx", ["--yes", "wrangler@4", ...args], {
    cwd: WEB,
    shell: process.platform === "win32",
    encoding: "utf8",
    input,
    stdio: capture || input !== undefined ? ["pipe", "pipe", "inherit"] : "inherit",
  });
  if (capture || input !== undefined) process.stdout.write(capture ? "" : (r.stdout ?? ""));
  return { ok: r.status === 0, out: r.stdout ?? "" };
}

function must(result, what) {
  if (!result.ok) {
    console.error(`\n✗ ${what} 단계에서 멈췄습니다. 위의 오류를 확인한 뒤 같은 명령을 다시 실행하면 이어서 진행합니다.`);
    process.exit(1);
  }
  return result;
}

const step = (n, text) => console.log(`\n[${n}/8] ${text}`);

async function main() {
  // A fresh prompt per question, closed straight after, so wrangler's own prompts get a clean terminal.
  const ask = async (q) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return (await rl.question(q)).trim().toLowerCase();
    } finally {
      rl.close();
    }
  };

  step(1, "Cloudflare 로그인 확인");
  if (!wrangler(["whoami"], { capture: true }).out.match(/associated with the email|You are logged in/i)) {
    console.log("브라우저가 열리면 Cloudflare에 로그인하고 Allow를 누르세요.");
    must(wrangler(["login"]), "로그인");
  } else console.log("✓ 로그인되어 있습니다.");

  step(2, `D1 데이터베이스 ${DB_NAME}`);
  let id = configuredDatabaseId(readFileSync(CONFIG, "utf8"));
  if (id) console.log(`✓ wrangler.jsonc에 이미 있습니다 (${id}).`);
  else {
    id = findDatabaseId(must(wrangler(["d1", "list", "--json"], { capture: true }), "D1 목록").out);
    if (!id) {
      must(wrangler(["d1", "create", DB_NAME]), "D1 만들기");
      id = findDatabaseId(must(wrangler(["d1", "list", "--json"], { capture: true }), "D1 목록").out);
    }
    if (!id) must({ ok: false }, "D1 id 찾기");
    writeFileSync(CONFIG, withDatabaseId(readFileSync(CONFIG, "utf8"), id));
    console.log(`✓ ${id} 를 server/wrangler.jsonc에 적었습니다. 이 파일 변경은 커밋해 두세요.`);
  }

  step(3, "테이블 만들기(마이그레이션)");
  must(wrangler(["d1", "migrations", "apply", DB_NAME, "--remote", ...C], { input: "y\n" }), "마이그레이션");

  step(4, "서버 배포");
  const dep = must(wrangler(["deploy", ...C], { capture: true }), "배포");
  process.stdout.write(dep.out);
  const url = deployedUrl(dep.out);
  if (!url) console.log("! 주소를 읽지 못했습니다. 위 출력의 https://…workers.dev 주소를 쓰세요.");

  const secrets = secretNames(wrangler(["secret", "list", ...C], { capture: true }).out);

  step(5, "운영자 토큰(ADMIN_TOKEN)");
  if (secrets.has("ADMIN_TOKEN")) console.log("✓ 이미 있습니다.");
  else {
    const token = randomBytes(32).toString("hex");
    must(wrangler(["secret", "put", "ADMIN_TOKEN", ...C], { input: `${token}\n` }), "ADMIN_TOKEN 저장");
    console.log("\n  운영자 화면 비밀번호입니다. 지금 비밀번호 관리자에 저장하세요. 다시 보여 주지 않습니다:");
    console.log(`\n    ${token}\n`);
    await ask("  저장했으면 Enter ");
  }

  step(6, "토스 시크릿 키(TOSS_SECRET_KEY)");
  if (secrets.has("TOSS_SECRET_KEY")) console.log("✓ 이미 있습니다. 바꿀 때: npx wrangler secret put TOSS_SECRET_KEY -c server/wrangler.jsonc");
  else if ((await ask("  토스페이먼츠 라이브 시크릿 키(live_sk_…)를 지금 넣을까요? [y/N] ")) === "y") {
    console.log("  테스트 키(test_…)는 이 서버가 받지 않습니다. 돈을 내지 않고 충전되기 때문입니다.");
    console.log("  아래 입력란에 키를 붙여 넣고 Enter (화면에 보이지 않을 수 있습니다).");
    must(wrangler(["secret", "put", "TOSS_SECRET_KEY", ...C]), "TOSS_SECRET_KEY 저장");
  } else console.log("  건너뜀. 키를 받은 뒤 이 명령을 다시 실행하면 이 단계만 진행합니다.");

  step(7, "페이앱 연동 키(PAYAPP_*)");
  const missing = PAYAPP_SECRETS.filter(([name]) => !secrets.has(name));
  if (missing.length === 0) console.log("✓ 이미 있습니다. 바꿀 때: npx wrangler secret put PAYAPP_LINKKEY -c server/wrangler.jsonc 처럼 하나씩 넣습니다.");
  else if ((await ask("  페이앱 판매자 관리 > 설정 > 연동정보의 값을 지금 넣을까요? [y/N] ")) === "y") {
    for (const [name, label] of missing) {
      console.log(`  ${label}: 아래 입력란에 붙여 넣고 Enter`);
      must(wrangler(["secret", "put", name, ...C]), `${name} 저장`);
    }
  } else console.log("  건너뜀. 페이앱으로 받을 때 이 명령을 다시 실행하면 이 단계만 진행합니다.");

  step(8, "상태 확인");
  if (url) {
    try {
      const res = await fetch(`${url}/v1/health`);
      console.log(res.ok ? `✓ ${url}/v1/health 응답 정상` : `! 응답 ${res.status}. 1분 뒤 다시 열어 보세요.`);
    } catch {
      console.log(`! 아직 연결되지 않습니다. 1분 뒤 ${url}/v1/health 를 브라우저로 열어 보세요.`);
    }
  }
  const base = url ?? "https://<Worker 주소>";
  console.log(`
────────────────────────────────────────────
남은 일 (plan/LAUNCH_CHECKLIST.md 참고)
1. GitHub 저장소 → Settings → Secrets and variables → Actions → Variables
     NEXT_PUBLIC_CREDITS_API = ${base}
     NEXT_PUBLIC_PAYMENT_PROVIDER = payapp 또는 toss   (결제를 켤 때. toss면 NEXT_PUBLIC_TOSS_CLIENT_KEY도)
2. 토스로 받을 때만: 토스페이먼츠 개발자센터 → 웹훅 → 등록
     URL ${base}/v1/webhooks/toss   이벤트 PAYMENT_STATUS_CHANGED
3. 운영자 화면: ${base}/admin  (ADMIN_TOKEN 입력)
────────────────────────────────────────────`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
