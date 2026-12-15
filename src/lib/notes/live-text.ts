// Browser only. The live text of one open note (spec 2026-12-15): the lines as they come in, the points worth noting,
// and their copy on the device. It lives outside React because words come several times a second: the panel listens to
// `lines`, the note page only to `state`, which changes when a take starts or stops and when points come in. Nothing
// here touches the recording, which is kept and typed up by itself.
import { newNoteId } from "./ids";
import { BEFORE_LINES, MAX_POINT_LINES, parsePoints, SUGGESTED_POINTS, type LivePointIn, type SaidLine } from "./live";
import { keepInto, readInto } from "./live-languages";
import { createRun, keptLine, shownLine, type LiveLine, type LiveLineKept, type Run } from "./live-lines";
import { dropLive, readLive, writeLive, type LivePoint } from "./live-store";
import { startLiveStream, type StreamStatus } from "./live-stream";

export const POINTS_URL = "/api/visit-notes/live/points";
/** How often new lines are looked through for points, and how much has to be said to make it worth it. */
export const POINTS_EVERY_MS = 40_000;
export const MIN_NEW_LETTERS = 200;
const POINTS_TIMEOUT_MS = 60_000;
/** The device copy is written at most this often while words come in. */
export const SAVE_EVERY_MS = 2_000;

export type LiveStatus = "idle" | StreamStatus;

/** Something to read now and to hear about when it changes (useSyncExternalStore). */
export interface Source<T> {
  subscribe(listener: () => void): () => void;
  get(): T;
}

export interface LiveTextState {
  hasLines: boolean;
  points: LivePoint[];
  /** The last look for points didn't work. */
  pointsFailed: boolean;
  status: LiveStatus;
  /** The language the reader chose. */
  into: string;
}

/** The note it is for, as the page knows it now. */
export interface LiveWhere {
  /** Whose device copy (the server's draftOwnerOf); without one nothing is kept. */
  owner: string | null;
  itemId: string;
  noteId: string;
  /** The note's section titles, in order: points are sorted under them. */
  sections: string[];
}

