import type { Entry } from "../../src/credits/ledger";

/** The part of Cloudflare's D1 binding this server uses (also implemented over node:sqlite in tests). */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface D1Like {
  prepare(sql: string): D1Statement;
}

export interface Order {
  orderId: string;
  accountId: string;
  productId: string;
  credits: number;
  amount: number;
  status: "created" | "paid" | "refunded";
  paymentKey: string | null;
}

type OrderRow = { order_id: string; account_id: string; product_id: string; credits: number; amount: number; status: Order["status"]; payment_key: string | null };
const toOrder = (r: OrderRow): Order => ({ orderId: r.order_id, accountId: r.account_id, productId: r.product_id, credits: r.credits, amount: r.amount, status: r.status, paymentKey: r.payment_key });

/** Storage for accounts, the ledger and orders. */
export class Store {
  constructor(private db: D1Like) {}

  async createAccount(id: string, tokenHash: string, at: string) {
    await this.db.prepare("INSERT INTO accounts (id, token_hash, created_at) VALUES (?, ?, ?)").bind(id, tokenHash, at).run();
  }

  async accountByToken(tokenHash: string): Promise<string | null> {
    const row = await this.db.prepare("SELECT id FROM accounts WHERE token_hash = ?").bind(tokenHash).first<{ id: string }>();
    return row?.id ?? null;
  }

  async accountExists(id: string): Promise<boolean> {
    return (await this.db.prepare("SELECT 1 AS x FROM accounts WHERE id = ?").bind(id).first()) !== null;
  }

  async entries(accountId: string): Promise<Entry[]> {
    const { results } = await this.db.prepare("SELECT reason, ref, kind, delta, at FROM ledger WHERE account_id = ? ORDER BY id").bind(accountId).all<Entry>();
    return results;
  }

  /** Adds entries; ones already there (same reason, ref, kind) are skipped. Returns how many were new. */
  async addEntries(accountId: string, entries: readonly Entry[]): Promise<number> {
    let n = 0;
    for (const e of entries) {
      const r = await this.db
        .prepare("INSERT OR IGNORE INTO ledger (account_id, reason, ref, kind, delta, at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(accountId, e.reason, e.ref, e.kind, e.delta, e.at)
        .run();
      n += r.meta.changes;
    }
    return n;
  }

  /** Takes entries back (undoing a spend that raced another one into a negative balance). */
  async removeEntries(accountId: string, entries: readonly Entry[]) {
    for (const e of entries) await this.db.prepare("DELETE FROM ledger WHERE account_id = ? AND reason = ? AND ref = ? AND kind = ?").bind(accountId, e.reason, e.ref, e.kind).run();
  }

  async createOrder(o: Omit<Order, "status" | "paymentKey">, at: string) {
    await this.db
      .prepare("INSERT INTO orders (order_id, account_id, product_id, credits, amount, status, created_at) VALUES (?, ?, ?, ?, ?, 'created', ?)")
      .bind(o.orderId, o.accountId, o.productId, o.credits, o.amount, at)
      .run();
  }

  async order(orderId: string): Promise<Order | null> {
    const r = await this.db.prepare("SELECT order_id, account_id, product_id, credits, amount, status, payment_key FROM orders WHERE order_id = ?").bind(orderId).first<OrderRow>();
    return r ? toOrder(r) : null;
  }

  async markPaid(orderId: string, paymentKey: string, at: string) {
    await this.db.prepare("UPDATE orders SET status = 'paid', payment_key = ?, paid_at = ? WHERE order_id = ?").bind(paymentKey, at, orderId).run();
  }

  async markRefunded(orderId: string) {
    await this.db.prepare("UPDATE orders SET status = 'refunded' WHERE order_id = ?").bind(orderId).run();
  }
}
