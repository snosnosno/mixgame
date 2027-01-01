import { productById } from "../../src/credits/catalog";
import { paidEntry, refundEntry, type Entry } from "../../src/credits/ledger";

/** The part of Cloudflare's D1 binding this server uses (also implemented over node:sqlite in tests). */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface D1Like {
  prepare(sql: string): D1Statement;
  /** Runs the statements in one transaction: all of them or none. */
  batch(statements: D1Statement[]): Promise<{ meta: { changes: number } }[]>;
}

/** New orders are "portone" or "transfer" (a bank transfer the operator confirms); the others are kept in old orders. */
export type Provider = "portone" | "transfer" | "payapp" | "toss";

/** Days a bank transfer order is shown to the player as waiting. */
export const TRANSFER_DAYS = 3;
/** How long the operator still sees it: money may come in late. */
const TRANSFER_LATE_DAYS = 14;
/** An unpaid order's payer name is cleared after this. */
const PAYER_DAYS = 30;
const daysBefore = (at: string, days: number) => new Date(Date.parse(at) - days * 86_400_000).toISOString();

export interface Order {
  orderId: string;
  accountId: string;
  productId: string;
  credits: number;
  amount: number;
  status: "created" | "paid" | "refunded";
  /** The provider's own number for the payment, once paid. */
  paymentKey: string | null;
  provider: Provider;
  createdAt: string;
  paidAt: string | null;
  /** The name a bank transfer comes in under; null for the others. */
  payer: string | null;
}

export interface Refund {
  ref: string;
  orderId: string;
  credits: number;
  amount: number;
  reason: string;
  status: "pending" | "done";
  at: string;
}

/** A problem waiting for the operator (alerts.ts). */
export interface Alert {
  kind: string;
  count: number;
  detail: string;
  firstAt: string;
  lastAt: string;
}

type Row = Record<string, unknown>;

/** One Korean day on the operator page. */
export interface DayStats {
  day: string;
  orders: number;
  sales: number;
  refunds: number;
  earned: number;
  spent: number;
  plays: number;
  ads: number;
  accounts: number;
}
type DayRow = Partial<DayStats> & { day: string };

const ORDER = "order_id AS orderId, account_id AS accountId, product_id AS productId, credits, amount, status, payment_key AS paymentKey, provider, created_at AS createdAt, paid_at AS paidAt, payer";
const REFUND = "ref, order_id AS orderId, credits, amount, reason, status, at";
/** Timestamps are UTC; the service's day is Korea's. */
const DAY = (column: string) => `date(${column}, '+9 hours')`;

/** Storage for accounts, the ledger, orders and refunds. */
export class Store {
  constructor(private db: D1Like) {}

  private async all<T>(sql: string, ...values: unknown[]): Promise<T[]> {
    return (await this.db.prepare(sql).bind(...values).all<T>()).results;
  }

  private insertEntry(accountId: string, e: Entry) {
    return this.db.prepare("INSERT OR IGNORE INTO ledger (account_id, reason, ref, kind, delta, at) VALUES (?, ?, ?, ?, ?, ?)").bind(accountId, e.reason, e.ref, e.kind, e.delta, e.at);
  }

  /** A new account together with its first ledger entries. */
  async createAccount(id: string, tokenHash: string, at: string, entries: readonly Entry[]) {
    await this.db.batch([
      this.db.prepare("INSERT INTO accounts (id, token_hash, created_at) VALUES (?, ?, ?)").bind(id, tokenHash, at),
      ...entries.map((e) => this.insertEntry(id, e)),
    ]);
  }

  async accountByToken(tokenHash: string): Promise<string | null> {
    const row = await this.db.prepare("SELECT id FROM accounts WHERE token_hash = ?").bind(tokenHash).first<{ id: string }>();
    return row?.id ?? null;
  }

  async account(id: string): Promise<{ id: string; createdAt: string; deleted: boolean } | null> {
    const row = await this.db.prepare("SELECT id, created_at AS createdAt, token_hash AS hash FROM accounts WHERE id = ?").bind(id).first<{ id: string; createdAt: string; hash: string }>();
    return row ? { id: row.id, createdAt: row.createdAt, deleted: row.hash.startsWith("deleted:") } : null;
  }

