"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  getDoc,
  limit,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { submitLinkedSpotResponse } from "@/lib/request-spot";
import {
  createLinkedResponseId,
  isFinalizedOpenRequest,
  readNonEmptyString,
} from "@/lib/request-spot-contract";
import styles from "./page.module.css";

type TimeFrameOption =
  | "ASAP"
  | "Within 2 Weeks"
  | "Within 30 Days"
  | "Not Sure Yet";

type StayLengthOption =
  | "Short-term"
  | "Long-term"
  | "Flexible"
  | "Not Sure Yet";

type AccessTypeOption =
  | "Gravel / Dirt"
  | "Concrete / Paved"
  | "Mixed Surface"
  | "Not Sure Yet";

type PowerOption =
  | "No Power"
  | "15A"
  | "30A"
  | "50A"
  | "Multiple Hookups"
  | "Not Sure Yet";

type HostingReadinessOption =
  | "Exploring potential"
  | "Partial setup available"
  | "Fully rig-ready spot";

type LinkedRequestState = {
  requesterId: string;
  status?: string;
  isFinalized?: boolean;
};

function normalizeStateRegion(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  if (raw.length <= 2) return raw.toUpperCase();
  return raw.slice(0, 40);
}

function normalizeEmail(value: string) {
  return value.trim().slice(0, 160);
}

