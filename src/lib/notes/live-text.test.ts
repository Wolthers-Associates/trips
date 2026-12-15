// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INTO_KEY } from "./live-languages";
import type { LiveLineKept, StreamToken } from "./live-lines";
import { readLive, writeLive } from "./live-store";
import type { LiveStreamOptions } from "./live-stream";

const streams: (LiveStreamOptions & { stop: ReturnType<typeof vi.fn> })[] = [];
vi.mock("./live-stream", () => ({
  startLiveStream: (o: LiveStreamOptions) => {
    const s = { ...o, stop: vi.fn() };
    streams.push(s);
    o.onStatus("connecting");
    return { stop: s.stop };
  },
}));
import { createLiveText, MIN_NEW_LETTERS, POINTS_EVERY_MS, POINTS_URL, SAVE_EVERY_MS, type LiveText } from "./live-text";

const A = "owner-a";
const MIC = { mic: 1 } as unknown as MediaStream;
const AT = Date.parse("2026-12-15T15:00:00Z");
const say = (text: string, o: Partial<StreamToken> = {}): StreamToken => ({ text, is_final: true, language: "en", speaker: "1", ...o });
const keptLine = (id: string, text = id): LiveLineKept => ({ id, run: "old", at: 1, lang: "en", speaker: "1", text, translation: null, into: "en" });
const LONG = "a".repeat(MIN_NEW_LETTERS);

let sent: { itemId: string; sections: string[]; before: { text: string }[]; lines: { text: string; translation: string | null }[]; suggested: string[] }[];
let answer: () => unknown;
const flushed = () => vi.waitFor(async () => undefined).then(() => new Promise((r) => setTimeout(r, 15)));

beforeEach(() => {
  vi.useRealTimers();
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  streams.length = 0;
  sent = [];
  answer = () => ({ points: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      expect(url).toBe(POINTS_URL);
      sent.push(JSON.parse(init.body));
      const a = answer();
      if (a instanceof Error) throw a;
      return { ok: true, status: 200, json: async () => a };
    }),
  );
});

async function opened(noteId = "n1", sections: string[] = ["Quality"]): Promise<LiveText> {
  const live = createLiveText();
  live.at({ owner: A, itemId: "i1", noteId, sections });
  await flushed();
  return live;
}
const texts = (live: LiveText) => live.lines.get().map((l) => l.text + l.pending);
/** A stream's way out: its last words are in. */
const over = (i: number, run: string) => {
  streams[i].onEnd(run);
  streams[i].onOver();
};

