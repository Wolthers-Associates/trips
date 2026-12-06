// A small in-memory stand-in for the Supabase admin client, enough for the
// query shapes this app uses. Reads filter rows by eq/in/ilike; writes are
// recorded in `calls` (and inserts are appended) so tests can assert them.
type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

export interface FakeCall {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  payload?: unknown;
  filters: string[];
  /** The values given to each `in` filter, by column. */
  ins?: Record<string, unknown[]>;
}

/** `failures` makes a write fail, keyed "table:op" (e.g. "trip_groups:insert"), like a constraint violation. */
export function fakeAdmin(tables: Record<string, Row[]>, rpc: Record<string, unknown> = {}, failures: Record<string, string> = {}) {
  const calls: FakeCall[] = [];
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const storageCalls: { bucket: string; op: string; args: unknown[] }[] = [];

  // Storage stub: each call is recorded; failable via failures["storage:<op>"].
  const storageOp = (bucket: string, op: string, data: unknown) => async (...args: unknown[]) => {
    storageCalls.push({ bucket, op, args });
    const failure = failures[`storage:${op}`];
    return failure ? { data: null, error: { message: failure } } : { data, error: null };
  };
  const storage = {
    from: (bucket: string) => ({
      remove: storageOp(bucket, "remove", []),
      createSignedUrls: async (...args: unknown[]) => {
        const paths = (args[0] as string[]) ?? [];
        return storageOp(bucket, "createSignedUrls", paths.map((path) => ({ path, signedUrl: `https://storage.test/sign/${path}`, error: null })))(...args);
      },
      createSignedUploadUrl: async (...args: unknown[]) => {
        const path = String(args[0] ?? "");
        return storageOp(bucket, "createSignedUploadUrl", { signedUrl: "https://storage.test/upload", token: `tok-${path}`, path })(...args);
      },
      download: storageOp(bucket, "download", null),
    }),
  };

  function builder(table: string) {
    let op: FakeCall["op"] = "select";
    let payload: unknown;
    const filters: Filter[] = [];
    const filterNames: string[] = [];
    const ins: Record<string, unknown[]> = {};
    let single: "single" | "maybe" | null = null;
    let limit: number | null = null;
    let range: [number, number] | null = null;

    const rows = () => (tables[table] ??= []);

    const run = () => {
      const call: FakeCall = { table, op, payload, filters: filterNames };
      // Non-enumerable, so existing deep-equality assertions on calls are unaffected.
      Object.defineProperty(call, "ins", { value: ins, enumerable: false });
      calls.push(call);
      const failure = failures[`${table}:${op}`];
      if (failure) return { data: null, error: { message: failure } };
      const matched = rows().filter((r) => filters.every((f) => f(r)));
      if (op === "insert" || op === "upsert") {
        const list = (Array.isArray(payload) ? payload : [payload]) as Row[];
        const inserted = list.map((r, i) => ({ id: r.id ?? `${table}-${rows().length + i + 1}`, ...r }));
        rows().push(...inserted);
        return { data: single ? inserted[0] : inserted, error: null };
      }
      if (op === "update") {
        matched.forEach((r) => Object.assign(r, payload as Row));
        return { data: matched, error: null };
      }
      if (op === "delete") {
        tables[table] = rows().filter((r) => !matched.includes(r));
        return { data: matched, error: null };
      }
      // Like PostgREST, a read returns at most 1,000 rows.
      const ranged = range === null ? matched.slice(0, 1000) : matched.slice(range[0], Math.min(range[1] + 1, range[0] + 1000));
      const limited = limit === null ? ranged : ranged.slice(0, limit);
      if (single) {
        const row = limited[0] ?? null;
        if (!row && single === "single") return { data: null, error: { message: "not found" } };
        return { data: row, error: null };
      }
      return { data: limited, error: null };
    };

    const b = {
      select: () => b,
      insert: (p: unknown) => ((op = "insert"), (payload = p), b),
      upsert: (p: unknown) => ((op = "upsert"), (payload = p), b),
      update: (p: unknown) => ((op = "update"), (payload = p), b),
      delete: () => ((op = "delete"), b),
      eq: (col: string, val: unknown) => (filterNames.push(`${col}=${val}`), filters.push((r) => r[col] === val), b),
      neq: (col: string, val: unknown) => (filterNames.push(`${col}!=${val}`), filters.push((r) => r[col] !== val), b),
      in: (col: string, vals: unknown[]) => (filterNames.push(`${col} in`), (ins[col] = vals), filters.push((r) => vals.includes(r[col])), b),
      // `is null`: a column the row doesn't have counts as null.
      is: (col: string, val: null) => (filterNames.push(`${col} is ${val}`), filters.push((r) => (r[col] ?? null) === val), b),
      ilike: (col: string, pattern: string) => {
        const re = new RegExp(
          // PostgREST treats unescaped %, _ and * as wildcards in (i)like.
          "^" +
            pattern
              .split(/(\\[_%*\\]|[%*_])/)
              .map((part) =>
                part === "%" || part === "*" ? ".*" : part === "_" ? "." : part.replace(/^\\/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
              )
              .join("") +
            "$",
          "i",
        );
        filterNames.push(`${col}~${pattern}`);
        filters.push((r) => re.test(String(r[col] ?? "")));
        return b;
      },
      order: () => b,
      limit: (n: number) => ((limit = n), b),
      range: (from: number, to: number) => ((range = [from, to]), b),
      single: () => ((single = "single"), b),
      maybeSingle: () => ((single = "maybe"), b),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return b;
  }

  const client = {
    from: (table: string) => builder(table),
    storage,
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      return { data: rpc[fn] ?? [], error: null };
    },
  };

  return { client, tables, calls, rpcCalls, storageCalls };
}
