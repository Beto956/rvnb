"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import HostGuard from "@/app/components/HostGuard";
import {
  configureHostInventory,
  fetchHostInventory,
  type HostInventory,
} from "@/lib/inventory";
import styles from "./availability.module.css";

type ResourceDraft = {
  resourceId: string;
  label: string;
  kind: "unit" | "capacity_group";
  capacity: number;
};

function createResource(): ResourceDraft {
  return {
    resourceId: crypto.randomUUID().replace(/-/g, ""),
    label: "",
    kind: "unit",
    capacity: 1,
  };
}

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export default function ListingAvailabilityPage() {
  return <HostGuard><ListingAvailabilityContent /></HostGuard>;
}

function ListingAvailabilityContent() {
  const params = useParams<{ id?: string | string[] }>();
  const rawId = params?.id;
  const listingId = (Array.isArray(rawId) ? rawId[0] : rawId ?? "").trim();
  const [inventory, setInventory] = useState<HostInventory | null>(null);
  const [timeZone, setTimeZone] = useState("");
  const [resources, setResources] = useState<ResourceDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetchHostInventory(listingId).then((value) => {
      if (!active) return;
      setInventory(value);
      setTimeZone(value.propertyTimeZone);
      setLoading(false);
    }).catch((failure: unknown) => {
      console.error("[RVNB] Host inventory load failed", failure);
      if (active) {
        setError("Inventory settings could not be loaded. Confirm you own this listing and try again.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [listingId]);

  function updateResource(resourceId: string, patch: Partial<ResourceDraft>) {
    setResources((current) => current.map((resource) =>
      resource.resourceId === resourceId ? { ...resource, ...patch } : resource
    ));
  }

  async function save() {
    setError("");
    setMessage("");
    if (!listingId || !isTimeZone(timeZone.trim())) {
      setError("Enter the property's IANA time zone (for example, America/Chicago).");
      return;
    }
    if (resources.some((resource) => !resource.label.trim() || resource.label.trim().length > 100)) {
      setError("Each inventory record needs a label of up to 100 characters.");
      return;
    }
    if (resources.some((resource) => resource.kind === "capacity_group"
      && (!Number.isInteger(resource.capacity) || resource.capacity < 1 || resource.capacity > 100000))) {
      setError("Capacity groups must contain between 1 and 100,000 interchangeable spaces.");
      return;
    }
    setSaving(true);
    try {
      const updated = await configureHostInventory({
        listingId,
        propertyTimeZone: timeZone.trim(),
        confirmAccuracy: true,
        resources: resources.map((resource) => ({
          ...resource,
          label: resource.label.trim(),
          capacity: resource.kind === "unit" ? 1 : resource.capacity,
        })),
      });
      setInventory(updated);
      setResources([]);
      setMessage("Availability settings saved. New approvals now use trusted inventory checks.");
    } catch (failure) {
      console.error("[RVNB] Host inventory save failed", failure);
      setError(failure instanceof Error ? failure.message : "Inventory settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <Link href="/host">← Host dashboard</Link>
      <h1>Availability and inventory</h1>
      <p>Define what can actually be reserved. Legacy listings remain host-confirmation-only until this information is confirmed.</p>
    </header>
    {loading ? <p role="status">Loading inventory settings…</p> : error && !inventory ? <p role="alert">{error}</p> : <>
      <section className={styles.panel} aria-labelledby="current-title">
        <h2 id="current-title">Current configuration</h2>
        <p><strong>Status:</strong> {inventory?.availabilityMode === "confirmed_inventory" ? "Confirmed inventory" : "Host confirmation required"}</p>
        <p><strong>Property time zone:</strong> {inventory?.propertyTimeZone || "Not configured"}</p>
        <p><strong>Last confirmed:</strong> {inventory?.confirmedAt ? new Date(inventory.confirmedAt).toLocaleString() : "Not confirmed"}</p>
        {inventory?.resources.length ? <ul className={styles.resourceList}>
          {inventory.resources.map((resource) => <li key={resource.id}>
            <strong>{resource.label}</strong> — {resource.kind === "unit" ? "Individual space" : `Interchangeable group (${resource.capacity} spaces)`}
          </li>)}
        </ul> : <p>No inventory records are configured. RVNB will not infer one or unlimited spaces from this listing.</p>}
      </section>

      <section className={styles.panel} aria-labelledby="configure-title">
        <h2 id="configure-title">Confirm property availability</h2>
        <p>Inventory records are append-only in this host flow. Correcting a confirmed time zone or reducing capacity requires a reviewed data change so existing reservations cannot be invalidated.</p>
        <label className={styles.field}>
          Property IANA time zone
          <input value={timeZone} onChange={(event) => setTimeZone(event.target.value)} placeholder="America/Chicago" maxLength={100} autoComplete="off" />
        </label>
        <h3>Add inventory records</h3>
        <p>Use individual units for differentiated spaces, or one capacity group for interchangeable spaces.</p>
        {resources.map((resource) => <div className={styles.resourceEditor} key={resource.resourceId}>
          <label className={styles.field}>
            Label
            <input value={resource.label} onChange={(event) => updateResource(resource.resourceId, { label: event.target.value })} maxLength={100} placeholder="North pull-through" />
          </label>
          <label className={styles.field}>
            Inventory type
            <select value={resource.kind} onChange={(event) => updateResource(resource.resourceId, {
              kind: event.target.value as ResourceDraft["kind"],
              capacity: event.target.value === "unit" ? 1 : Math.max(1, resource.capacity),
            })}>
              <option value="unit">Individual space / unit</option>
              <option value="capacity_group">Interchangeable spaces</option>
            </select>
          </label>
          {resource.kind === "capacity_group" && <label className={styles.field}>
            Number of interchangeable spaces
            <input type="number" min={1} max={100000} step={1} value={resource.capacity} onChange={(event) => updateResource(resource.resourceId, { capacity: Number(event.target.value) })} />
          </label>}
          <button type="button" className={styles.remove} onClick={() => setResources((current) => current.filter((entry) => entry.resourceId !== resource.resourceId))}>Remove unsaved record</button>
        </div>)}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={resources.length >= 20} onClick={() => setResources((current) => [...current, createResource()])}>Add a unit or group</button>
          <button type="button" className={styles.primary} disabled={saving} onClick={save}>{saving ? "Saving…" : "Confirm and save availability"}</button>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {message && <p role="status" aria-live="polite">{message}</p>}
      </section>
    </>}
  </main>;
}
