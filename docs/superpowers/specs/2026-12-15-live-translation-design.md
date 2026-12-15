# Live translation while recording: design

Status: asked for by Daniel on 2026-12-15, after the live transcript failed in a meeting (the live app had no `GEMINI_API_KEY`):

> "I need it to listen and be able to transalte all languages, even english, or portuguese, chinese, whatever. and live translation at the moment it is said, and be able to capture different languages being spoken at the same time."

He approved building it with Soniox ("yes"), opening the account and adding the key himself. This replaces the 15-second slices of the [live transcript](2026-12-14-live-transcript-design.md). The panel, the suggestions and their rules stay as they were there.

## What it does

While Record runs, the Live panel writes what is said as it is said, whoever speaks and in whatever language, with a translation under it into one language the reader picks. A change of speaker or of language starts a new line. Speech already in the chosen language is shown once.

## Approaches

1. **Soniox, one stream from the browser** (chosen). One connection hears 60+ languages, marks each word's language and speaker, and sends the translation along. About $0.18 an hour.
2. Google's `gemini-4-live-translate`: same Google key, but it must also speak the translation (about $2.20 an hour), and Google says it struggles with Spanish against Portuguese and with fast switches.
3. Shorter slices to Gemini: still seconds behind, and a sentence is cut at each slice.

## Anti-goals

- Live text must never stop, slow or endanger the recording. Every part of it may fail without the take noticing.
- The Soniox key never reaches the browser. The browser gets a key that opens one stream within a minute.
- No silent retry loop against an account that is refused or out of credit: the panel says which it is.

## Design

**Sound.** A second `MediaRecorder` on the take's microphone makes `audio/webm;codecs=opus` at 32 kbit/s and hands it over every 200 ms (measured in WebKit 27.2 and Chromium 159: steady, 1 to 1.4 KB each). That is about 15 to 25 MB an hour. The part recorder is untouched. Safari before 18.4 can't make webm: the panel says live text needs a newer iPad or iPhone.

**Connection** (`live-stream.ts`). `POST /api/visit-notes/live` checks that the person may write a note there and returns a temporary Soniox key (single use, 60 seconds to connect, 5 hours at most). The browser opens `wss://stt-rt.soniox.com/transcribe-websocket` with the protocols `["soniox-api-key", key]` and sends the start message: `stt-rt-v6`, `audio_format: "auto"`, language identification, speaker diarization, one-way translation into the chosen language, and a few coffee terms as context.

- Sound made before the connection is open waits and goes first, so the start of the meeting isn't lost.
- A lost connection is opened again after 1, 2, 4, 8, then every 15 seconds, at once when the signal comes back. Sound made meanwhile waits, 60 seconds at most. Words heard but not yet final are kept.
- A ping every 5 seconds finds a connection that died without saying so: 15 seconds of silence from Soniox counts as lost.
- Stop sends the end of the sound and waits up to 5 seconds for the last words.
- Refusals: no key on our server, or no credit at Soniox, stops live text with the reason. A refused key or request is tried three times. Each new attempt tells our server why the last one ended, so the reason is in the log.

**Lines** (`live-lines.ts`, pure). Soniox sends pieces of words, first as they were said, then their translation a few words behind, not matched one to one. The builder makes lines:

- A new line starts when the speaker or the language changes, and after a full sentence once the line is long (160 characters) or there was a pause of 3 seconds, if its translation has caught up.
- A translation goes to the first line of its language and speaker that is still waiting for one.
- Words not yet final show lighter and may still change.

**Speakers** are numbered by Soniox from 1 in each stream. A new take, a new connection or another language to read starts a new stream, so a thin line with the time marks it and the numbers start again.

**Language to read.** "Translate into" in the panel, English at first, remembered on the device. All of Soniox's languages, with English, Portuguese, Spanish and Chinese first. Changing it while recording applies from the next words.

**Suggestions** (`POST /api/visit-notes/live/points`). Every 40 seconds, and at the end, the new lines go to Claude (`claude-opus-5-5`, low effort, the key the photos already use), which returns short points in English under the note's sections, as before. Nothing is stored.

**Kept on the device** as before (`trips-live`), written at most every 2 seconds. Lines kept by the old version are read as English translations.

**Speed on screen.** Words come several times a second, so the lines live in a small store that only the panel listens to. The note page itself redraws only when the suggestions or the status change.

## Needs from Daniel

`SONIOX_API_KEY` in the Vercel project, for Production. No SQL. `GEMINI_API_KEY` is still needed for the full transcript of uploaded recordings.

## Not covered

- Two people talking at the same moment: words can be missed or put with the other speaker.
- Soniox has no Amharic.

## Testing

Unit: the line builder, the key and points routes, the stream (a fake recorder and socket), the store. Component: the panel and the note page. Browser: `/dev/notes` in Chromium and WebKit with a stand-in for Soniox. The real service is tried once the key exists.
