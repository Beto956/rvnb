import { NextResponse } from "next/server";

type GeocodeRequest = {
  city?: unknown;
  state?: unknown;
  street?: unknown; // optional now, useful later
  country?: unknown; // optional
};

// --- Abuse protection -------------------------------------------------------
// Best-effort, per-instance rate limiting. On Vercel each serverless instance
// keeps its own window, so this bounds burst abuse per instance rather than
// providing a global quota; Google-side API key restrictions and quotas remain
// the authoritative backstop.
const WINDOW_MS = 60_000;
const MAX_PER_USER = 10;
const MAX_PER_IP = 20;
const MAX_TRACKED_KEYS = 10_000;
const hits = new Map<string, number[]>();

function isRateLimited(key: string, max: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => t > now - WINDOW_MS);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_TRACKED_KEYS) {
    for (const k of hits.keys()) {
      if (hits.size <= MAX_TRACKED_KEYS / 2) break;
      hits.delete(k);
    }
  }
  return false;
}

function clientIp(req: Request): string {
  const connectingIp = req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-real-ip")
    ?? "unknown";
  return connectingIp.trim().slice(0, 128) || "unknown";
}

// Verifies a Firebase ID token with the Identity Toolkit REST API using the
// project's existing public API key. No admin credentials are required and the
// check runs fine on Vercel.
async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; emailVerified: boolean } | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
        encodeURIComponent(apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    return typeof user?.localId === "string" && user.localId.length > 0
      ? { uid: user.localId, emailVerified: user.emailVerified === true }
      : null;
  } catch {
    return null;
  }
}

// Printable text without control characters; keeps international place names.
function cleanField(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLength);
}

export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true") {
    return NextResponse.json(
      { error: "External geocoding is disabled in the synthetic demo." },
      { status: 503 }
    );
  }
  try {
    const key = process.env.GOOGLE_GEOCODING_API_KEY;
    if (!key) {
      console.error("[geocode] GOOGLE_GEOCODING_API_KEY is not configured");
      return NextResponse.json({ error: "Geocoding unavailable" }, { status: 500 });
    }

    const authHeader = req.headers.get("authorization") ?? "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken || idToken.length > 4096) {
      return NextResponse.json({ error: "Sign-in required" }, { status: 401 });
    }

    const identity = await verifyFirebaseIdToken(idToken);
    if (!identity?.emailVerified) {
      return NextResponse.json({ error: "Sign-in required" }, { status: 401 });
    }
    const { uid } = identity;

    if (isRateLimited("uid:" + uid, MAX_PER_USER) || isRateLimited("ip:" + clientIp(req), MAX_PER_IP)) {
      return NextResponse.json(
        { error: "Too many geocoding requests. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    let body: GeocodeRequest;
    try {
      body = (await req.json()) as GeocodeRequest;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (body === null || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const city = cleanField(body.city, 120);
    const state = cleanField(body.state, 40);
    const street = cleanField(body.street, 160);
    const country = cleanField(body.country, 56) || "USA";

    if (!city || !state) {
      return NextResponse.json(
        { error: "City and State are required for geocoding." },
        { status: 400 }
      );
    }

    const address = [street, city, state, country].filter(Boolean).join(", ");

    const url =
      "https://maps.googleapis.com/maps/api/geocode/json?" +
      new URLSearchParams({
        address,
        key,
      }).toString();

    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "Geocoding request failed", status: res.status },
        { status: 500 }
      );
    }

    const data = await res.json();

    if (data.status !== "OK" || !data.results?.length) {
      return NextResponse.json(
        {
          ok: false,
          status: data.status,
          error_message: data.error_message,
          address,
        },
        { status: 200 }
      );
    }

    const top = data.results[0];
    const loc = top.geometry?.location;

    if (!loc || typeof loc.lat !== "number" || typeof loc.lng !== "number") {
      return NextResponse.json(
        { ok: false, error: "No lat/lng found", address },
        { status: 200 }
      );
    }

    return NextResponse.json({
      ok: true,
      address,
      formattedAddress: top.formatted_address,
      lat: loc.lat,
      lng: loc.lng,
      placeId: top.place_id,
    });
  } catch (err) {
    // Never echo internal error details to the client.
    console.error("[geocode] request failed", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}