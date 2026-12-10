"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTripPersonAction, removeTripPersonAction, updateTripPersonAction, type PersonRole } from "@/app/trips/[key]/people-actions";
import type { ActionResult } from "@/app/trips/[key]/action-helpers";
import type { TripPerson } from "@/lib/trips/types";

// Staff: who travels on the trip and who is only copied on its emails. Everyone
// here with an email is filled in when the overview is emailed. A sys contact's
// name and email are changed in sys; someone typed in is corrected here.

type Contact = { id: string; name: string; email: string | null };

const field = "w-full min-w-0 rounded-lg border border-cal-field-line bg-cal-card px-3 py-1.5 text-sm";
const linkButton = "text-xs text-accent hover:underline disabled:opacity-50";

function PersonRow({
  tripKey,
  person,
  pending,
  act,
}: {
  tripKey: string;
  person: TripPerson & { role: PersonRole };
  pending: boolean;
  act: (fn: () => Promise<ActionResult>, after?: () => void) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email ?? "");
  const other: PersonRole = person.role === "traveller" ? "copied" : "traveller";

  if (editing) {
    return (
      <li>
        <form
          className="flex flex-wrap items-center gap-2 py-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () => updateTripPersonAction(tripKey, person.id, { name, email }),
              () => setEditing(false),
            );
          }}
        >
          <input aria-label="Name" autoFocus value={name} onChange={(e) => setName(e.target.value)} className={`${field} flex-1 basis-36`} />
          <input
            aria-label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className={`${field} flex-1 basis-48`}
          />
          <button type="submit" disabled={pending} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-cal-muted">
            Cancel
          </button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
      <span className="font-medium">{person.name}</span>
      <span className={`text-xs ${person.email ? "text-cal-ink-2" : "text-cal-ink-3 italic"}`}>{person.email ?? "no email"}</span>
      {person.companyName && <span className="text-xs text-cal-ink-3">{person.companyName}</span>}
      <span className="ml-auto flex gap-3">
        <button type="button" disabled={pending} className={linkButton} onClick={() => act(() => updateTripPersonAction(tripKey, person.id, { role: other }))}>
          {other === "copied" ? "Copy only" : "Travelling"}
        </button>
        {person.fromSys ? (
          <span title="Name and email come from sys" className="text-xs text-cal-ink-3">
            in sys
          </span>
        ) : (
          <button type="button" disabled={pending} className={linkButton} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          aria-label={`Remove ${person.name}`}
          className="text-xs text-cal-ink-3 hover:text-red-600 disabled:opacity-50"
          onClick={() => act(() => removeTripPersonAction(tripKey, person.id))}
        >
          Remove
        </button>
      </span>
    </li>
  );
}

export default function PeopleDialog({
  tripKey,
  travellers,
  copied,
  clientIds,
  onClose,
}: {
  tripKey: string;
  travellers: TripPerson[];
  copied: TripPerson[];
  clientIds: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [role, setRole] = useState<PersonRole>("traveller");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // The client companies' contacts in sys, offered as one-tap adds.
  const companyIds = clientIds.join(",");
  useEffect(() => {
    if (!companyIds) return;
    fetch(`/api/people?companyIds=${companyIds}`)
      .then((r) => r.json())
      .then((d) => setContacts(d.contacts ?? []))
      .catch(() => setContacts([]));
  }, [companyIds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function act(fn: () => Promise<ActionResult>, after?: () => void) {
    start(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) return setError(result.error);
      after?.();
      router.refresh();
    });
  }
  const onTrip = new Set([...travellers, ...copied].flatMap((p) => (p.contactId ? [p.contactId] : [])));
  const free = contacts.filter((c) => !onTrip.has(c.id));

  const section = (title: string, hint: string, people: TripPerson[], personRole: PersonRole) => (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-cal-ink-2">
        {title} <span className="font-normal normal-case tracking-normal text-cal-ink-3">· {hint}</span>
      </h3>
      {people.length === 0 ? (
        <p className="py-1.5 text-sm text-cal-ink-3">No one yet.</p>
      ) : (
        <ul className="divide-y divide-cal-line">
          {people.map((p) => (
            <PersonRow key={p.id} tripKey={tripKey} person={{ ...p, role: personRole }} pending={pending} act={act} />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal aria-label="People on this trip">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-cal-card text-cal-ink shadow-2xl">
        <div className="flex items-center border-b border-cal-border px-5 py-3">
          <h2 className="font-semibold">People on this trip</h2>
          <button onClick={onClose} className="ml-auto text-sm text-cal-muted" aria-label="Close">
            Close
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto px-5 py-4 text-sm">
          {section("Travelling", "get the emails", travellers, "traveller")}
          {section("Copied", "get the emails, not travelling", copied, "copied")}

          <section className="space-y-2.5 rounded-lg border border-cal-border p-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-cal-ink-2">Add</h3>
              <div role="radiogroup" aria-label="Add as" className="ml-auto flex overflow-hidden rounded-lg border border-cal-field-line text-xs">
                {(["traveller", "copied"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={role === r}
                    onClick={() => setRole(r)}
                    className={`px-2.5 py-1 ${role === r ? "bg-brand font-semibold text-white" : "text-cal-ink-2"}`}
                  >
                    {r === "traveller" ? "Travelling" : "Copied"}
                  </button>
                ))}
              </div>
            </div>
            {free.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {free.map((c) => {
                  const noEmail = role === "copied" && !c.email;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={pending || noEmail}
                      title={noEmail ? "No email in sys" : (c.email ?? undefined)}
                      onClick={() =>
                        act(() =>
                          addTripPersonAction(tripKey, {
                            role,
                            contactId: c.id,
                          }),
                        )
                      }
                      className="rounded-full border border-cal-field-line px-2.5 py-1 text-xs hover:border-accent disabled:opacity-40"
                    >
                      + {c.name}
                    </button>
                  );
                })}
              </div>
            )}
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                act(
                  () => addTripPersonAction(tripKey, { role, name, email }),
                  () => {
                    setName("");
                    setEmail("");
                  },
                );
              }}
            >
              <input
                aria-label="New person's name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name"
                className={`${field} flex-1 basis-36`}
              />
              <input
                aria-label="New person's email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={role === "copied" ? "Email" : "Email (optional)"}
                className={`${field} flex-1 basis-48`}
              />
              <button
                type="submit"
                disabled={pending || !name.trim()}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                Add
              </button>
            </form>
          </section>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