  /** The account a Supabase user is linked to. */
  async accountOfUser(userId: string): Promise<string | null> {
    const row = await this.db.prepare("SELECT account_id AS id FROM members WHERE user_id = ?").bind(userId).first<{ id: string }>();
    return row?.id ?? null;
  }

  async member(accountId: string): Promise<{ email: string; linkedAt: string } | null> {
    return this.db.prepare("SELECT email, linked_at AS linkedAt FROM members WHERE account_id = ?").bind(accountId).first<{ email: string; linkedAt: string }>();
  }

  async accountOfEmail(email: string): Promise<string | null> {
    const row = await this.db.prepare("SELECT account_id AS id FROM members WHERE email = ? ORDER BY linked_at DESC").bind(email.toLowerCase()).first<{ id: string }>();
    return row?.id ?? null;
  }

  /**
   * Links an anonymous account to a Supabase user, and retires its anonymous token in the same step
   * (a copied recovery code must not get around the password). False when the user or the account
   * was linked meanwhile.
   */
  async link(accountId: string, m: { userId: string; email: string; agreedAt: string }, at: string): Promise<boolean> {
    try {
      await this.db.batch([
        this.db.prepare("INSERT INTO members (account_id, user_id, email, agreed_at, linked_at) VALUES (?, ?, ?, ?, ?)").bind(accountId, m.userId, m.email, m.agreedAt, at),
        this.db.prepare("UPDATE accounts SET token_hash = ? WHERE id = ?").bind(`member:${accountId}`, accountId),
      ]);
      return true;
    } catch (e) {
      if ((await this.accountOfUser(m.userId)) || (await this.member(accountId))) return false;
      throw e;
    }
  }

  /**
   * Deletes a player's data on request: the recovery code stops working and the credit history goes.
   * Orders and refunds stay for the period the e-commerce act requires.
   */
  async deleteAccount(id: string) {
    await this.db.batch([
      this.db.prepare("UPDATE accounts SET token_hash = ? WHERE id = ?").bind(`deleted:${id}`, id),
      this.db.prepare("DELETE FROM ledger WHERE account_id = ?").bind(id),
      // Logging in stops reaching this account. The Supabase user goes too when the member withdraws (withdraw.ts).
      this.db.prepare("DELETE FROM members WHERE account_id = ?").bind(id),
    ]);
  }

  entries(accountId: string): Promise<Entry[]> {
    return this.all<Entry>("SELECT reason, ref, kind, delta, at FROM ledger WHERE account_id = ? ORDER BY id", accountId);
  }

  /** Adds entries; ones already there (same reason, ref, kind) are skipped. Returns the new ones. */
  async addEntries(accountId: string, entries: readonly Entry[]): Promise<Entry[]> {
    const done = await this.db.batch(entries.map((e) => this.insertEntry(accountId, e)));
    return entries.filter((_, i) => done[i].meta.changes > 0);
  }

  /** Takes entries back (undoing a spend that raced another one into a negative balance). */
  async removeEntries(accountId: string, entries: readonly Entry[]) {
    await this.db.batch(entries.map((e) => this.db.prepare("DELETE FROM ledger WHERE account_id = ? AND reason = ? AND ref = ? AND kind = ?").bind(accountId, e.reason, e.ref, e.kind)));
  }

  async createOrder(o: Pick<Order, "orderId" | "accountId" | "productId" | "credits" | "amount" | "provider"> & { payer?: string }, at: string) {
    await this.db
      .prepare("INSERT INTO orders (order_id, account_id, product_id, credits, amount, provider, payer, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?)")
      .bind(o.orderId, o.accountId, o.productId, o.credits, o.amount, o.provider, o.payer ?? null, at)
      .run();
  }

  order(orderId: string): Promise<Order | null> {
    return this.db.prepare(`SELECT ${ORDER} FROM orders WHERE order_id = ?`).bind(orderId).first<Order>();
  }

  /** An account's bank transfers still waiting for the money, newest first. */
  waitingTransfersOf(accountId: string, at: string): Promise<Order[]> {
    return this.all<Order>(`SELECT ${ORDER} FROM orders WHERE account_id = ? AND provider = 'transfer' AND status = 'created' AND created_at > ? ORDER BY created_at DESC`, accountId, daysBefore(at, TRANSFER_DAYS));
  }

