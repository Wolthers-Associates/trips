"use client";

// Throwaway: does taking a photo stop a recording, and how big is the photo from each camera route?
import { useEffect, useRef, useState } from "react";
import { startTake, type Take } from "@/lib/notes/recorder";
import { TAP, TONES } from "../tone";

const stamp = () => new Date().toLocaleTimeString([], { hour12: false });

export default function CameraTest() {
  const tone = TONES.calendar;
  const [log, setLog] = useState<string[]>([]);
  const [take, setTake] = useState<Take | null>(null);
  const takeRef = useRef<Take | null>(null);
  const mounted = useRef(false);
  const [seconds, setSeconds] = useState(0);
  const [live, setLive] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Callbacks that arrive after the test was left (a take stopping) are dropped.
  const say = (line: string) => mounted.current && setLog((l) => [...l, `${stamp()}  ${line}`]);

  // Leaving the test (another tab) stops a take still running, so the microphone isn't left on with no Stop button.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void takeRef.current?.stop();
      takeRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!take) return;
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - take.startedAt) / 1000)), 500);
    return () => clearInterval(t);
  }, [take]);

  // Leaving the page turns the camera off.
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const record = async () => {
    try {
      const t = await startTake({
        partMs: 20_000,
        onPart: (p) => say(`part ${p.part} kept, durationMs ${p.durationMs}`),
        onPartLost: (n) => say(`part ${n} lost`),
        onStopped: (reason) => {
          say(`onStopped(${reason})`);
          takeRef.current = null;
          if (mounted.current) setTake(null);
        },
      });
      // Left while the microphone was being asked for: the take ends at once.
      if (!mounted.current) return void t.stop();
      takeRef.current = t;
      setSeconds(0);
      setTake(t);
      say(`take started (${t.takeId}), screen awake: ${t.screenAwake}`);
    } catch (e) {
      say(`could not start: ${(e as Error).message}`);
    }
  };

  const phoneCamera = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      say(`phone's camera photo: ${img.naturalWidth} x ${img.naturalHeight} px, ${(file.size / 1024 / 1024).toFixed(1)} MB`);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      say(`phone's camera photo: ${(file.size / 1024 / 1024).toFixed(1)} MB (could not be read as an image)`);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const openCamera = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } },
      });
      stream.current = s;
      setLive(true);
      say("camera in the page opened");
      // The <video> mounts on the next render.
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      });
    } catch (e) {
      say(`camera in the page failed: ${(e as Error).name}`);
    }
  };

  const closeCamera = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
    say("camera in the page closed");
  };

  const shutter = () => {
    const v = video.current;
    const c = canvas.current;
    if (!v || !c || !v.videoWidth) return say("shutter: no frame yet");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    say(`camera in the page photo: ${c.width} x ${c.height} px`);
  };

  const button = `${TAP} rounded-lg px-4 text-sm`;

  return (
    <section aria-labelledby="camera-h">
      <h2 id="camera-h" className="mb-2 font-medium">
        Test 2: the camera
      </h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {take ? (
          <button type="button" className={`${button} ${tone.primary}`} onClick={() => void take.stop()}>
            Stop ({seconds}s)
          </button>
        ) : (
          <button type="button" className={`${button} ${tone.primary}`} onClick={() => void record()}>
            Record
          </button>
        )}
        <label className={`${button} flex cursor-pointer items-center ${tone.secondary}`}>
          Phone&apos;s camera
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              phoneCamera(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" className={`${button} ${tone.secondary}`} onClick={live ? closeCamera : () => void openCamera()}>
          {live ? "Close the camera" : "Camera in the page"}
        </button>
      </div>
      {live && (
        <div className="mb-3">
          <video ref={video} playsInline muted className="w-full rounded-lg bg-black" />
          <button type="button" className={`${button} mt-2 ${tone.primary}`} onClick={shutter}>
            Shutter
          </button>
        </div>
      )}
      <canvas ref={canvas} className="hidden" />
      <ol className={`space-y-1 font-mono text-xs ${tone.ink2}`} aria-label="Log">
        {log.length === 0 && <li className={tone.faint}>Nothing yet.</li>}
        {log.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ol>
    </section>
  );
}
