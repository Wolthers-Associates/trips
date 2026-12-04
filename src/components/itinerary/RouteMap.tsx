"use client";

import { useEffect, useMemo } from "react";
import { APIProvider, Map, Marker, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import type { PlanItem, Place } from "@/lib/trips/types";

function Routes({ polylines }: { polylines: string[] }) {
  const map = useMap();
  const geometry = useMapsLibrary("geometry");
  useEffect(() => {
    if (!map || !geometry) return;
    // The route takes the page's colour for the current theme (--t-it-route in globals.css).
    const colour = getComputedStyle(document.documentElement).getPropertyValue("--t-it-route").trim() || undefined;
    const lines = polylines.map(
      (encoded) =>
        new google.maps.Polyline({
          map,
          path: geometry.encoding.decodePath(encoded),
          strokeColor: colour,
          strokeWeight: 4,
          strokeOpacity: 0.9,
        }),
    );
    return () => lines.forEach((l) => l.setMap(null));
  }, [map, geometry, polylines]);
  return null;
}

// Full-width route map: every drive's road-following line plus a marker per stop.
export default function RouteMap({ items, start }: { items: PlanItem[]; start: Place | null }) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
  const stops = useMemo(() => items.filter((i) => i.kind !== "drive" && i.place).map((i) => i.place!), [items]);
  const polylines = useMemo(() => items.flatMap((i) => (i.kind === "drive" && i.polyline ? [i.polyline] : [])), [items]);
  const points = start ? [start, ...stops] : stops;
  if (!apiKey || points.length === 0) return null;

  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const bounds = { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs) };

  return (
    <div className="h-[320px] overflow-hidden md:h-[420px] md:rounded-lg">
      <APIProvider apiKey={apiKey}>
        <Map defaultBounds={{ ...bounds, padding: 48 }} gestureHandling="cooperative" disableDefaultUI={false} style={{ width: "100%", height: "100%" }}>
          {points.map((p, i) => (
            <Marker key={i} position={{ lat: p.lat, lng: p.lng }} title={p.label} />
          ))}
          <Routes polylines={polylines} />
        </Map>
      </APIProvider>
    </div>
  );
}
