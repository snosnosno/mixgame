import { koreaToday } from "../../src/credits/ledger";
import type { Store } from "./store";

/** The part of Cloudflare's KV binding the backup uses. */
export interface KvLike {
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

const DAY = 86_400;
/** D1 itself goes back only 7 days. */
const DAILY_TTL = 90 * DAY;
/** Payment records are kept for 5 years (e-commerce act), and a little longer here. */
const MONTHLY_TTL = (5 * 366 + 31) * DAY;

const literal = (v: unknown) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const insert = (table: string, row: Record<string, unknown>) => `INSERT OR IGNORE INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(literal).join(", ")});`;

/**
 * Every payment and refund as SQL that puts back the missing rows and leaves the others alone. Accounts
 * come as bare numbers (an order needs one); no email, credit history or token is in here.
 */
export async function paymentsSql(store: Store, at: string): Promise<string> {
  const { accounts, orders, refunds } = await store.paymentRows();
  return [
    `-- Dealer Master payments, ${at}: ${orders.length} orders, ${refunds.length} refunds. Restore: server/README.md`,
    ...accounts.map((r) => insert("accounts", r)),
    ...orders.map((r) => insert("orders", r)),
    ...refunds.map((r) => insert("refunds", r)),
    "",
  ].join("\n");
}

/** Saves today's copy (each run replaces it) and this month's. */
export async function backupPayments(store: Store, kv: KvLike | undefined, now: Date): Promise<void> {
  if (!kv) throw new Error("no BACKUPS binding");
  const sql = await paymentsSql(store, now.toISOString());
  const day = koreaToday(now);
  await kv.put(`payments/daily/${day}.sql`, sql, { expirationTtl: DAILY_TTL });
  await kv.put(`payments/monthly/${day.slice(0, 7)}.sql`, sql, { expirationTtl: MONTHLY_TTL });
}
