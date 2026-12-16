"use client";

import { useEffect, useMemo, useState } from "react";
import { APIProvider, Map, Marker, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { mapProgress, pathLeft, type Instants, type MapLine, type MapProgress } from "@/lib/trips/progress";
import type { PlanItem, Place } from "@/lib/trips/types";

type Look = "route" | "route-next" | "route-later";
// The map's lines and pins take the page's colours (--t-it-route… in globals.css).
const colourOf = (look: Look) => (typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(`--t-it-${look}`).trim()) || undefined;

// The roads, and each flight or train airport to airport: a dashed line along the great circle, so it reads apart.
// What is already driven of a line isn't drawn.
function Lines({ lines, look }: { lines: MapLine[]; look: Look }) {
  const map = useMap();
  const geometry = useMapsLibrary("geometry");
  useEffect(() => {
    if (!map || !geometry) return;
    const strokeColor = colourOf(look);
    const next = look === "route-next";
    const zIndex = next ? 2 : 1;
    const drawn = lines.map(({ polyline, hop, done }) =>
      polyline
        ? new google.maps.Polyline({
            map,
            zIndex,
            path: pathLeft(geometry.encoding.decodePath(polyline).map((p) => p.toJSON()), done),
            strokeColor,
            strokeWeight: next ? 6 : 4,
            strokeOpacity: look === "route-later" ? 0.65 : 0.9,
          })
        : new google.maps.Polyline({
            map,
            zIndex,
            path: hop ? [{ lat: hop.from.lat, lng: hop.from.lng }, { lat: hop.to.lat, lng: hop.to.lng }] : [],
            geodesic: true,
            strokeOpacity: 0,
            icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: look === "route-later" ? 0.65 : 0.9, strokeColor, scale: 3 }, offset: "0", repeat: "14px" }],
          }),
    );
    return () => drawn.forEach((l) => l.setMap(null));
  }, [map, geometry, lines, look]);
  return null;
}

const DOT = "M -6,0 A 6,6 0 1 0 6,0 A 6,6 0 1 0 -6,0 Z";
const PIN = "M 0,0 C -2,-8 -10,-12 -10,-20 A 10,10 0 1 1 10,-20 C 10,-12 2,-8 0,0 Z M -3.5,-20 A 3.5,3.5 0 1 0 3.5,-20 A 3.5,3.5 0 1 0 -3.5,-20 Z";

const boundsOf = (points: { lat: number; lng: number }[]) => {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs) };
};

/** Fits the map to what it shows, each time that changes; not while the reader moves it about. */
function Fit({ points, id }: { points: Place[]; id: string }) {
  const map = useMap();
  useEffect(() => {
    if (map && points.length) map.fitBounds(boundsOf(points), 56);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `id` names what is shown
  }, [map, id]);
  return null;
}

const NONE: MapLine[] = [];

function Ahead({ progress }: { progress: MapProgress }) {
  const { here, next, later, nextLines, laterLines } = progress;
  const outline = { fillOpacity: 1, strokeColor: "white", strokeWeight: 2 };
  return (
    <>
      <Lines lines={laterLines} look="route-later" />
      <Lines lines={nextLines} look="route-next" />
      {later.map((s, i) => (
        <Marker key={`${i}:${s.from}`} position={s.place} title={s.title} zIndex={1} icon={{ path: DOT, fillColor: colourOf("route-later"), ...outline }} />
      ))}
      {here && <Marker position={here.place} title={`Here now: ${here.title}`} zIndex={2} icon={{ path: DOT, scale: 1.3, fillColor: "white", fillOpacity: 1, strokeColor: colourOf("route-next"), strokeWeight: 4 }} />}
      {next && <Marker position={next.place} title={`Next stop: ${next.title}`} zIndex={3} icon={{ path: PIN, scale: 1.5, fillColor: colourOf("route-next"), ...outline }} />}
    </>
  );
}

/**
 * Full-width route map. Before and after the trip, all of it: every drive's road, each flight or train, and a marker
 * per stop and per landing. While the trip runs, what is left of it by the schedule: the way to the next stop and
 * the stop itself in green, the rest in grey, and nothing of what is done. It moves on while the page is open.
 */
export default function RouteMap({ items, start, at, openedAt }: {
  items: PlanItem[];
  start: Place | null;
  /** When each item starts and ends (itemInstants, from the server). */
  at: Instants;
  /** The server's clock when the page was made, so the first render is the same in the browser. */
  openedAt: number;
}) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
  const [now, setNow] = useState(openedAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const [whole, setWhole] = useState(false);

  const hops = useMemo(
    () => items.flatMap((i) => ((i.kind === "flight" || i.kind === "train") && i.place && i.toPlace && !i.piece ? [{ from: i.place, to: i.toPlace }] : [])),
    [items],
  );
  const stops = useMemo(() => {
    const placed = [...items.filter((i) => i.kind !== "drive" && i.place).map((i) => i.place!), ...hops.map((h) => h.to)];
    return start ? [start, ...placed] : placed;
  }, [items, hops, start]);
  const allLines = useMemo<MapLine[]>(
    () => [...items.flatMap((i) => (i.kind === "drive" && i.polyline ? [{ polyline: i.polyline, done: 0 }] : [])), ...hops.map((hop) => ({ hop, done: 0 }))],
    [items, hops],
  );
  const progress = useMemo(() => mapProgress(items, at, now), [items, at, now]);
  if (!apiKey || stops.length === 0) return null;

  const ahead = whole ? null : progress;
  const aheadPlaces = ahead ? [ahead.here, ahead.from, ahead.next, ...ahead.later].flatMap((s) => (s ? [s.place] : [])) : [];
  const points = aheadPlaces.length ? aheadPlaces : stops;
  const next = progress?.next;

  return (
    <div className="overflow-hidden md:rounded-lg">
      {progress && (
        <div className="flex min-h-11 items-center gap-3 bg-it-card px-4 py-2 text-sm">
          <span aria-hidden className="h-3 w-3 flex-none rounded-full bg-it-route-next" />
          <p className="line-clamp-2 min-w-0 flex-1 text-it-ink">
            {next ? (
              <>
                <span className="text-it-dim">Next stop</span> <span className="font-semibold">{next.title}</span>
              </>
            ) : (
              "Last stop"
            )}
          </p>
          {next && (
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${next.place.lat},${next.place.lng}`} target="_blank" rel="noreferrer" className="flex-none text-it-link hover:text-it-link-hover">
              Directions
            </a>
          )}
          <button type="button" aria-pressed={whole} onClick={() => setWhole((w) => !w)} className="flex-none text-it-link hover:text-it-link-hover [@media(hover:none)]:min-h-11">
            {whole ? "What's left" : "Whole trip"}
          </button>
        </div>
      )}
      <div className="h-[320px] md:h-[420px]">
        <APIProvider apiKey={apiKey}>
          <Map defaultBounds={{ ...boundsOf(points), padding: 48 }} gestureHandling="cooperative" disableDefaultUI={false} style={{ width: "100%", height: "100%" }}>
            <Lines lines={ahead ? NONE : allLines} look="route" />
            {ahead ? <Ahead progress={ahead} /> : stops.map((p, i) => <Marker key={i} position={{ lat: p.lat, lng: p.lng }} title={p.label} />)}
            {progress && <Fit points={points} id={whole ? "whole" : `${progress.here?.from} ${next?.from}`} />}
          </Map>
        </APIProvider>
      </div>
    </div>
  );
}
