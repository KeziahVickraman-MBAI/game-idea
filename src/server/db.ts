import type { Client, InValue } from '@libsql/client';

export interface Rows<T> { results: T[] }

/** A query with its values. Runs alone, or with others inside one `batch`. */
export class Statement {
  constructor(private readonly client: Client, readonly sql: string, readonly args: InValue[] = []) {}
  bind(...args: InValue[]): Statement {
    return new Statement(this.client, this.sql, args);
  }
  async all<T>(): Promise<Rows<T>> {
    return { results: (await this.client.execute({ sql: this.sql, args: this.args })).rows as unknown as T[] };
  }
  async first<T>(): Promise<T | null> {
    return (await this.all<T>()).results[0] ?? null;
  }
  async run(): Promise<void> {
    await this.client.execute({ sql: this.sql, args: this.args });
  }
}

/** SQLite, hosted by Turso in production and a plain file everywhere else. */
export class Db {
  constructor(private readonly client: Client) {}
  prepare(sql: string): Statement {
    return new Statement(this.client, sql);
  }
  /** One transaction: every statement takes effect, or none does. */
  async batch<T>(list: Statement[]): Promise<Rows<T>[]> {
    const reads = list.every((s) => /^\s*select/i.test(s.sql));
    const done = await this.client.batch(list.map(({ sql, args }) => ({ sql, args })), reads ? 'read' : 'write');
    return done.map((r) => ({ results: r.rows as unknown as T[] }));
  }
  close(): void {
    this.client.close();
  }
}

/** Makes a client. Vercel gets the HTTPS one, because the one that also reads files needs a native binary. */
export type CreateClient = (config: { url: string; authToken?: string; intMode: 'number' }) => Client;

export const openDb = (createClient: CreateClient, url: string, authToken?: string): Db =>
  new Db(createClient({ url, intMode: 'number', ...(authToken ? { authToken } : {}) }));