describe("live text: lines", () => {
  it("shows what comes in, word by word, after what the device had kept", async () => {
    await writeLive(A, "n1", { lines: [keptLine("k1", "Before.")], points: [] });
    const live = await opened();
    expect(texts(live)).toEqual(["Before."]);
    expect(live.state.get()).toMatchObject({ hasLines: true, status: "idle" });
    const drawn = vi.fn();
    live.lines.subscribe(drawn);
    live.onStream(MIC);
    expect(live.state.get().status).toBe("connecting");
    streams[0].onStatus("listening");
    streams[0].onTokens("r1", AT, [say("Bom", { is_final: false, language: "pt" })]);
    expect(texts(live)).toEqual(["Before.", "Bom"]);
    streams[0].onTokens("r1", AT, [say("Bom dia.", { language: "pt" })]);
    expect(texts(live)).toEqual(["Before.", "Bom dia."]);
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  it("tells the note page only what it draws: not every word", async () => {
    const live = await opened();
    live.onStream(MIC);
    streams[0].onStatus("listening");
    streams[0].onTokens("r1", AT, [say("One")]);
    const drawn = vi.fn();
    live.state.subscribe(drawn);
    for (const w of [" two", " three"]) {
      streams[0].onStatus("listening");
      streams[0].onTokens("r1", AT, [say(w)]);
    }
    expect(drawn).not.toHaveBeenCalled();
  });

  it("keeps the streams in the order they began, the older one's last words included", async () => {
    const live = await opened();
    const stop = live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("First")]);
    live.setInto("pt");
    streams[1].onTokens("r2", AT + 5_000, [say("Second.")]);
    streams[0].onTokens("r1", AT, [say(" words.")]);
    over(0, "r1");
    expect(texts(live)).toEqual(["First words.", "Second."]);
    stop();
    expect(streams[1].stop).toHaveBeenCalledTimes(1);
  });

  it("also when the older one's first words come after the newer one's", async () => {
    const live = await opened();
    live.onStream(MIC);
    live.setInto("pt");
    streams[1].onTokens("r2", AT + 5_000, [say("Second.")]);
    streams[0].onTokens("r1", AT, [say("First.")]);
    expect(texts(live)).toEqual(["First.", "Second."]);
  });

  it("another language while recording starts a new stream on the same microphone, and the device remembers it", async () => {
    const live = await opened();
    expect(live.state.get().into).toBe("en");
    live.onStream(MIC);
    expect(streams[0]).toMatchObject({ stream: MIC, itemId: "i1", into: "en" });
    live.setInto("zh");
    expect(streams[0].stop).toHaveBeenCalledTimes(1);
    expect(streams[1]).toMatchObject({ stream: MIC, into: "zh" });
    expect(localStorage.getItem(INTO_KEY)).toBe("zh");
    expect(createLiveText().state.get().into).toBe("zh");
    live.setInto("zh");
    expect(streams).toHaveLength(2);
  });

  it("another language with nothing recording, or live text given up, starts nothing", async () => {
    const live = await opened();
    live.setInto("pt");
    expect(streams).toHaveLength(0);
    live.onStream(MIC);
    streams[0].onStatus("credit");
    streams[0].onOver();
    live.setInto("es");
    expect(streams).toHaveLength(1);
    expect(live.state.get().status).toBe("credit");
  });

  it("after Stop it is idle at once, and the last words still come in", async () => {
    const live = await opened();
    const stop = live.onStream(MIC);
    streams[0].onStatus("listening");
    streams[0].onTokens("r1", AT, [say("So long")]);
    stop();
    stop();
    expect(streams[0].stop).toHaveBeenCalledTimes(1);
    expect(live.state.get().status).toBe("idle");
    streams[0].onStatus("listening");
    expect(live.state.get().status).toBe("idle");
    streams[0].onTokens("r1", AT, [say(" then.")]);
    over(0, "r1");
    expect(texts(live)).toEqual(["So long then."]);
  });

  it("the reason it didn't work stays after Stop, until the next take", async () => {
    const live = await opened();
    const stop = live.onStream(MIC);
    streams[0].onStatus("unset");
    streams[0].onOver();
    stop();
    expect(live.state.get().status).toBe("unset");
    live.onStream(MIC);
    expect(live.state.get().status).toBe("connecting");
  });
});

describe("live text: the device copy", () => {
  it("is written every two seconds while words come, and when the stream ends", async () => {
    const live = await opened();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("Olá.", { language: "pt", start_ms: 1_000 }), say("Hi.", { translation_status: "translation", source_language: "pt" })]);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
    vi.useRealTimers();
    await flushed();
    expect((await readLive(A, "n1"))?.lines).toEqual([
      { id: "r1-0", run: "r1", at: AT + 1_000, lang: "pt", speaker: "1", text: "Olá.", translation: "Hi.", into: "en" },
    ]);
    streams[0].onTokens("r1", AT, [say(" Tudo", { language: "pt", is_final: false })]);
    over(0, "r1");
    await flushed();
    expect((await readLive(A, "n1"))?.lines[0].text).toBe("Olá. Tudo");
  });

  it("never writes over what was kept before that has been read", async () => {
    await writeLive(A, "n1", { lines: [keptLine("k1", "Before.")], points: [] });
    const live = createLiveText();
    live.at({ owner: A, itemId: "i1", noteId: "n1", sections: [] });
    live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("After.")]);
    streams[0].onEnd("r1");
    await flushed();
    expect(texts(live)).toEqual(["Before.", "After."]);
    expect((await readLive(A, "n1"))?.lines.map((l) => l.text)).toEqual(["Before.", "After."]);
  });

  it("turns to another note's own, and goes along when the same note gets another id", async () => {
    await writeLive(A, "n2", { lines: [keptLine("k2", "Two.")], points: [] });
    const live = await opened("n1");
    live.at({ owner: A, itemId: "i1", noteId: "n2", sections: [] });
    await flushed();
    expect(texts(live)).toEqual(["Two."]);
    live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("More.")]);
    live.at({ owner: A, itemId: "i1", noteId: "n3", sections: [] });
    await flushed();
    expect(texts(live)).toEqual(["Two.", "More."]);
    expect((await readLive(A, "n3"))?.lines.map((l) => l.text)).toEqual(["Two.", "More."]);
    expect(await readLive(A, "n2")).toBeNull();
  });

  it("a deleted note leaves nothing, also not its last words", async () => {
    const live = await opened();
    const stop = live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("Gone")]);
    stop();
    live.forget();
    streams[0].onTokens("r1", AT, [say(" soon.")]);
    over(0, "r1");
    await flushed();
    expect(await readLive(A, "n1")).toBeNull();
  });
});

