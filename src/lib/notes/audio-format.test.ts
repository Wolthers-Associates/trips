import { describe, expect, it } from "vitest";
import { audioExtension, baseAudioType, geminiAudioType, pickRecorderType } from "./audio-format";

describe("pickRecorderType", () => {
  it("prefers mp4, then webm with opus", () => {
    expect(pickRecorderType(() => true)).toBe("audio/mp4");
    expect(pickRecorderType((t) => t !== "audio/mp4")).toBe("audio/webm;codecs=opus");
  });
  it("is null when nothing is supported", () => {
    expect(pickRecorderType(() => false)).toBeNull();
  });
});

describe("baseAudioType", () => {
  it("strips parameters and case", () => {
    expect(baseAudioType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(baseAudioType("audio/MP4")).toBe("audio/mp4");
  });
  it("maps m4a to mp4 and refuses other types", () => {
    expect(baseAudioType("audio/x-m4a")).toBe("audio/mp4");
    expect(baseAudioType("video/mp4")).toBeNull();
  });
});

describe("formats", () => {
  it("maps to Gemini types and extensions", () => {
    expect(geminiAudioType("audio/mp4")).toBe("audio/m4a");
    expect(audioExtension("audio/ogg")).toBe("ogg");
    expect(audioExtension("audio/mp4")).toBe("m4a");
  });
});
