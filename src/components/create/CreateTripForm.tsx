"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { createTripAction, geocodePlaceAction } from "@/app/trips/new/actions";
import type { TravellerInput } from "@/app/trips/new/validate";
import type { CompanyHit } from "@/lib/companies/search";
import NewCompanyDialog from "@/components/calendar/NewCompanyDialog";
import { makeTripKey } from "@/lib/trips/key-format";
import type { Place } from "@/lib/trips/types";

const PRESETS: Place[] = [
  { label: "Santos", lat: -23.9608, lng: -46.3336, town: "Santos" },
  { label: "Guarulhos airport (GRU)", lat: -23.4356, lng: -46.4731, town: "Guarulhos" },
  { label: "Uberlândia", lat: -18.9186, lng: -48.2772, town: "Uberlândia" },
];

type Person = { id: string; name: string; email: string | null; companyId?: string };

const field = "w-full rounded-lg border border-white/15 bg-[#111] px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-[#2D5A47] focus:outline-none";
const label = "mb-1.5 block text-xs font-medium uppercase tracking-wide text-white/60";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function PlacePicker({ value, onChange, name }: { value: Place | null; onChange: (p: Place | null) => void; name: string }) {
  const [other, setOther] = useState("");
  const [busy, startLookup] = useTransition();
  const [miss, setMiss] = useState(false);
  const isPreset = (p: Place) => value?.label === p.label;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p)}
            className={`rounded-full border px-3 py-1.5 text-sm ${isPreset(p) ? "border-[#2D5A47] bg-[#2D5A47] text-white" : "border-white/15 text-white/80 hover:border-white/40"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          aria-label={`${name}: other address`}
          className={field}
          placeholder="Other address"
          value={other}
          onChange={(e) => setOther(e.target.value)}
        />
        <button
          type="button"
          disabled={busy || other.trim().length < 3}
          onClick={() =>
            startLookup(async () => {
              const place = await geocodePlaceAction(other);
              setMiss(!place);
              if (place) onChange(place);
            })
          }
          className="rounded-lg border border-white/15 px-3 text-sm text-white/80 disabled:opacity-40"
        >
          {busy ? "Finding…" : "Find"}
        </button>
      </div>
      {miss && <p className="text-xs text-red-400">Couldn&apos;t find that address.</p>}
      {value && !PRESETS.some(isPreset) && <p className="text-xs text-white/60">Starting point: {value.label}</p>}
    </div>
  );
}

export default function CreateTripForm({ viewerId }: { viewerId: string }) {
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [clients, setClients] = useState<CompanyHit[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CompanyHit[]>([]);
  const [making, setMaking] = useState<string | null>(null);
  const [staff, setStaff] = useState<Person[]>([]);
  const [contacts, setContacts] = useState<Person[]>([]);
  const [staffIds, setStaffIds] = useState<string[]>([viewerId]);
  const [contactIds, setContactIds] = useState<string[]>([]);
  const [guests, setGuests] = useState<TravellerInput[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startPlace, setStartPlace] = useState<Place | null>(PRESETS[0]);
  const [sameEnd, setSameEnd] = useState(true);
  const [endPlace, setEndPlace] = useState<Place | null>(null);
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startSave] = useTransition();
  const debounced = useDebounced(query, 250);

  useEffect(() => {
    if (debounced.trim().length < 2) return setHits([]);
    fetch(`/api/companies/search?role=buyer&q=${encodeURIComponent(debounced)}`)
      .then((r) => r.json())
      .then((d) => setHits(d.companies ?? []));
  }, [debounced]);

  const clientIds = useMemo(() => clients.map((c) => c.id), [clients]);
  useEffect(() => {
    fetch(`/api/people?companyIds=${clientIds.join(",")}`)
      .then((r) => r.json())
      .then((d) => {
        setStaff(d.staff ?? []);
        setContacts(d.contacts ?? []);
      });
  }, [clientIds]);

  const suggestedKey = clients[0] && startDate ? makeTripKey(clients[0].name, startDate) : "";
  const shownKey = keyTouched ? key : suggestedKey;
  const shownTitle = titleTouched ? title : clients[0] ? `${clients[0].name} origin trip` : "";

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const travellers: TravellerInput[] = [
      ...contactIds.map((id) => ({ contactId: id, companyId: contacts.find((c) => c.id === id)?.companyId })),
      ...guests.filter((g) => g.name?.trim()),
    ];
    startSave(async () => {
      const result = await createTripAction({
        title: shownTitle,
        clientIds,
        staffIds,
        travellers,
        startDate,
        endDate,
        startPlace: startPlace!,
        endPlace: sameEnd ? null : endPlace,
        key: shownKey || undefined,
      });
      if (result && !result.ok) setErrors(result.errors);
    });
  }

  const err = (k: string) => errors[k] && <p className="mt-1 text-xs text-red-400">{errors[k]}</p>;

  return (
    <form onSubmit={submit} className="space-y-8">
      <section>
        <span className={label}>Client</span>
        <div className="mb-2 flex flex-wrap gap-2">
          {clients.map((c) => (
            <span key={c.id} className="flex items-center gap-2 rounded-full bg-[#2D5A47] px-3 py-1 text-sm">
              {c.name}
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => setClients(clients.filter((x) => x.id !== c.id))}>
                ×
              </button>
            </span>
          ))}
        </div>
        <input className={field} placeholder="Search buyers, e.g. Joh Joh" value={query} onChange={(e) => setQuery(e.target.value)} />
        {hits.length > 0 && (
          <ul className="mt-1 max-h-56 overflow-auto rounded-lg border border-white/10 bg-[#111]">
            {hits
              .filter((h) => !clientIds.includes(h.id))
              .map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-white/5"
                    onClick={() => {
                      setClients([...clients, h]);
                      setQuery("");
                      setHits([]);
                    }}
                  >
                    {h.name}
                    {h.city && <span className="text-white/50"> · {h.city}</span>}
                  </button>
                </li>
              ))}
          </ul>
        )}
        {/* A client not in sys yet: made here, saved to sys, and added. */}
        {query.trim().length >= 2 && (
          <button type="button" onClick={() => setMaking(query)} className="mt-1 text-sm text-[#7fc4a3] hover:underline">
            + New buyer
          </button>
        )}
        {making !== null && (
          <NewCompanyDialog
            kind="company"
            role="buyer"
            initialName={making}
            onCreated={(c) => {
              if (!clientIds.includes(c.id)) setClients([...clients, c]);
              setQuery("");
              setHits([]);
            }}
            onClose={() => setMaking(null)}
          />
        )}
        {err("clientIds")}
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="sm:col-span-2">
          <label className={label} htmlFor="title">Trip title</label>
          <input
            id="title"
            className={field}
            value={shownTitle}
            onChange={(e) => {
              setTitleTouched(true);
              setTitle(e.target.value);
            }}
          />
          {err("title")}
        </section>
        <section>
          <label className={label} htmlFor="start">First day</label>
          <input id="start" type="date" className={field} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          {err("startDate")}
        </section>
        <section>
          <label className={label} htmlFor="end">Last day</label>
          <input id="end" type="date" className={field} value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          {err("endDate")}
        </section>
      </div>

      <section>
        <span className={label}>Starts from</span>
        <PlacePicker name="Start" value={startPlace} onChange={setStartPlace} />
        {err("startPlace")}
        <label className="mt-3 flex items-center gap-2 text-sm text-white/80">
          <input type="checkbox" checked={sameEnd} onChange={(e) => setSameEnd(e.target.checked)} />
          Ends where it starts
        </label>
        {!sameEnd && (
          <div className="mt-3">
            <span className={label}>Ends at</span>
            <PlacePicker name="End" value={endPlace} onChange={setEndPlace} />
          </div>
        )}
      </section>

      <section>
        <span className={label}>Wolthers staff</span>
        <div className="flex flex-wrap gap-2">
          {staff.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-sm">
              <input type="checkbox" checked={staffIds.includes(p.id)} onChange={() => setStaffIds(toggle(staffIds, p.id))} />
              {p.name}
            </label>
          ))}
        </div>
      </section>

      <section>
        <span className={label}>Travelling from the client</span>
        {contacts.length === 0 && <p className="text-sm text-white/50">Pick a client to see their contacts, or add guests below.</p>}
        <div className="flex flex-wrap gap-2">
          {contacts.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-sm">
              <input type="checkbox" checked={contactIds.includes(p.id)} onChange={() => setContactIds(toggle(contactIds, p.id))} />
              {p.name}
            </label>
          ))}
        </div>
        <div className="mt-3 space-y-2">
          {guests.map((g, i) => (
            <div key={i} className="flex gap-2">
              <input className={field} placeholder="Name" value={g.name ?? ""} onChange={(e) => setGuests(guests.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className={field} placeholder="Email (optional)" value={g.email ?? ""} onChange={(e) => setGuests(guests.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
            </div>
          ))}
          <button type="button" className="text-sm text-[#7fc4a3]" onClick={() => setGuests([...guests, { name: "", companyId: clientIds[0] }])}>
            + Add a guest
          </button>
        </div>
      </section>

      <section className="max-w-xs">
        <label className={label} htmlFor="key">Trip key</label>
        <input
          id="key"
          className={`${field} font-mono uppercase`}
          value={shownKey}
          placeholder="Set from client and date"
          onChange={(e) => {
            setKeyTouched(true);
            setKey(e.target.value.toUpperCase());
          }}
        />
        <p className="mt-1 text-xs text-white/50">Clients open the trip with this key.</p>
        {err("key")}
      </section>

      {err("form")}
      <button type="submit" disabled={saving} className="rounded-lg bg-[#2D5A47] px-5 py-2.5 font-medium text-white disabled:opacity-60">
        {saving ? "Creating…" : "Create trip"}
      </button>
    </form>
  );
}