describe("live text: points", () => {
  it("looks through the new lines every 40 seconds, not the one being spoken, and once enough was said", async () => {
    const live = await opened();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("Short."), say("Next", { speaker: "2" })]);
    await vi.advanceTimersByTimeAsync(POINTS_EVERY_MS);
    expect(sent).toHaveLength(0);
    answer = () => ({ points: [{ section: "Quality", text: "Clean cups." }] });
    streams[0].onTokens("r1", AT, [say(` ${LONG}`, { speaker: "2" }), say("Still", { speaker: "1" })]);
    await vi.advanceTimersByTimeAsync(POINTS_EVERY_MS);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ itemId: "i1", sections: ["Quality"], before: [], suggested: [] });
    expect(sent[0].lines.map((l) => l.text)).toEqual(["Short.", `Next ${LONG}`]);
    expect(live.state.get().points).toMatchObject([{ section: "Quality", text: "Clean cups." }]);
    // The same lines don't go again; the next look has them as what came before.
    streams[0].onTokens("r1", AT, [say(` ${LONG}`, { speaker: "1" }), say("Yes", { speaker: "2" })]);
    await vi.advanceTimersByTimeAsync(POINTS_EVERY_MS);
    expect(sent[1].before.map((l) => l.text)).toEqual(["Short.", `Next ${LONG}`]);
    expect(sent[1].lines.map((l) => l.text)).toEqual([`Still ${LONG}`]);
    expect(sent[1].suggested).toEqual(["Clean cups."]);
    vi.useRealTimers();
    await flushed();
    expect((await readLive(A, "n1"))?.points).toHaveLength(1);
  });

  it("at the end of a take looks through all that is left, however short", async () => {
    const live = await opened();
    const stop = live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("We ship in March.")]);
    stop();
    expect(sent).toHaveLength(0);
    over(0, "r1");
    await flushed();
    expect(sent).toHaveLength(1);
    expect(sent[0].lines[0].text).toBe("We ship in March.");
  });

  it("a look that fails says so, and the same lines go with the next one", async () => {
    const live = await opened();
    answer = () => new TypeError("Failed to fetch");
    const stop = live.onStream(MIC);
    streams[0].onTokens("r1", AT, [say("One.")]);
    stop();
    over(0, "r1");
    await flushed();
    expect(live.state.get()).toMatchObject({ pointsFailed: true, points: [] });
    expect(sent).toHaveLength(1);
    answer = () => ({ points: [] });
    const stopAgain = live.onStream(MIC);
    streams[1].onTokens("r2", AT + 60_000, [say("Two.")]);
    stopAgain();
    over(1, "r2");
    await flushed();
    expect(sent[1].lines.map((l) => l.text)).toEqual(["One.", "Two."]);
    expect(live.state.get().pointsFailed).toBe(false);
  });

  it("suggests nothing twice, also not what was added or dropped", async () => {
    const live = await opened();
    answer = () => ({ points: [{ section: "Quality", text: "Clean cups." }, { section: "Quality", text: "clean cups" }] });
    const take = async (i: number) => {
      const stop = live.onStream(MIC);
      streams[i].onTokens(`r${i}`, AT + i, [say("Words.")]);
      stop();
      over(i, `r${i}`);
      await flushed();
    };
    await take(0);
    expect(live.state.get().points).toHaveLength(1);
    live.remove([live.state.get().points[0].id]);
    expect(live.state.get().points).toEqual([]);
    await take(1);
    expect(live.state.get().points).toEqual([]);
  });
});