  /** The bank transfers the operator may have to confirm, oldest first. Withdrawn accounts too: their money has to go back. */
  waitingTransfers(at: string): Promise<(Order & { email: string | null })[]> {
    return this.all(
      `SELECT ${ORDER}, (SELECT email FROM members m WHERE m.account_id = orders.account_id) AS email
       FROM orders WHERE provider = 'transfer' AND status = 'created' AND created_at > ? ORDER BY created_at LIMIT 200`,
      daysBefore(at, TRANSFER_LATE_DAYS),
    );
  }

  async setPayer(orderId: string, payer: string) {
    await this.db.prepare("UPDATE orders SET payer = ? WHERE order_id = ? AND status = 'created'").bind(payer, orderId).run();
  }

  /** Names on transfers that never came are not kept. */
  async forgetPayers(at: string) {
    await this.db.prepare("UPDATE orders SET payer = NULL WHERE payer IS NOT NULL AND status = 'created' AND created_at < ?").bind(daysBefore(at, PAYER_DAYS)).run();
  }

  /** An account's orders that were paid, newest first. */
  ordersOf(accountId: string): Promise<Order[]> {
    return this.all<Order>(`SELECT ${ORDER} FROM orders WHERE account_id = ? AND status <> 'created' ORDER BY created_at DESC LIMIT 50`, accountId);
  }

  /** The operator's list: refunds waiting for an answer first, then the newest. */
  recentOrders(limit: number): Promise<(Order & { email: string | null; pending: number })[]> {
    return this.all(
      `SELECT ${ORDER}, (SELECT email FROM members m WHERE m.account_id = orders.account_id) AS email,
              EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = orders.order_id AND r.status = 'pending') AS pending
       FROM orders WHERE status <> 'created' ORDER BY pending DESC, paid_at DESC LIMIT ?`,
      limit,
    );
  }

  /** Records a payment together with what it bought (credits or a pass), once. */
  async markPaid(order: Order, paymentKey: string, at: string) {
    await this.db.batch([
      this.db.prepare("UPDATE orders SET status = 'paid', payment_key = ?, paid_at = ? WHERE order_id = ? AND status = 'created'").bind(paymentKey, at, order.orderId),
      this.insertEntry(order.accountId, paidEntry(order, at)),
    ]);
  }

  refunds(orderId: string): Promise<Refund[]> {
    return this.all<Refund>(`SELECT ${REFUND} FROM refunds WHERE order_id = ? ORDER BY at, ref`, orderId);
  }

  refundsOf(accountId: string): Promise<Refund[]> {
    return this.all<Refund>(`SELECT ${REFUND} FROM refunds WHERE order_id IN (SELECT order_id FROM orders WHERE account_id = ?) ORDER BY at`, accountId);
  }

