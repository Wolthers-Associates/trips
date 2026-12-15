import { describe, expect, it } from "vitest";
import { createRun, keptLine, type StreamToken } from "./live-lines";

const START = 1_000_000;
const run = (into = "en") => createRun({ run: "r1", into, startedAt: START });
/** What was said, word by word, as Soniox sends it: the first word bare, the rest with their space. */
const said = (text: string, o: Partial<StreamToken> = {}): StreamToken[] =>
  text.match(/\s*\S+/g)!.map((t) => ({ text: t, is_final: true, language: "pt", speaker: "1", translation_status: "original", ...o }));
const meant = (text: string, from = "pt", o: Partial<StreamToken> = {}): StreamToken[] =>
  text.match(/\s*\S+/g)!.map((t) => ({ text: t, is_final: true, language: "en", source_language: from, translation_status: "translation", ...o }));
const both = (r: ReturnType<typeof run>) => r.lines().map((l) => [l.lang, l.speaker, keptLine(l).text, keptLine(l).translation]);

describe("live lines", () => {
  it("puts what was said on one line, with its translation", () => {
    const r = run();
    r.push(said("A safra foi menor."));
    r.push(meant("The crop was smaller."));
    expect(both(r)).toEqual([["pt", "1", "A safra foi menor.", "The crop was smaller."]]);
  });

  it("starts a line when the speaker changes, and when the language does", () => {
    const r = run();
    r.push(said("Bom dia.", { speaker: "1" }));
    r.push(meant("Good morning."));
    r.push(said("Bom dia a todos.", { speaker: "2" }));
    r.push(meant("Good morning everyone."));
    r.push(said("早上好。", { speaker: "2", language: "zh" }));
    r.push(meant("Good morning.", "zh"));
    expect(both(r)).toEqual([
      ["pt", "1", "Bom dia.", "Good morning."],
      ["pt", "2", "Bom dia a todos.", "Good morning everyone."],
      ["zh", "2", "早上好。", "Good morning."],
    ]);
  });

  it("gives speech already in the chosen language no translation, also when one comes back", () => {
    const r = run();
    r.push(said("Can you send the numbers?", { language: "en", translation_status: "none" }));
    r.push(meant("Can you send the numbers?", "en"));
    expect(both(r)).toEqual([["en", "1", "Can you send the numbers?", null]]);
  });

  it("translates English too, into Portuguese", () => {
    const r = run("pt");
    r.push(said("Good morning.", { language: "en" }));
    r.push(meant("Bom dia.", "en", { language: "pt" }));
    r.push(said("Bom dia.", { speaker: "2" }));
    expect(both(r)).toEqual([
      ["en", "1", "Good morning.", "Bom dia."],
      ["pt", "2", "Bom dia.", null],
    ]);
  });

  it("keeps two languages apart when the translations come late", () => {
    const r = run();
    r.push([...said("Choveu pouco."), ...said("No llovió nada.", { language: "es", speaker: "2" })]);
    r.push([...meant("It rained little."), ...meant("It did not rain at all.", "es")]);
    expect(both(r)).toEqual([
      ["pt", "1", "Choveu pouco.", "It rained little."],
      ["es", "2", "No llovió nada.", "It did not rain at all."],
    ]);
  });

  it("gives two people speaking the same language each their own translation, though it doesn't say whose it is", () => {
    const r = run();
    r.push([...said("A safra foi menor. Choveu pouco."), ...said("Quanto menor?", { speaker: "2" })]);
    r.push([...meant("The crop was smaller."), ...meant(" It rained little."), ...meant("How much smaller?")]);
    expect(both(r)).toEqual([
      ["pt", "1", "A safra foi menor. Choveu pouco.", "The crop was smaller. It rained little."],
      ["pt", "2", "Quanto menor?", "How much smaller?"],
    ]);
  });

  it("moves on when two sentences came back as one", () => {
    const r = run();
    r.push(said("A safra foi menor. Choveu pouco."));
    r.push(meant("The crop was smaller as it rained little."));
    r.push(said("Quanto?", { speaker: "2" }));
    r.push(meant("How much?"));
    expect(both(r).map((l) => l[3])).toEqual(["The crop was smaller as it rained little.", "How much?"]);
  });

  it("moves on from a sentence that was cut off", () => {
    const r = run();
    r.push(said("Mas o preço do"));
    r.push(meant("But the price of"));
    r.push(said("Não, espera.", { speaker: "2" }));
    r.push(meant("No, wait."));
    expect(both(r).map((l) => l[3])).toEqual(["But the price of", "No, wait."]);
  });

  it("doesn't shift every later translation when one never came", () => {
    const r = run();
    r.push(said("Primeira frase.", { start_ms: 0, end_ms: 1_000 }));
    r.push(meant("First sentence."));
    r.push(said("Perdida.", { speaker: "2", start_ms: 2_000, end_ms: 3_000 }));
    r.push(said("Terceira frase.", { speaker: "1", start_ms: 30_000, end_ms: 31_000 }));
    r.push(meant("Third sentence."));
    expect(both(r).map((l) => l[3])).toEqual(["First sentence.", null, "Third sentence."]);
  });

  it("breaks a long turn after a full sentence whose translation has come", () => {
    const r = run();
    const long = `${"palavra ".repeat(22)}fim.`;
    r.push(said(long));
    r.push(said(" Ainda junto."));
    expect(r.lines()).toHaveLength(1);
    r.push(meant(`${"word ".repeat(30)}end. Still together.`));
    r.push(said(" Agora outra."));
    r.push(meant(" Now another."));
    expect(both(r)).toHaveLength(2);
    expect(both(r)[1]).toEqual(["pt", "1", "Agora outra.", "Now another."]);
  });

  it("breaks after a pause of three seconds, not inside a sentence", () => {
    const r = run();
    r.push(said("Sim.", { start_ms: 0, end_ms: 500 }));
    r.push(meant("Yes."));
    r.push(said(" Mas", { start_ms: 4_000, end_ms: 4_300 }));
    r.push(said(" depois.", { start_ms: 9_000, end_ms: 9_300 }));
    r.push(meant("But later."));
    expect(both(r)).toEqual([
      ["pt", "1", "Sim.", "Yes."],
      ["pt", "1", "Mas depois.", "But later."],
    ]);
  });

  it("doesn't break a number at its point", () => {
    const r = run("pt");
    r.push(said(`${"palavra ".repeat(22)}de 8.`));
    r.push([{ text: "5", is_final: true, language: "pt", speaker: "1" }]);
    expect(r.lines()).toHaveLength(1);
    expect(keptLine(r.lines()[0]).text).toMatch(/de 8\.5$/);
  });

  it("shows words that may still change apart from the ones that won't, and replaces them", () => {
    const r = run();
    r.push(said("A safra"));
    r.push(said(" foi meio", { is_final: false }));
    expect(r.lines()[0]).toMatchObject({ text: "A safra", pending: " foi meio" });
    r.push([...said(" foi"), ...said(" menor", { is_final: false })]);
    expect(r.lines()[0]).toMatchObject({ text: "A safra foi", pending: " menor" });
  });

  it("keeps a line's id when its first words become final, and the line itself when nothing in it changed", () => {
    const r = run();
    r.push(said("Bom dia.", { is_final: false }));
    const id = r.lines()[0].id;
    r.push([...said("Bom dia."), ...meant("Good morning.")]);
    expect(r.lines()[0].id).toBe(id);
    const first = r.lines()[0];
    r.push(said("Olá.", { speaker: "2", is_final: false }));
    expect(r.lines()[0]).toBe(first);
  });

  it("settling keeps the words that weren't final yet", () => {
    const r = run();
    r.push([...said("A safra"), ...said(" foi menor", { is_final: false })]);
    r.settle();
    expect(keptLine(r.lines()[0]).text).toBe("A safra foi menor");
    expect(r.lines()[0].pending).toBe("");
  });

  it("leaves out Soniox's own marks, and a full stop never starts a line", () => {
    const r = run();
    r.push([{ text: ".", is_final: true, language: "en", speaker: "3" }]);
    r.push(said("Certo"));
    r.push([
      { text: ".", is_final: true, language: "en", speaker: "2" },
      { text: "<end>", is_final: true },
      { text: "<fin>", is_final: true },
    ]);
    expect(both(r)).toEqual([["pt", "1", "Certo.", null]]);
  });

  it("times a line by when it was said", () => {
    const r = run();
    r.push(said("Oi.", { start_ms: 2_500, end_ms: 2_900 }));
    expect(r.lines()[0].at).toBe(START + 2_500);
  });

  it("copes with words that say neither language nor speaker", () => {
    const r = run();
    r.push([{ text: "Oi", is_final: true }]);
    r.push(said(" tudo bem?"));
    expect(both(r)).toEqual([["pt", "1", "Oi tudo bem?", null]]);
  });
});