export interface LiveText {
  lines: Source<LiveLine[]>;
  state: Source<LiveTextState>;
  /** Which note, and its sections: called whenever the page draws. */
  at(where: LiveWhere): void;
  /** For the recorder: a take's microphone; what comes back ends it. */
  onStream(stream: MediaStream): () => void;
  setInto(code: string): void;
  /** Points added to the note, or dropped: they leave the panel. */
  remove(ids: string[]): void;
  /** The note is deleted: nothing of it stays on the device, also not the last words still coming. */
  forget(): void;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const said = ({ speaker, lang, text, translation }: LiveLineKept): SaidLine => ({ speaker, lang, text, translation });
const GOING: LiveStatus[] = ["connecting", "listening", "paused"];

function source<T>(first: T): Source<T> & { set(next: T): void } {
  let now = first;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => now,
    set(next) {
      now = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

async function fetchPoints(body: object): Promise<LivePointIn[] | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), POINTS_TIMEOUT_MS);
  try {
    const res = await fetch(POINTS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    return res.ok ? parsePoints(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function createLiveText(): LiveText {
  const lines = source<LiveLine[]>([]);
  const state = source<LiveTextState>({ hasLines: false, points: [], pointsFailed: false, status: "idle", into: readInto() });

  let where: LiveWhere = { owner: null, itemId: "", noteId: "", sections: [] };
  /** What the device had kept, and the streams heard since, oldest first. */
  let past: LiveLine[] = [];
  let runs: { run: Run; startedAt: number; ended: boolean }[] = [];
  /** Moves on when the page turns to another note: what was read for the one before is dropped. */
  let turn = 0;

  // The take: its microphone while it records, and its latest stream (another language to read starts a new one).
  let mic: MediaStream | null = null;
  let stream: { stop(): void; over: boolean } | null = null;
  /** Streams not over yet: after Stop, or another language, one still has its last words to come. */
  let open = 0;
  let tick: ReturnType<typeof setInterval> | undefined;

  let reading = false;
  let gone = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  let asking = false;
  let askAtEnd = false;
  const asked = new Set<string>();
  /** Points suggested so far, kept or not, so the same thing isn't suggested twice. */
  let suggested: string[] = [];

  function set(patch: Partial<LiveTextState>) {
    const now = state.get();
    if ((Object.keys(patch) as (keyof LiveTextState)[]).some((k) => patch[k] !== now[k])) state.set({ ...now, ...patch });
  }

  const heard = () => runs.flatMap((r) => r.run.lines());
  function changed() {
    const all = [...past, ...heard()];
    lines.set(all);
    set({ hasLines: all.length > 0 });
  }

  // ---- The device copy

  // Lines that didn't change are the same objects, so each is written out only once.
  const keptOf = new WeakMap<LiveLine, LiveLineKept>();
  function kept(l: LiveLine): LiveLineKept {
    const k = keptOf.get(l) ?? keptLine(l);
    keptOf.set(l, k);
    return k;
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    // Not before what was kept is read: it would be written over.
    if (!where.owner || gone || reading) return;
    void writeLive(where.owner, where.noteId, { lines: lines.get().map(kept), points: state.get().points });
  }
  const saveSoon = () => void (saveTimer ??= setTimeout(saveNow, SAVE_EVERY_MS));

  async function read(owner: string, noteId: string) {
    const mine = turn;
    reading = true;
    const before = await readLive(owner, noteId);
    if (mine !== turn) return;
    reading = false;
    if (before) {
      past = before.lines.map(shownLine);
      suggested = [...before.points.map((p) => p.text), ...suggested];
      set({ points: [...before.points, ...state.get().points] });
    }
    changed();
    if (runs.length) saveNow();
  }

  // ---- Points

  /** Lines not looked through yet. One still being spoken waits, unless the take is over. */
  function unasked(atEnd: boolean): LiveLine[] {
    return runs.flatMap(({ run, ended }) => {
      const own = run.lines();
      return own.filter((l, i) => !asked.has(l.id) && (atEnd || ended || (i < own.length - 1 && !l.pending)));
    });
  }

  async function ask(atEnd = false): Promise<void> {
    if (asking) {
      askAtEnd ||= atEnd;
      return;
    }
    const fresh = unasked(atEnd);
    if (!fresh.length || (!atEnd && fresh.reduce((n, l) => n + l.text.length, 0) < MIN_NEW_LETTERS)) return;
    const now = fresh.slice(0, MAX_POINT_LINES);
    const all = lines.get();
    const first = all.indexOf(now[0]);
    asking = true;
    const points = await fetchPoints({
      itemId: where.itemId,
      sections: where.sections.slice(0, 30),
      before: all.slice(Math.max(0, first - BEFORE_LINES), Math.max(0, first)).map((l) => said(kept(l))),
      lines: now.map((l) => said(kept(l))),
      suggested: suggested.slice(-SUGGESTED_POINTS),
    });
    asking = false;
    set({ pointsFailed: points === null });
    if (points) {
      for (const l of now) asked.add(l.id);
      take(points, now[now.length - 1].at);
    }
    // Stop was pressed meanwhile, or there was more than fits in one go. After a failure the rest waits for the next.
    const more = askAtEnd || (points !== null && fresh.length > now.length);
    askAtEnd = false;
    if (more) void ask(atEnd || !mic);
  }

  function take(points: LivePointIn[], at: number) {
    const seen = new Set([...state.get().points.map((p) => norm(p.text)), ...suggested.map(norm)]);
    const fresh = points.filter((p) => {
      const n = norm(p.text);
      if (!n || seen.has(n)) return false;
      seen.add(n);
      return true;
    });
    if (!fresh.length) return;
    suggested = [...suggested, ...fresh.map((p) => p.text)].slice(-50);
    set({ points: [...state.get().points, ...fresh.map((p) => ({ id: newNoteId(), at, ...p }))] });
    saveNow();
  }

  // ---- The take

  function listen(microphone: MediaStream) {
    const into = state.get().into;
    const mine = { stop: () => undefined as void, over: false };
    stream = mine;
    open++;
    const started = startLiveStream({
      stream: microphone,
      itemId: where.itemId,
      into,
      onTokens(id, startedAt, tokens) {
        let r = runs.find((x) => x.run.run === id);
        if (!r) {
          r = { run: createRun({ run: id, into, startedAt }), startedAt, ended: false };
          runs = [...runs, r].sort((a, b) => a.startedAt - b.startedAt);
        }
        r.run.push(tokens);
        changed();
        saveSoon();
      },
      onEnd(id) {
        const r = runs.find((x) => x.run.run === id);
        if (!r) return;
        r.run.settle();
        r.ended = true;
        changed();
        saveNow();
      },
      onStatus(status) {
        // An earlier stream's news is old, and after Stop only a reason it didn't work still matters.
        if (stream === mine && (mic || !GOING.includes(status))) set({ status });
      },
      onOver() {
        mine.over = true;
        open--;
        if (!open && !mic) void ask(true);
      },
    });
    mine.stop = () => started.stop();
  }

  return {
    lines,
    state,
    at(next) {
      const before = where;
      where = next;
      if (before.owner === next.owner && before.noteId === next.noteId) return;
      if (mic || runs.length) {
        // The same note under another id (its planned id was taken): what was heard goes with it.
        if (before.owner) void dropLive(before.owner, before.noteId);
        return saveNow();
      }
      turn++;
      reading = false;
      past = [];
      suggested = [];
      set({ points: [], pointsFailed: false });
      changed();
      if (next.owner) void read(next.owner, next.noteId);
    },
    onStream(microphone) {
      mic = microphone;
      clearInterval(tick);
      tick = setInterval(() => void ask(), POINTS_EVERY_MS);
      listen(microphone);
      return () => {
        if (mic !== microphone) return;
        mic = null;
        clearInterval(tick);
        if (GOING.includes(state.get().status)) set({ status: "idle" });
        // The last words take a moment; the points are looked for once they are in.
        if (open) stream?.stop();
        else void ask(true);
        if (runs.length) saveNow();
      };
    },
    setInto(code) {
      if (code === state.get().into) return;
      keepInto(code);
      set({ into: code });
      if (!mic || !stream || stream.over) return;
      const last = stream;
      listen(mic);
      last.stop();
    },
    remove(ids) {
      set({ points: state.get().points.filter((p) => !ids.includes(p.id)) });
      saveNow();
    },
    forget() {
      gone = true;
      clearTimeout(saveTimer);
      if (where.owner) void dropLive(where.owner, where.noteId);
    },
  };
}
