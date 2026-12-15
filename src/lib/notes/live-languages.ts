// Client-safe: no server imports here. The languages live text can be translated into: every one Soniox has, the ones
// our meetings are held in first. Soniox hears all of them whatever is chosen here.
const FIRST = ["en", "pt", "es", "zh"];

const NAMES: Record<string, string> = {
  af: "Afrikaans", sq: "Albanian", ar: "Arabic", az: "Azerbaijani", eu: "Basque", be: "Belarusian", bn: "Bengali", bs: "Bosnian",
  bg: "Bulgarian", ca: "Catalan", zh: "Chinese", hr: "Croatian", cs: "Czech", da: "Danish", nl: "Dutch", en: "English", et: "Estonian",
  fi: "Finnish", fr: "French", gl: "Galician", de: "German", el: "Greek", gu: "Gujarati", he: "Hebrew", hi: "Hindi", hu: "Hungarian",
  is: "Icelandic", id: "Indonesian", it: "Italian", ja: "Japanese", kn: "Kannada", kk: "Kazakh", ko: "Korean", lv: "Latvian",
  lt: "Lithuanian", mk: "Macedonian", ms: "Malay", ml: "Malayalam", mr: "Marathi", no: "Norwegian", fa: "Persian", pl: "Polish",
  pt: "Portuguese", pa: "Punjabi", ro: "Romanian", ru: "Russian", sr: "Serbian", sk: "Slovak", sl: "Slovenian", es: "Spanish",
  su: "Sundanese", sw: "Swahili", sv: "Swedish", tl: "Tagalog", ta: "Tamil", te: "Telugu", th: "Thai", tr: "Turkish", uk: "Ukrainian",
  ur: "Urdu", uz: "Uzbek", vi: "Vietnamese", cy: "Welsh",
};

export const LIVE_LANGUAGES: { code: string; name: string }[] = [
  ...FIRST,
  ...Object.keys(NAMES)
    .filter((c) => !FIRST.includes(c))
    .sort((a, b) => NAMES[a].localeCompare(NAMES[b], "en")),
].map((code) => ({ code, name: NAMES[code] }));

/** A language tag without its region, lower case ("pt-BR" → "pt"); "und" for anything else. */
export function baseLang(v: unknown): string {
  const m = typeof v === "string" ? /^([a-z]{2,3})(?:[-_]|$)/i.exec(v.trim()) : null;
  return m ? m[1].toLowerCase() : "und";
}

/** "Portuguese" for "pt"; the code in capitals for one not in the list. */
export const languageName = (code: string): string => NAMES[baseLang(code)] ?? code.toUpperCase();

/** localStorage key for the language this device reads live text in. */
export const INTO_KEY = "trips:live-into";

export function readInto(): string {
  try {
    const kept = localStorage.getItem(INTO_KEY) ?? "";
    return NAMES[kept] ? kept : "en";
  } catch {
    return "en";
  }
}

export function keepInto(code: string): void {
  try {
    localStorage.setItem(INTO_KEY, code);
  } catch {
    // Chosen for now, English again next time.
  }
}