  /**
   * Takes the credits back and writes the refund down, together. Passes get a refund entry
   * of 0 credits: replay ends them at once, even while the refund is pending. False when that refund
   * already exists.
   */
  async addRefund(order: Order, r: Refund): Promise<boolean> {
    try {
      await this.db.batch([
        this.db.prepare("INSERT INTO refunds (ref, order_id, credits, amount, reason, status, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(r.ref, r.orderId, r.credits, r.amount, r.reason, r.status, r.at),
        ...(r.credits > 0 || productById(order.productId)?.kind !== "credits" ? [this.insertEntry(order.accountId, refundEntry(r.ref, r.credits, r.at))] : []),
      ]);
      return true;
    } catch (e) {
      if ((await this.refunds(order.orderId)).some((x) => x.ref === r.ref)) return false;
      throw e;
    }
  }

  /** Gives the held credits (or the pass) back: the provider refused the refund. Only this very try (`at`), and only while pending. */
  async dropRefund(order: Order, { ref, at }: Refund) {
    await this.db.batch([
      this.db
        .prepare("DELETE FROM ledger WHERE account_id = ? AND reason = 'refund' AND ref = ? AND EXISTS (SELECT 1 FROM refunds WHERE ref = ? AND at = ? AND status = 'pending')")
        .bind(order.accountId, ref, ref, at),
      this.db.prepare("DELETE FROM refunds WHERE ref = ? AND at = ? AND status = 'pending'").bind(ref, at),
    ]);
  }

  /** The money went back: the order's pending refunds are done. `closed`: nothing more to refund. */
  async settleRefunds(orderId: string, closed: boolean) {
    await this.db.batch([
      this.db.prepare("UPDATE refunds SET status = 'done' WHERE order_id = ?").bind(orderId),
      ...(closed ? [this.db.prepare("UPDATE orders SET status = 'refunded' WHERE order_id = ? AND status = 'paid'").bind(orderId)] : []),
    ]);
  }

  /** Per Korean day since `from` ("2026-12-01"), newest first; days with nothing are left out. */
  async stats(from: string): Promise<DayStats[]> {
    const since = new Date(Date.parse(`${from}T00:00:00Z`) - 9 * 3_600_000).toISOString();
    const rows = await Promise.all([
      this.all<DayRow>(`SELECT ${DAY("paid_at")} AS day, COUNT(*) AS orders, SUM(amount) AS sales FROM orders WHERE paid_at >= ? GROUP BY day`, since),
      this.all<DayRow>(`SELECT ${DAY("at")} AS day, SUM(amount) AS refunds FROM refunds WHERE status = 'done' AND at >= ? GROUP BY day`, since),
      this.all<DayRow>(
        `SELECT ${DAY("at")} AS day, SUM(CASE WHEN kind = 'free' AND delta > 0 THEN delta ELSE 0 END) AS earned,
                SUM(CASE WHEN reason IN ('play', 'theme') THEN -delta ELSE 0 END) AS spent,
                COUNT(DISTINCT CASE WHEN reason IN ('freePlay', 'passPlay', 'play') THEN ref END) AS plays, SUM(reason = 'ad') AS ads
         FROM ledger WHERE at >= ? GROUP BY day`,
        since,
      ),
      this.all<DayRow>(`SELECT ${DAY("created_at")} AS day, COUNT(*) AS accounts FROM accounts WHERE created_at >= ? GROUP BY day`, since),
    ]);
    const days = new Map<string, DayStats>();
    for (const row of rows.flat())
      days.set(row.day, { ...(days.get(row.day) ?? { day: row.day, orders: 0, sales: 0, refunds: 0, earned: 0, spent: 0, plays: 0, ads: 0, accounts: 0 }), ...row });
    return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
  }

  /** Counts a problem. One that had been quiet for a day starts again from 1. */
  async addAlert(kind: string, detail: string, at: string) {
    await this.db
      .prepare(
        `INSERT INTO alerts (kind, count, detail, first_at, last_at) VALUES (?1, 1, ?2, ?3, ?3)
         ON CONFLICT (kind) DO UPDATE SET detail = ?2, last_at = ?3,
           count = CASE WHEN julianday(?3) - julianday(last_at) > 1 THEN 1 ELSE count + 1 END,
           first_at = CASE WHEN julianday(?3) - julianday(last_at) > 1 THEN ?3 ELSE first_at END`,
      )
      .bind(kind, detail, at)
      .run();
  }

  alerts(): Promise<Alert[]> {
    return this.all<Alert>("SELECT kind, count, detail, first_at AS firstAt, last_at AS lastAt FROM alerts ORDER BY last_at DESC");
  }

  async clearAlert(kind: string) {
    await this.db.prepare("DELETE FROM alerts WHERE kind = ?").bind(kind).run();
  }

  /** Every payment and refund with all their columns, for the backup. Accounts without their token, orders without the payer's name. */
  async paymentRows(): Promise<{ accounts: Row[]; orders: Row[]; refunds: Row[] }> {
    const [accounts, orders, refunds] = await Promise.all([
      this.all<Row>("SELECT id, 'deleted:' || id AS token_hash, created_at FROM accounts WHERE id IN (SELECT account_id FROM orders WHERE status <> 'created') ORDER BY created_at, id"),
      this.all<Row>("SELECT * FROM orders WHERE status <> 'created' ORDER BY created_at, order_id"),
      this.all<Row>("SELECT refunds.* FROM refunds JOIN orders USING (order_id) WHERE orders.status <> 'created' ORDER BY at, ref"),
    ]);
    return { accounts, orders: orders.map((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== "payer"))), refunds };
  }

  /** Bought credits players still hold: what the service owes. */
  async unspentPaid(): Promise<number> {
    const [row] = await this.all<{ n: number }>("SELECT COALESCE(SUM(delta), 0) AS n FROM ledger WHERE kind = 'paid'");
    return row.n;
  }
}