function parseRvSpotsCount(value: string) {
  if (value === "5+") return 5;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function RespondToRequestContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("requestId")?.trim() || "";
  const { user, loading: authLoading } = useAuth();

  const [linkedRequest, setLinkedRequest] = useState<LinkedRequestState | null>(null);
  const [linkedRequestLoading, setLinkedRequestLoading] = useState(Boolean(requestId));
  const [linkedRequestMsg, setLinkedRequestMsg] = useState("");
  const [ownedListings, setOwnedListings] = useState<{ id: string; label: string }[]>([]);
  const [ownedListingsState, setOwnedListingsState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [selectedListingId, setSelectedListingId] = useState("");

  const [hostingReadiness, setHostingReadiness] =
    useState<HostingReadinessOption>("Exploring potential");

  const [cityLocation, setCityLocation] = useState("");
  const [stateRegion, setStateRegion] = useState("");
  const [rvSpots, setRvSpots] = useState("1");
  const [spaceDescription, setSpaceDescription] = useState("");
  const [distanceToArea, setDistanceToArea] = useState("");
  const [timeFrame, setTimeFrame] = useState<TimeFrameOption>("Not Sure Yet");
  const [stayLength, setStayLength] = useState<StayLengthOption>("Not Sure Yet");
  const [accessType, setAccessType] = useState<AccessTypeOption>("Not Sure Yet");
  const [powerOption, setPowerOption] = useState<PowerOption>("No Power");

  const [hasWater, setHasWater] = useState(false);
  const [hasSewer, setHasSewer] = useState(false);
  const [hasWifi, setHasWifi] = useState(false);
  const [allowsPets, setAllowsPets] = useState(true);
  const [fencedArea, setFencedArea] = useState(false);
  const [extraNotes, setExtraNotes] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [openToCall, setOpenToCall] = useState(false);

  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitSaving, setSubmitSaving] = useState(false);
  const [submitMsg, setSubmitMsg] = useState("");

  const [submissionComplete, setSubmissionComplete] = useState(false);
  const [submittedOpportunityId, setSubmittedOpportunityId] = useState("");

  const notesCount = useMemo(() => extraNotes.length, [extraNotes]);

  useEffect(() => {
    if (!requestId) {
      setLinkedRequest(null);
      setLinkedRequestLoading(false);
      setLinkedRequestMsg("");
      // Generic (unlinked) submissions also require a signed-in member:
      // Firestore rules reject anonymous hosting-interest writes.
      if (!authLoading && !user) {
        router.push(`/login?next=${encodeURIComponent("/request-spot/respond")}`);
      }
      return;
    }

    if (authLoading) return;

    if (!user) {
      setLinkedRequestLoading(false);
      setLinkedRequestMsg("Please sign in as a host to respond to this request.");
      router.push(
        `/login?next=${encodeURIComponent(`/request-spot/respond?requestId=${requestId}`)}`
      );
      return;
    }

    const currentUser = user;

    let active = true;
    setLinkedRequestLoading(true);
    setLinkedRequestMsg("");

    async function loadLinkedRequest() {
      try {
        const snap = await getDoc(doc(db, "spotRequestPublic", requestId));
        const userSnap = await getDoc(doc(db, "users", currentUser.uid));
        if (!active) return;

        if (!userSnap.exists() || userSnap.data()?.role !== "host") {
          setLinkedRequest(null);
          setLinkedRequestMsg("Host access is required to respond to this request.");
          return;
        }

        if (!snap.exists()) {
          setLinkedRequest(null);
          setLinkedRequestMsg("We couldn't find that request. No response was submitted.");
          return;
        }

        const data = snap.data() as LinkedRequestState;
        const requesterId = readNonEmptyString(data.requesterId);
        if (!requesterId) {
          setLinkedRequest(null);
          setLinkedRequestMsg("This request has no verified owner and cannot receive a linked response.");
          return;
        }
        if (requesterId === currentUser.uid) {
          setLinkedRequest(null);
          setLinkedRequestMsg("You cannot respond to your own request as a host.");
          return;
        }
        if (!isFinalizedOpenRequest(data)) {
          setLinkedRequest(null);
          setLinkedRequestMsg(data.status === "pending_confirmation"
            ? "This request is awaiting another host's confirmation and is not accepting new responses right now."
            : "This request is not open for host responses.");
          return;
        }

        setLinkedRequest({ requesterId, status: data.status, isFinalized: data.isFinalized });
      } catch (error) {
        console.error(error);
        if (active) {
          setLinkedRequest(null);
          setLinkedRequestMsg("We couldn't verify that request. No response was submitted.");
        }
      } finally {
        if (active) setLinkedRequestLoading(false);
      }
    }

    loadLinkedRequest();
    return () => {
      active = false;
    };
  }, [authLoading, requestId, router, user]);

  useEffect(() => {
    let active = true;
    if (!requestId || authLoading || !user || !linkedRequest) {
      setOwnedListings([]);
      setOwnedListingsState("idle");
      setSelectedListingId("");
      return;
    }

    setOwnedListingsState("loading");
    getDocs(query(
      collection(db, "listings"),
      where("hostId", "==", user.uid),
      limit(50),
    )).then((snapshot) => {
      if (!active) return;
      const listings = snapshot.docs.map((entry) => {
        const data = entry.data();
        const title = readNonEmptyString(data.title) || readNonEmptyString(data.name) || "RV space";
        const location = [readNonEmptyString(data.city), readNonEmptyString(data.state)].filter(Boolean).join(", ");
        return { id: entry.id, label: `${title}${location ? ` · ${location}` : ""}` };
      });
      setOwnedListings(listings);
      setSelectedListingId((current) => listings.some((listing) => listing.id === current)
        ? current : listings[0]?.id || "");
      setOwnedListingsState("ready");
    }).catch((error: unknown) => {
      console.error("[RVNB] Host response listing lookup failed", error);
      if (active) {
        setOwnedListings([]);
        setOwnedListingsState("error");
      }
    });

    return () => { active = false; };
  }, [authLoading, linkedRequest, requestId, user]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitAttempted(true);
    setSubmitMsg("");

    if (requestId && (!user || !linkedRequest)) {
      setSubmitMsg(linkedRequestMsg || "This request is not ready for a linked response.");
      return;
    }
    if (requestId && !selectedListingId) {
      setSubmitMsg("Choose one of your listings to link to this host response.");
      return;
    }

    if (!user) {
      setSubmitMsg("Please sign in to submit a hosting opportunity.");
      router.push(`/login?next=${encodeURIComponent("/request-spot/respond")}`);
      return;
    }

    const cleanCityLocation = cityLocation.trim().slice(0, 120);
    const cleanStateRegion = normalizeStateRegion(stateRegion);
    const cleanSpaceDescription = spaceDescription.trim().slice(0, 1200);
    const cleanDistanceToArea = distanceToArea.trim().slice(0, 160);
    const cleanExtraNotes = extraNotes.trim().slice(0, 1000);
    const cleanFullName = fullName.trim().slice(0, 120);
    const cleanEmail = normalizeEmail(email);
    const cleanPhone = phone.trim().slice(0, 40);

    if (!cleanCityLocation) {
      setSubmitMsg("Please enter a city or area.");
      return;
    }

    if (!cleanStateRegion) {
      setSubmitMsg("Please enter a state.");
      return;
    }

    if (!cleanSpaceDescription) {
      setSubmitMsg("Please describe the space you may be able to offer.");
      return;
    }

    if (!cleanFullName) {
      setSubmitMsg("Please enter your full name.");
      return;
    }

    if (!cleanEmail) {
      setSubmitMsg("Please enter your email.");
      return;
    }

    setSubmitSaving(true);

    try {
      const sharedFields = {
        ...(requestId ? { listingId: selectedListingId } : {}),
        submissionType: "respond_to_request",
        sourceType: "host_opportunity",
        sourcePage: "request-spot/respond",
        status: "new",
        reviewStage: "submitted",

        hostingReadiness,

        cityLocation: cleanCityLocation,
        stateRegion: cleanStateRegion,
        matchCity: cleanCityLocation.toLowerCase(),
        matchState: cleanStateRegion.toUpperCase(),

        rvSpotsOffered: rvSpots,
        rvSpotsCount: parseRvSpotsCount(rvSpots),

        spaceDescription: cleanSpaceDescription,
        distanceToArea: cleanDistanceToArea,
        timeFrame,
        stayLength,
        accessType,

        powerOption,
        hasWater,
        hasSewer,
        hasWifi,
        allowsPets,
        fencedArea,

        extraNotes: cleanExtraNotes,

        fullName: cleanFullName,
        email: cleanEmail,
        phone: cleanPhone,
        openToCall,
      };

      if (requestId) {
        const safeResponseId = createLinkedResponseId(requestId, user?.uid);
        if (!safeResponseId || !user || !linkedRequest) {
          throw new Error("This linked response is missing verified ownership information.");
        }

        const responseId = await submitLinkedSpotResponse(requestId, sharedFields);
        setSubmittedOpportunityId(responseId);
      } else {
        const docRef = await addDoc(collection(db, "hostOpportunities"), {
          ...sharedFields,
          submitterId: user.uid,
          createdAt: serverTimestamp(),
        });
        setSubmittedOpportunityId(docRef.id);
      }
      setSubmissionComplete(true);
      setSubmitMsg("");
      window.scrollTo({ top: 0, behavior: "smooth" });

      setHostingReadiness("Exploring potential");
      setCityLocation("");
      setStateRegion("");
      setRvSpots("1");
      setSpaceDescription("");
      setDistanceToArea("");
      setTimeFrame("Not Sure Yet");
      setStayLength("Not Sure Yet");
      setAccessType("Not Sure Yet");
      setPowerOption("No Power");
      setHasWater(false);
      setHasSewer(false);
      setHasWifi(false);
      setAllowsPets(true);
      setFencedArea(false);
      setExtraNotes("");
      setFullName("");
      setEmail("");
      setPhone("");
      setOpenToCall(false);
    } catch (error) {
      console.error(error);
      setSubmitMsg("Could not submit your hosting opportunity. Please try again.");
    } finally {
      setSubmitSaving(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageOverlay} />

      <div className={styles.pageInner}>
        <div className={styles.shell}>
          <header className={styles.topBar}>
            <nav className={styles.ecosystemNav}>
              <Link href="/search" className={styles.topNavLink}>
                Search
              </Link>
              <Link href="/listings" className={styles.topNavLink}>
                Listings
              </Link>
              <Link href="/request-spot" className={styles.topNavLink}>
                Requests
              </Link>
              <Link href="/transport" className={styles.topNavLink}>
                Transport
              </Link>
              <Link href="/insurance" className={styles.topNavLink}>
                Insurance
              </Link>
              <Link href="/community" className={styles.topNavLink}>
                Community
              </Link>
            </nav>

            <div className={styles.topActions}>
              <Link href="/request-spot/details" className={styles.topLink}>
                ← Back to Request
              </Link>
              <Link href="/listings" className={styles.topLink}>
                Browse Listings →
              </Link>
            </div>
          </header>

          <section className={styles.hero}>
            <div className={styles.heroPills}>
              <span className={styles.heroPill}>Request Spot</span>
              <span className={styles.heroPill}>Respond to a Request</span>
            </div>

            <h1 className={styles.title}>Offer Space for an RV Request</h1>

            <p className={styles.subtitle}>
              Tell RVNB about space you may be able to offer. This sends your
              information for review as a possible response to traveler demand;
              it does not create a public listing or guarantee a booking.
            </p>

            {requestId && linkedRequestMsg ? (
              <div className={styles.statusMessage}>{linkedRequestMsg}</div>
            ) : null}
          </section>

          <section className={styles.formShell}>
            {submissionComplete ? (
              <section className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>Opportunity Submitted</h2>
                </div>

                {requestId ? (
                  <p className={styles.helperText}>
                    Your response has been sent to the requester. It is an offer to discuss a stay, not a confirmed reservation.
                  </p>
                ) : (
                  <>
                    <p className={styles.helperText}>
                      Your space has been sent to RVNB for review. We&apos;ll
                      evaluate your location, setup, and readiness to determine
                      whether it may support current or future RV requests in
                      limited-inventory areas.
                    </p>

                    <p className={styles.helperText}>
                      Stronger or more developed setups may also help inform future
                      hosting or listing opportunities.
                    </p>
                  </>
                )}

                {submittedOpportunityId ? (
                  <div className={styles.statusMessage}>
                    Submission ID: <strong>{submittedOpportunityId}</strong>
                  </div>
                ) : null}
                {requestId && submittedOpportunityId ? (
                  <p className={styles.helperText}>
                    <Link href={`/account/messages?responseId=${encodeURIComponent(submittedOpportunityId)}`}>
                      Message the requester privately
                    </Link>
                  </p>
                ) : null}

                <div className={styles.submitWrap}>
                  <Link href="/request-spot" className={styles.topLink}>
                    Back to Requests
                  </Link>

                  <Link href="/listings" className={styles.topLink}>
                    Browse Listings
                  </Link>

                  <Link
                    href="/request-spot/respond"
                    className={styles.backLink}
                    onClick={() => {
                      setSubmissionComplete(false);
                      setSubmittedOpportunityId("");
                      setSubmitAttempted(false);
                      setSubmitMsg("");
                    }}
                  >
                    Submit Another Opportunity
                  </Link>
                </div>
              </section>
            ) : (
              <form onSubmit={handleSubmit} className={styles.section}>
                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Hosting Readiness</h2>
                  </div>

                  {requestId && (
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="linked-listing">Listing for this offer</label>
                      <p className={styles.helperText}>
                        Choose a listing you manage. The traveler can use it to create a booking inquiry; accepting never confirms or reserves a stay.
                      </p>
                      {ownedListingsState === "loading" ? <p role="status">Loading your listings...</p> :
                        ownedListingsState === "error" ? <p role="alert">Your listings could not be loaded. Refresh and try again.</p> :
                          ownedListings.length === 0 ? <p role="status">You need an existing listing before you can link this response. <Link href="/host/listings/new">Create a listing</Link></p> :
                            <select
                              className={styles.select}
                              id="linked-listing"
                              value={selectedListingId}
                              onChange={(event) => setSelectedListingId(event.target.value)}
                              disabled={ownedListingsState !== "ready"}
                              required
                            >
                              {ownedListings.map((listing) => <option key={listing.id} value={listing.id}>{listing.label}</option>)}
                            </select>}
                    </div>
                  )}

                  <p className={styles.helperText}>
                    Start with your readiness level. You can be exploratory,
                    partially set up, or already close to hosting-ready.
                  </p>

                  <div className={styles.field}>
                    <label className={styles.label}>
                      What kind of opportunity is this?
                    </label>
                    <select
                      className={styles.select}
                      value={hostingReadiness}
                      onChange={(e) =>
                        setHostingReadiness(
                          e.target.value as HostingReadinessOption
                        )
                      }
                    >
                      <option>Exploring potential</option>
                      <option>Partial setup available</option>
                      <option>Fully rig-ready spot</option>
                    </select>
                  </div>
                </section>

                <div className={styles.divider} />

                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Location & Details</h2>
                  </div>

                  <p className={styles.helperText}>
                    Share the general area and describe the physical space. Use
                    placeholders as examples only; submit your real details.
                  </p>

                  <div className={styles.gridThree}>
                    <div className={styles.field}>
                      <label className={styles.label}>City / Location</label>
                      <input
                        className={styles.input}
                        type="text"
                        placeholder="Pecos"
                        value={cityLocation}
                        onChange={(e) => setCityLocation(e.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>State</label>
                      <input
                        className={styles.input}
                        type="text"
                        placeholder="TX"
                        value={stateRegion}
                        onChange={(e) => setStateRegion(e.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Number of RV Spots</label>
                      <select
                        className={styles.select}
                        value={rvSpots}
                        onChange={(e) => setRvSpots(e.target.value)}
                      >
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                        <option value="4">4</option>
                        <option value="5+">5+</option>
                      </select>
                    </div>
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label}>
                      Description of Your Space
                    </label>
                    <textarea
                      className={styles.textarea}
                      placeholder="Describe your space. For example: gravel area, open land, fenced yard, extra acreage, side lot, near refinery or job site, easy access for RV entry, etc."
                      value={spaceDescription}
                      onChange={(e) => setSpaceDescription(e.target.value)}
                    />
                  </div>

                  <div className={styles.gridTwo}>
                    <div className={styles.field}>
                      <label className={styles.label}>
                        How close are you to the area of interest?
                      </label>
                      <input
                        className={styles.input}
                        type="text"
                        placeholder="For example: 5 minutes from the refinery"
                        value={distanceToArea}
                        onChange={(e) => setDistanceToArea(e.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Access Type</label>
                      <select
                        className={styles.select}
                        value={accessType}
                        onChange={(e) =>
                          setAccessType(e.target.value as AccessTypeOption)
                        }
                      >
                        <option>Gravel / Dirt</option>
                        <option>Concrete / Paved</option>
                        <option>Mixed Surface</option>
                        <option>Not Sure Yet</option>
                      </select>
                    </div>
                  </div>
                </section>

                <div className={styles.divider} />

                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Availability</h2>
                  </div>

                  <p className={styles.helperText}>
                    Tell us when the space could realistically be available and
                    whether it is better for short stays, longer stays, or both.
                  </p>

                  <div className={styles.gridTwo}>
                    <div className={styles.field}>
                      <label className={styles.label}>Time Frame</label>
                      <select
                        className={styles.select}
                        value={timeFrame}
                        onChange={(e) =>
                          setTimeFrame(e.target.value as TimeFrameOption)
                        }
                      >
                        <option>ASAP</option>
                        <option>Within 2 Weeks</option>
                        <option>Within 30 Days</option>
                        <option>Not Sure Yet</option>
                      </select>
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Length of Stay</label>
                      <select
                        className={styles.select}
                        value={stayLength}
                        onChange={(e) =>
                          setStayLength(e.target.value as StayLengthOption)
                        }
                      >
                        <option>Short-term</option>
                        <option>Long-term</option>
                        <option>Flexible</option>
                        <option>Not Sure Yet</option>
                      </select>
                    </div>
                  </div>
                </section>

                <div className={styles.divider} />

                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Utilities & Extras</h2>
                  </div>

                  <p className={styles.helperText}>
                    Whether your setup is still developing or already closer to
                    host-ready, these details help RVNB evaluate how strong of a
                    fit your property may be. Already have hookups or a prepared
                    RV pad? That helps identify your space as a stronger
                    immediate hosting candidate.
                  </p>

                  <div className={styles.gridTwo}>
                    <label className={styles.checkRowCard}>
                      <input
                        type="checkbox"
                        checked={hasWater}
                        onChange={(e) => setHasWater(e.target.checked)}
                      />
                      <span>Water available</span>
                    </label>

                    <div className={styles.field}>
                      <label className={styles.label}>Electric / Power</label>
                      <select
                        className={styles.select}
                        value={powerOption}
                        onChange={(e) =>
                          setPowerOption(e.target.value as PowerOption)
                        }
                      >
                        <option>No Power</option>
                        <option>15A</option>
                        <option>30A</option>
                        <option>50A</option>
                        <option>Multiple Hookups</option>
                        <option>Not Sure Yet</option>
                      </select>
                    </div>

                    <label className={styles.checkRowCard}>
                      <input
                        type="checkbox"
                        checked={hasSewer}
                        onChange={(e) => setHasSewer(e.target.checked)}
                      />
                      <span>Sewer / dump access</span>
                    </label>

                    <label className={styles.checkRowCard}>
                      <input
                        type="checkbox"
                        checked={hasWifi}
                        onChange={(e) => setHasWifi(e.target.checked)}
                      />
                      <span>Wi-Fi available</span>
                    </label>

                    <label className={styles.checkRowCard}>
                      <input
                        type="checkbox"
                        checked={allowsPets}
                        onChange={(e) => setAllowsPets(e.target.checked)}
                      />
                      <span>Open to pets</span>
                    </label>

                    <label className={styles.checkRowCard}>
                      <input
                        type="checkbox"
                        checked={fencedArea}
                        onChange={(e) => setFencedArea(e.target.checked)}
                      />
                      <span>Fenced / enclosed area</span>
                    </label>
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label}>Anything extra?</label>
                    <textarea
                      className={styles.textarea}
                      placeholder="Describe any additional features, limitations, benefits, or rules. For example: gated entry, quiet neighborhood, shaded area, industrial corridor access, temporary availability, room for trailers, etc."
                      value={extraNotes}
                      onChange={(e) => setExtraNotes(e.target.value)}
                      maxLength={1000}
                    />
                    <div className={styles.countRow}>{notesCount}/1000</div>
                  </div>
                </section>

                <div className={styles.divider} />

                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>Contact Info</h2>
                  </div>

                  <p className={styles.helperText}>
                    RVNB uses this information to follow up about your submitted
                    opportunity. It is not shown as a public listing from this form.
                  </p>

                  <div className={styles.gridThree}>
                    <div className={styles.field}>
                      <label className={styles.label}>Full Name</label>
                      <input
                        className={styles.input}
                        type="text"
                        placeholder="Your name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Email</label>
                      <input
                        className={styles.input}
                        type="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Phone Number</label>
                      <input
                        className={styles.input}
                        type="tel"
                        placeholder="(555) 555-5555"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                  </div>

                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={openToCall}
                      onChange={(e) => setOpenToCall(e.target.checked)}
                    />
                    <span>
                      I am open to a follow-up call to discuss details and next
                      steps.
                    </span>
                  </label>
                </section>

                {submitAttempted && submitMsg ? (
                  <div className={styles.statusMessage}>{submitMsg}</div>
                ) : null}

                <div className={styles.submitWrap}>
                  <button
                    type="submit"
                    className={styles.submitButton}
                    disabled={
                      submitSaving ||
                      linkedRequestLoading ||
                      (!!requestId && !linkedRequest)
                    }
                    style={{
                      opacity:
                        submitSaving || linkedRequestLoading || (!!requestId && !linkedRequest)
                          ? 0.75
                          : 1,
                    }}
                  >
                    {submitSaving ? "Submitting..." : "Submit to RVNB"}
                  </button>

                  <p className={styles.submitNote}>
                    This response helps RVNB understand whether your property
                    could become a potential match for requests in areas with
                    limited RV inventory.
                  </p>

                  <Link
                    href="/request-spot/details"
                    className={styles.backLink}
                  >
                    ← Back to Request Details
                  </Link>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

export default function RespondToRequestPage() {
  return (
    <Suspense fallback={<main className={styles.page} />}>
      <RespondToRequestContent />
    </Suspense>
  );
}