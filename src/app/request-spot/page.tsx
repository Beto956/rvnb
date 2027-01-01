"use client";

import Link from "next/link";
import React, { CSSProperties, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { saveSpotRequestDraft } from "@/lib/request-spot";
import {
  mergeUneditedRvProfile,
  optionsWithStoredValue,
  readDraftSelection,
  readDraftText,
  validateRequestDraftInputs,
} from "@/lib/request-spot-draft";
import styles from "./page.module.css";

type RequestType = "Personal Travel" | "Work Stay" | "Employer / Team Housing";
type StayDurationType = "Short-term" | "Long-term";
type RigType = string;
type HookupsPref = string;
type PullThroughPref = string;
type LaundryPref = string;
type BudgetPeriod = "Night" | "Week" | "Month";
type YesNo = "Yes" | "No";

type AdditionalRv = {
  id: string;
  rigType: RigType;
  rigLength: string;
  hookupsPreference: HookupsPref;
  pullThroughPreference: PullThroughPref;
  laundryNeed: LaundryPref;
  petsTraveling: boolean;
};

const rigTypeOptions: RigType[] = [
  "5th Wheel",
  "Travel Trailer",
  "Class A",
  "Class B",
  "Class C",
  "Toy Hauler",
  "Bumper Pull",
];

const hookupsOptions: HookupsPref[] = [
  "Any",
  "Full Hookups",
  "30A + Water",
  "50A + Water",
  "30A + Sewer",
  "50A + Sewer",
  "Water Only",
  "None",
];

const pullThroughOptions: PullThroughPref[] = ["Any", "Yes", "Preferred", "No"];
const laundryOptions: LaundryPref[] = ["Any", "Preferred", "Required", "No"];
const budgetPeriodOptions: BudgetPeriod[] = ["Night", "Week", "Month"];
const rigLengthOptions = ["20", "24", "28", "30", "32", "35", "38", "40", "45"];
const yesNoOptions: YesNo[] = ["Yes", "No"];

const requestTypeDescriptions: Record<RequestType, string> = {
  "Personal Travel": "An individual or family looking for an RV stay.",
  "Work Stay": "A worker arranging spots for themselves and coworkers.",
  "Employer / Team Housing": "A company representative coordinating RV housing for a crew.",
};

const requestTypeHints: Record<RequestType, string> = {
  "Personal Travel": "Use this when you are planning your own stay and need a practical place for one primary RV.",
  "Work Stay": "Use this when you are part of the group and booking for yourself plus a few coworkers coming into town for a job.",
  "Employer / Team Housing": "Use this when you represent the company or crew. RVNB does not currently promise company billing, contracts, or guaranteed placement.",
};

function createAdditionalRv(idSeed: number): AdditionalRv {
  return {
    id: `rv-${Date.now()}-${idSeed}`,
    rigType: "Travel Trailer",
    rigLength: "30",
    hookupsPreference: "Any",
    pullThroughPreference: "Any",
    laundryNeed: "Any",
    petsTraveling: false,
  };
}

function normalizeState(value: string) {
  return value.trim().toUpperCase();
}

function readPetsTraveling(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return typeof value === "string" && ["true", "yes", "1"].includes(value.trim().toLowerCase());
}

function toLegacyHookups(value: string): "Full" | "Partial" | "None" {
  if (value === "None") return "None";
  if (value === "Any") return "Partial";
  if (value === "Water Only") return "Partial";
  return "Full";
}

function buildPrimaryRvSummary(
  rigType: RigType,
  rigLength: string,
  hookupsPreference: HookupsPref
) {
  return `${rigType} • ${rigLength} ft • ${hookupsPreference}`;
}

function buildAllRvSummary(
  primary: {
    rigType: RigType;
    rigLength: string;
    hookupsPreference: HookupsPref;
  },
  additionalRvs: AdditionalRv[]
) {
  const parts = [
    `Primary: ${primary.rigType} ${primary.rigLength}ft (${primary.hookupsPreference})`,
    ...additionalRvs.map(
      (rv, index) =>
        `RV ${index + 2}: ${rv.rigType} ${rv.rigLength}ft (${rv.hookupsPreference})`
    ),
  ];

  return parts.join(" | ");
}

const heroMetaRow: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 10,
  marginTop: 18,
};

const heroMetaPill: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  minHeight: 38,
  padding: "0 14px",
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.12)",
  background:
    "linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.05) 100%)",
  color: "rgba(255,255,255,0.92)",
  fontWeight: 800,
  fontSize: "0.92rem",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
};

const introEyebrow: CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 900,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: "rgba(255,255,255,0.58)",
};

const sectionNote: CSSProperties = {
  margin: "0 0 4px",
  color: "rgba(255,255,255,0.62)",
  fontSize: "0.92rem",
  lineHeight: 1.6,
};

const statusBox: CSSProperties = {
  marginTop: 18,
  padding: "14px 16px",
  borderRadius: 14,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.06)",
  fontWeight: 800,
};

function SelectMenu<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  formatOption = (option) => option,
}: {
  ariaLabel: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  formatOption?: (option: T) => string;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(0, options.indexOf(value));
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) setActiveIndex(selectedIndex);
  }, [open, selectedIndex]);

  function choose(index: number) {
    const next = options[index];
    if (!next) return;
    onChange(next);
    setOpen(false);
  }

  function moveActive(delta: number) {
    setActiveIndex((current) => {
      const next = current + delta;
      if (next < 0) return options.length - 1;
      if (next >= options.length) return 0;
      return next;
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else moveActive(1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else moveActive(-1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(options.length - 1);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(activeIndex);
      else setOpen(true);
      return;
    }

    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className={styles.selectMenu} ref={rootRef}>
      <button
        type="button"
        className={styles.selectButton}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleKeyDown}
      >
        <span>{formatOption(value)}</span>
        <span className={styles.selectChevron} aria-hidden="true">⌄</span>
      </button>

      {open ? (
        <ul id={`${id}-listbox`} className={styles.selectListbox} role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => {
            const selected = option === value;
            const active = index === activeIndex;

            return (
              <li
                id={`${id}-option-${index}`}
                key={option}
                role="option"
                aria-selected={selected}
                className={`${styles.selectOption} ${selected ? styles.selectOptionSelected : ""} ${active ? styles.selectOptionActive : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                {formatOption(option)}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function RequestSpotContent({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [requestType, setRequestType] =
    useState<RequestType>("Personal Travel");

  const [locationText, setLocationText] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [arrivalDate, setArrivalDate] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [flexibleDates, setFlexibleDates] = useState(true);

  const [employerName, setEmployerName] = useState("");
  const [workGroupName, setWorkGroupName] = useState("");
  const [workLocation, setWorkLocation] = useState("");
  const [employerProjectName, setEmployerProjectName] = useState("");
  const [employerJobsiteArea, setEmployerJobsiteArea] = useState("");
  const [representativeRole, setRepresentativeRole] = useState("");
  const [workersCount, setWorkersCount] = useState("4");
  const [rigsCount, setRigsCount] = useState("3");
  const [spotsNeeded, setSpotsNeeded] = useState("3");
  const [separateSpotsNeeded, setSeparateSpotsNeeded] = useState<YesNo>("Yes");
  const [singleCoordinator, setSingleCoordinator] = useState<YesNo>("Yes");
  const [stayDurationType, setStayDurationType] =
    useState<StayDurationType>("Long-term");

  const [rigType, setRigType] = useState<RigType>("5th Wheel");
  const [rigLength, setRigLength] = useState("35");
  const [hookupsPreference, setHookupsPreference] =
    useState<HookupsPref>("50A + Sewer");
  const [pullThroughPreference, setPullThroughPreference] =
    useState<PullThroughPref>("Yes");
  const [laundryNeed, setLaundryNeed] = useState<LaundryPref>("Preferred");
  const [petsTraveling, setPetsTraveling] = useState(false);

  const [moreThanOneRv, setMoreThanOneRv] = useState(false);
  const [additionalRvs, setAdditionalRvs] = useState<AdditionalRv[]>([]);

  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetPeriod, setBudgetPeriod] = useState<BudgetPeriod>("Month");

  const [notes, setNotes] = useState("");

  const [requestSaving, setRequestSaving] = useState(false);
  const [requestMsg, setRequestMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [draftLoading, setDraftLoading] = useState(Boolean(requestId));
  const [draftError, setDraftError] = useState("");
  const [draftAttempt, setDraftAttempt] = useState(0);
  const savedRequestId = useRef(requestId);
  const originalDraft = useRef<Record<string, unknown> | null>(null);
  const originalLocationInput = useRef("");
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});
  const primaryRvTouched = useRef(new Set<string>());
  const additionalRvOriginal = useRef(new Map<string, Record<string, unknown>>());
  const additionalRvTouched = useRef(new Map<string, Set<string>>());
  const rvStructureTouched = useRef(false);
  const [hasLegacyRvValues, setHasLegacyRvValues] = useState(false);

  useEffect(() => {
    let active = true;
    if (!requestId || authLoading) return;
    if (!user) {
      setDraftLoading(false);
      setDraftError("Please sign in to continue your draft.");
      return;
    }
    setDraftLoading(true);
    setDraftError("");
    async function loadDraft() {
      try {
        const snapshot = await getDoc(doc(db, "spotRequests", requestId));
        if (!active) return;
        if (!snapshot.exists()) throw new Error("This draft could not be found.");
        const data = snapshot.data();
        if (data.requesterId !== user?.uid) throw new Error("You are not authorized to edit this draft.");
        if (data.status !== "draft" || data.isFinalized !== false) throw new Error("This request is not an editable draft. View it in My Requests.");
        function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
          return options.find((option) => option === value) ?? fallback;
        }
        function text(value: unknown) { return typeof value === "string" ? value : ""; }
        function count(value: unknown) { return typeof value === "number" ? String(value) : ""; }
        const primary = data.primaryRv ?? {};
        originalDraft.current = data;
        primaryRvTouched.current.clear();
        additionalRvOriginal.current.clear();
        additionalRvTouched.current.clear();
        rvStructureTouched.current = false;
        setRequestType(choice(data.requestType, ["Personal Travel", "Work Stay", "Employer / Team Housing"] as const, "Personal Travel"));
        const loadedLocation = text(data.locationText) || text(data.city);
        originalLocationInput.current = loadedLocation;
        setLocationText(loadedLocation);
        setStateCode(text(data.state));
        setArrivalDate(text(data.startDate));
        setDepartureDate(text(data.endDate));
        setFlexibleDates(data.flexibleDates === true);
        setEmployerName(text(data.employerName));
        setWorkGroupName(text(data.teamName));
        setEmployerProjectName(text(data.teamName));
        setWorkLocation(text(data.teamLocation));
        setEmployerJobsiteArea(text(data.teamLocation));
        setRepresentativeRole(text(data.representativeRole));
        setWorkersCount(count(data.workersCount));
        setRigsCount(count(data.rigsCount));
        setSpotsNeeded(count(data.spotsNeeded));
        setSeparateSpotsNeeded(data.separateSpotsNeeded === true ? "Yes" : "No");
        setSingleCoordinator(data.singleCoordinator === true ? "Yes" : "No");
        setStayDurationType(choice(data.stayDurationType, ["Short-term", "Long-term"] as const, "Long-term"));
        setRigType(readDraftSelection(primary.rigType, "5th Wheel"));
        setRigLength(readDraftText(primary.rigLength));
        setHookupsPreference(readDraftSelection(primary.hookupsPreference, "Any"));
        setPullThroughPreference(readDraftSelection(primary.pullThroughPreference, "Any"));
        setLaundryNeed(readDraftSelection(primary.laundryNeed, "Any"));
        setPetsTraveling(readPetsTraveling(primary.petsTraveling));
        const profiles = await getDocs(collection(db, "spotRequests", requestId, "additionalRvs"));
        const storedProfiles = profiles.docs.length
          ? profiles.docs.map((profile) => ({ id: profile.id, ...(profile.data().profile as Record<string, unknown>) }))
          : Array.isArray(data.additionalRvs) ? data.additionalRvs.map((rv: Record<string, unknown>, index: number) => ({
            ...rv,
            id: `loaded-rv-${index}`,
          })) : [];
        const loadedProfiles = storedProfiles.map((rv: Record<string, unknown>, index: number) => {
          const id = typeof rv.id === "string" ? rv.id : `loaded-rv-${index}`;
          additionalRvOriginal.current.set(id, rv);
          return {
            id,
            rigType: readDraftSelection(rv.rigType, "Travel Trailer"),
            rigLength: readDraftText(rv.rigLength),
            hookupsPreference: readDraftSelection(rv.hookupsPreference, "Any"),
            pullThroughPreference: readDraftSelection(rv.pullThroughPreference, "Any"),
            laundryNeed: readDraftSelection(rv.laundryNeed, "Any"),
            petsTraveling: readPetsTraveling(rv.petsTraveling),
          };
        });
        setAdditionalRvs(loadedProfiles);
        setMoreThanOneRv(data.moreThanOneRv === true || storedProfiles.length > 0);
        const hasUnsupportedValue = (profile: Record<string, unknown>) =>
          (typeof profile.rigType === "string" && !rigTypeOptions.includes(profile.rigType))
          || (typeof profile.rigLength === "string" && !rigLengthOptions.includes(profile.rigLength))
          || (typeof profile.rigLength === "number" && !rigLengthOptions.includes(String(profile.rigLength)))
          || (typeof profile.hookupsPreference === "string" && !hookupsOptions.includes(profile.hookupsPreference))
          || (typeof profile.pullThroughPreference === "string" && !pullThroughOptions.includes(profile.pullThroughPreference))
          || (typeof profile.laundryNeed === "string" && !laundryOptions.includes(profile.laundryNeed))
          || (typeof profile.petsTraveling === "string"
            && !["true", "false", "yes", "no", "1", "0"].includes(profile.petsTraveling.trim().toLowerCase()));
        setHasLegacyRvValues(
          hasUnsupportedValue(primary)
          || storedProfiles.some((profile: Record<string, unknown>) => hasUnsupportedValue(profile)),
        );
        setBudgetAmount(count(data.budgetMax));
        setBudgetPeriod(choice(data.budgetPeriod, budgetPeriodOptions, "Month"));
        setNotes(text(data.note));
      } catch (error) {
        console.error("[RVNB] Draft continuation failed", error);
        if (active) setDraftError(
          error && typeof error === "object" && "code" in error && error.code === "permission-denied"
            ? "This draft is unavailable or you are not authorized to edit it."
            : error instanceof Error ? error.message : "Could not load your draft."
        );
      } finally {
        if (active) setDraftLoading(false);
      }
    }
    loadDraft();
    return () => { active = false; };
  }, [requestId, authLoading, user, draftAttempt]);

  const notesCount = useMemo(() => notes.length, [notes]);

  const showWorkFields =
    requestType === "Work Stay" || requestType === "Employer / Team Housing";
  const showEmployerFields = requestType === "Employer / Team Housing";

  function handleToggleMoreThanOneRv(checked: boolean) {
    rvStructureTouched.current = true;
    setMoreThanOneRv(checked);

    if (checked && additionalRvs.length === 0) {
      setAdditionalRvs([createAdditionalRv(1)]);
    }

    if (!checked) {
      setAdditionalRvs([]);
    }
  }

  function addAnotherRv() {
    rvStructureTouched.current = true;
    setAdditionalRvs((prev) => prev.length >= 10
      ? prev
      : [...prev, createAdditionalRv(prev.length + 1)]);
  }

  function removeAdditionalRv(id: string) {
    rvStructureTouched.current = true;
    setAdditionalRvs((prev) => prev.filter((rv) => rv.id !== id));
  }

  function updateAdditionalRv<K extends keyof AdditionalRv>(
    id: string,
    field: K,
    value: AdditionalRv[K]
  ) {
    const touched = additionalRvTouched.current.get(id) ?? new Set<string>();
    touched.add(String(field));
    additionalRvTouched.current.set(id, touched);
    setAdditionalRvs((prev) =>
      prev.map((rv) => (rv.id === id ? { ...rv, [field]: value } : rv))
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (requestSaving || draftLoading || draftError) return;
    setRequestMsg("");
    setFieldErrors({});

    const cleanLocation = locationText.trim();
    const cleanState = normalizeState(stateCode);
    const cleanEmployer = employerName.trim();
    const cleanTeamName = (showEmployerFields ? employerProjectName : workGroupName).trim();
    const cleanTeamLocation = (showEmployerFields ? employerJobsiteArea : workLocation).trim();
    const cleanRepresentativeRole = representativeRole.trim();
    const cleanBudget = Math.max(0, Number(budgetAmount) || 0);
    const cleanNotes = notes.trim();
    const validationErrors = validateRequestDraftInputs({
      locationText,
      stateCode: cleanState,
      arrivalDate,
      departureDate,
      employerName: cleanEmployer,
      teamName: cleanTeamName,
      teamLocation: cleanTeamLocation,
      representativeRole: cleanRepresentativeRole,
      notes: cleanNotes,
      workersCount,
      rigsCount,
      spotsNeeded,
      budgetMax: cleanBudget,
      showWorkFields,
      showEmployerFields,
    });

    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setRequestMsg("Please correct the highlighted fields before continuing.");
      const firstInvalidField = Object.keys(validationErrors)[0];
      const field = fieldRefs.current[firstInvalidField]
        ?? (firstInvalidField === "requestCounts"
          ? document.querySelector<HTMLElement>('[aria-label="Workers count"]')
          : null);
      field?.focus();
      return;
    }

    if (authLoading) {
      setRequestMsg("Please wait while we check your login status.");
      return;
    }

    if (!user) {
      setRequestMsg("Please sign in before starting a request.");
      router.push(`/login?next=${encodeURIComponent(requestId ? `/request-spot?requestId=${requestId}` : "/request-spot")}`);
      return;
    }

    const primaryRvValues = {
      rigType,
      rigLength,
      hookupsPreference,
      pullThroughPreference,
      laundryNeed,
      petsTraveling,
    };
    const primaryRv = mergeUneditedRvProfile(
      originalDraft.current?.primaryRv,
      primaryRvValues,
      primaryRvTouched.current,
    );

    const filteredAdditionalRvs = moreThanOneRv ? additionalRvs : [];
    const additionalRvProfiles = filteredAdditionalRvs.map((profile) => ({
      id: profile.id,
      profile: mergeUneditedRvProfile(
        additionalRvOriginal.current.get(profile.id),
        {
          rigType: profile.rigType,
          rigLength: profile.rigLength,
          hookupsPreference: profile.hookupsPreference,
          pullThroughPreference: profile.pullThroughPreference,
          laundryNeed: profile.laundryNeed,
          petsTraveling: profile.petsTraveling,
        },
        additionalRvTouched.current.get(profile.id) ?? new Set<string>(),
      ),
    }));
    const rvWasEdited = primaryRvTouched.current.size > 0
      || rvStructureTouched.current
      || filteredAdditionalRvs.some((profile) => (additionalRvTouched.current.get(profile.id)?.size ?? 0) > 0);
    const existingRvDetails = originalDraft.current?.rvDetails;
    const rvDetails = !rvWasEdited && typeof existingRvDetails === "string"
      ? existingRvDetails
      : filteredAdditionalRvs.length > 0
        ? buildAllRvSummary(
          {
            rigType: readDraftText(primaryRv.rigType),
            rigLength: readDraftText(primaryRv.rigLength),
            hookupsPreference: readDraftText(primaryRv.hookupsPreference),
          },
          additionalRvProfiles.map(({ profile }) => ({
            id: "",
            rigType: readDraftText(profile.rigType),
            rigLength: readDraftText(profile.rigLength),
            hookupsPreference: readDraftText(profile.hookupsPreference),
            pullThroughPreference: readDraftText(profile.pullThroughPreference),
            laundryNeed: readDraftText(profile.laundryNeed),
            petsTraveling: profile.petsTraveling === true,
          })),
        )
        : buildPrimaryRvSummary(
          readDraftText(primaryRv.rigType),
          readDraftText(primaryRv.rigLength),
          readDraftText(primaryRv.hookupsPreference),
        );
    const originalHookupsNeeded = originalDraft.current?.hookupsNeeded;
    const hookupsNeeded = !primaryRvTouched.current.has("hookupsPreference")
      && typeof originalHookupsNeeded === "string"
      ? originalHookupsNeeded
      : toLegacyHookups(hookupsPreference);

    setRequestSaving(true);

    try {
      const draftFields = {
        requesterId: user.uid,
        publicVersion: 2,
        status: "draft",
        isFinalized: false,

        requestType,

        locationText: cleanLocation,
        city: typeof originalDraft.current?.city === "string"
          && originalDraft.current.city.trim()
          && locationText.trim() === originalLocationInput.current
          ? originalDraft.current.city
          : cleanLocation,
        state: cleanState,
        startDate: arrivalDate || "",
        endDate: departureDate || "",
        flexibleDates,

        employerName: cleanEmployer,
        teamName: cleanTeamName,
        teamLocation: cleanTeamLocation,
        representativeRole: cleanRepresentativeRole,
        workersCount: Number(workersCount) || 0,
        rigsCount: Number(rigsCount) || 0,
        spotsNeeded: Number(spotsNeeded) || 0,
        separateSpotsNeeded: separateSpotsNeeded === "Yes",
        singleCoordinator: singleCoordinator === "Yes",
        stayDurationType,

        primaryRv,
        moreThanOneRv,
        hookupsNeeded,
        budgetMax: cleanBudget,
        budgetPeriod,

        rvDetails,
        additionalRvs: additionalRvProfiles.map(({ profile }) => profile),
        note: cleanNotes,

      };
      let id = savedRequestId.current;
      if (!id) id = doc(collection(db, "spotRequests")).id;
      await saveSpotRequestDraft(id, draftFields);
      savedRequestId.current = id;

      await saveAdditionalRvProfiles(id, user.uid, additionalRvProfiles);

      setRequestMsg("Draft saved. Continue to the next step to add follow-up details.");
      router.push(`/request-spot/details?requestId=${encodeURIComponent(id)}`);

      setRequestType("Personal Travel");
      setLocationText("");
      setStateCode("");
      setArrivalDate("");
      setDepartureDate("");
      setFlexibleDates(true);

      setEmployerName("");
      setWorkGroupName("");
      setWorkLocation("");
      setEmployerProjectName("");
      setEmployerJobsiteArea("");
      setRepresentativeRole("");
      setWorkersCount("4");
      setRigsCount("3");
      setSpotsNeeded("3");
      setSeparateSpotsNeeded("Yes");
      setSingleCoordinator("Yes");
      setStayDurationType("Long-term");

      setRigType("5th Wheel");
      setRigLength("35");
      setHookupsPreference("50A + Sewer");
      setPullThroughPreference("Yes");
      setLaundryNeed("Preferred");
      setPetsTraveling(false);

      setMoreThanOneRv(false);
      setAdditionalRvs([]);

      setBudgetAmount("");
      setBudgetPeriod("Month");
      setNotes("");
    } catch (error) {
      console.error(error);
      setRequestMsg(error instanceof Error ? error.message : "Could not save request. Please try again.");
    } finally {
      setRequestSaving(false);
    }

    async function saveAdditionalRvProfiles(
      requestId: string,
      requesterId: string,
      profiles: Array<{ id: string; profile: Record<string, unknown> }>,
    ) {
      const profilesRef = collection(db, "spotRequests", requestId, "additionalRvs");
      const existing = await getDocs(profilesRef);
      const desiredIds = new Set(profiles.map((profile) => profile.id));
      const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      existing.docs.forEach((snapshot) => {
        if (!desiredIds.has(snapshot.id)) {
          operations.push((batch) => batch.delete(snapshot.ref));
        }
      });
      profiles.forEach((profile) => {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(profile.id)) {
          throw new Error("An RV profile has an invalid identifier. Please remove it and add it again.");
        }
        operations.push((batch) => batch.set(doc(profilesRef, profile.id), {
          requestId,
          requesterId,
          profile: profile.profile,
        }));
      });
      for (let start = 0; start < operations.length; start += 400) {
        const batch = writeBatch(db);
        operations.slice(start, start + 400).forEach((operation) => operation(batch));
        await batch.commit();
      }
    }
  }

  const requestTypeHelper =
    requestTypeHints[requestType];

  if (requestId && (draftLoading || draftError)) {
    return <main className={styles.page}><div className={styles.pageInner}><section className={styles.shell}>
      {draftLoading ? <p role="status">Loading your draft...</p> : <div role="alert"><h1>Draft unavailable</h1><p>{draftError}</p>
        <button type="button" onClick={() => setDraftAttempt((value) => value + 1)}>Retry draft</button>
        {!user && <p><Link href={`/login?next=${encodeURIComponent(`/request-spot?requestId=${requestId}`)}`}>Sign in</Link></p>}
      </div>}
      <p><Link href="/account/requests">My Requests</Link></p>
    </section></div></main>;
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageOverlay} />

      <div className={styles.pageInner}>
        <section className={styles.shell}>
          <div className={styles.topBar}>
            <div className={styles.ecosystemNav}>
              <Link href="/search" className={styles.topNavLink}>
                Search
              </Link>
              <Link href="/listings" className={styles.topNavLink}>
                Listings
              </Link>
              <Link href="/request-spot" className={styles.topNavLinkActive}>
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
            </div>

            <div className={styles.topActions}>
              <Link href="/search" className={styles.topLink}>
                ← Back to Search
              </Link>
              <Link href="/listings" className={styles.topLink}>
                Browse Listings →
              </Link>
            </div>
          </div>

          <header className={styles.hero}>
            <h1 className={styles.title}>Request a Road-Ready RV Spot</h1>
            <p className={styles.subtitle}>
              Tell RVNB where you need to stay, what your rig needs, and whether this is personal travel, a work stay, or team housing. Start with location and dates, then continue to the next step to refine follow-up details.
            </p>

            <div style={heroMetaRow}>
              <span style={heroMetaPill}>Traveler-first request</span>
              <span style={heroMetaPill}>Work stays and teams supported</span>
              <span style={heroMetaPill}>Next step: contact preferences</span>
            </div>
          </header>

          <form className={styles.formShell} onSubmit={handleSubmit}>
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Request Type</h2>
              </div>

              <p style={sectionNote}>
                Choose the request lane that best matches how you&apos;ll be
                traveling or coordinating this stay.
              </p>

              <div className={styles.segmentedControl}>
                {(
                  [
                    "Personal Travel",
                    "Work Stay",
                    "Employer / Team Housing",
                  ] as const
                ).map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={
                      requestType === type
                        ? styles.segmentButtonActive
                        : styles.segmentButton
                    }
                    onClick={() => setRequestType(type)}
                  >
                    <span className={styles.segmentTitle}>{type}</span>
                    <span className={styles.segmentDescription}>{requestTypeDescriptions[type]}</span>
                  </button>
                ))}
              </div>

              <p className={styles.helperText}>{requestTypeHelper}</p>
            </section>

            <div className={styles.divider} />

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Location & Dates</h2>
              </div>

              <p style={sectionNote}>
                Give us the core timing and area first. This becomes the
                starting point for RVNB matching and future request tracking.
              </p>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label className={styles.label}>City/Location (quick)</label>
                  <input
                    className={styles.input}
                    aria-label="City or location"
                    aria-invalid={Boolean(fieldErrors.locationText)}
                    aria-describedby={fieldErrors.locationText ? "locationText-error" : undefined}
                    ref={(element) => { fieldRefs.current.locationText = element; }}
                    value={locationText}
                    onChange={(e) => {
                      setLocationText(e.target.value);
                      setFieldErrors((current) => ({ ...current, locationText: "" }));
                    }}
                    placeholder="Pecos"
                    maxLength={80}
                  />
                  {fieldErrors.locationText && <p className={styles.fieldError} id="locationText-error">{fieldErrors.locationText}</p>}
                  <div className={styles.countRow}>{locationText.length}/80</div>
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>State</label>
                  <input
                    className={styles.input}
                    aria-label="State"
                    aria-invalid={Boolean(fieldErrors.stateCode)}
                    aria-describedby={fieldErrors.stateCode ? "stateCode-error" : undefined}
                    ref={(element) => { fieldRefs.current.stateCode = element; }}
                    value={stateCode}
                    onChange={(e) =>
                      setStateCode(e.target.value.toUpperCase())
                    }
                    placeholder="TX"
                    maxLength={2}
                  />
                  {fieldErrors.stateCode && <p className={styles.fieldError} id="stateCode-error">{fieldErrors.stateCode}</p>}
                  <div className={styles.countRow}>{stateCode.length}/2</div>
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Arrival date</label>
                  <input
                    className={styles.input}
                    type="date"
                    aria-label="Arrival date"
                    aria-invalid={Boolean(fieldErrors.arrivalDate)}
                    aria-describedby={fieldErrors.arrivalDate ? "arrivalDate-error" : undefined}
                    ref={(element) => { fieldRefs.current.arrivalDate = element; }}
                    value={arrivalDate}
                    onChange={(e) => {
                      setArrivalDate(e.target.value);
                      setFieldErrors((current) => ({ ...current, arrivalDate: "" }));
                    }}
                  />
                  {fieldErrors.arrivalDate && <p className={styles.fieldError} id="arrivalDate-error">{fieldErrors.arrivalDate}</p>}
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Departure date</label>
                  <input
                    className={styles.input}
                    type="date"
                    aria-label="Departure date"
                    aria-invalid={Boolean(fieldErrors.departureDate)}
                    aria-describedby={fieldErrors.departureDate ? "departureDate-error" : undefined}
                    ref={(element) => { fieldRefs.current.departureDate = element; }}
                    value={departureDate}
                    onChange={(e) => {
                      setDepartureDate(e.target.value);
                      setFieldErrors((current) => ({ ...current, departureDate: "" }));
                    }}
                  />
                  {fieldErrors.departureDate && <p className={styles.fieldError} id="departureDate-error">{fieldErrors.departureDate}</p>}
                </div>
              </div>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={flexibleDates}
                  onChange={(e) => setFlexibleDates(e.target.checked)}
                />
                <span>Dates flexible</span>
              </label>
            </section>

            {showWorkFields && (
              <>
                <div className={styles.divider} />

                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>
                      {showEmployerFields ? "Employer / Team Housing Details" : "Work Stay Details"}
                    </h2>
                  </div>

                  <p style={sectionNote}>
                    {showEmployerFields
                      ? "For company representatives coordinating RV housing for a crew. These details help RVNB understand the group and jobsite context without promising company billing, contracts, or guaranteed placement."
                      : "For a worker arranging RV spots for themselves and a few coworkers coming into town for a job. Keep it practical: headcount, RV count, jobsite area, and whether separate spots are needed."}
                  </p>

                  {showEmployerFields ? (
                    <div className={styles.gridThree}>
                      <div className={styles.field}>
                        <label className={styles.label}>Company / Employer Name</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.employerName)}
                          aria-describedby={fieldErrors.employerName ? "employerName-error" : undefined}
                          ref={(element) => { fieldRefs.current.employerName = element; }}
                          value={employerName}
                          onChange={(e) => {
                            setEmployerName(e.target.value);
                            setFieldErrors((current) => ({ ...current, employerName: "" }));
                          }}
                          placeholder="Company name"
                          maxLength={100}
                        />
                        {fieldErrors.employerName && <p className={styles.fieldError} id="employerName-error">{fieldErrors.employerName}</p>}
                        <div className={styles.countRow}>{employerName.length}/100</div>
                      </div>

                      <div className={styles.field}>
                        <label className={styles.label}>Your Role</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.representativeRole)}
                          aria-describedby={fieldErrors.representativeRole ? "representativeRole-error" : undefined}
                          ref={(element) => { fieldRefs.current.representativeRole = element; }}
                          value={representativeRole}
                          onChange={(e) => {
                            setRepresentativeRole(e.target.value);
                            setFieldErrors((current) => ({ ...current, representativeRole: "" }));
                          }}
                          placeholder="HR, operations, crew lead..."
                          maxLength={80}
                        />
                        {fieldErrors.representativeRole && <p className={styles.fieldError} id="representativeRole-error">{fieldErrors.representativeRole}</p>}
                        <div className={styles.countRow}>{representativeRole.length}/80</div>
                      </div>

                      <div className={styles.field}>
                        <label className={styles.label}>Crew / Project Name</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.teamName)}
                          aria-describedby={fieldErrors.teamName ? "teamName-error" : undefined}
                          ref={(element) => { fieldRefs.current.teamName = element; }}
                          value={employerProjectName}
                          onChange={(e) => {
                            setEmployerProjectName(e.target.value);
                            setFieldErrors((current) => ({ ...current, teamName: "" }));
                          }}
                          placeholder="Optional project or crew name"
                          maxLength={100}
                        />
                        {fieldErrors.teamName && <p className={styles.fieldError} id="teamName-error">{fieldErrors.teamName}</p>}
                        <div className={styles.countRow}>{employerProjectName.length}/100</div>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.gridTwo}>
                      <div className={styles.field}>
                        <label className={styles.label}>Coworker / Crew Label</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.teamName)}
                          aria-describedby={fieldErrors.teamName ? "teamName-error" : undefined}
                          ref={(element) => { fieldRefs.current.teamName = element; }}
                          value={workGroupName}
                          onChange={(e) => {
                            setWorkGroupName(e.target.value);
                            setFieldErrors((current) => ({ ...current, teamName: "" }));
                          }}
                          placeholder="Optional: West Crew A"
                          maxLength={100}
                        />
                        {fieldErrors.teamName && <p className={styles.fieldError} id="teamName-error">{fieldErrors.teamName}</p>}
                        <div className={styles.countRow}>{workGroupName.length}/100</div>
                      </div>

                      <div className={styles.field}>
                        <label className={styles.label}>Work Location / Jobsite Area</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.teamLocation)}
                          aria-describedby={fieldErrors.teamLocation ? "teamLocation-error" : undefined}
                          ref={(element) => { fieldRefs.current.teamLocation = element; }}
                          value={workLocation}
                          onChange={(e) => {
                            setWorkLocation(e.target.value);
                            setFieldErrors((current) => ({ ...current, teamLocation: "" }));
                          }}
                          placeholder="Jobsite, refinery, project area..."
                          maxLength={120}
                        />
                        {fieldErrors.teamLocation && <p className={styles.fieldError} id="teamLocation-error">{fieldErrors.teamLocation}</p>}
                        <div className={styles.countRow}>{workLocation.length}/120</div>
                      </div>
                    </div>
                  )}

                  {showEmployerFields ? (
                    <div className={styles.gridTwo}>
                      <div className={styles.field}>
                        <label className={styles.label}>Jobsite Area</label>
                        <input
                          className={styles.input}
                          aria-invalid={Boolean(fieldErrors.teamLocation)}
                          aria-describedby={fieldErrors.teamLocation ? "teamLocation-error" : undefined}
                          ref={(element) => { fieldRefs.current.teamLocation = element; }}
                          value={employerJobsiteArea}
                          onChange={(e) => {
                            setEmployerJobsiteArea(e.target.value);
                            setFieldErrors((current) => ({ ...current, teamLocation: "" }));
                          }}
                          placeholder="City, facility, project area..."
                          maxLength={120}
                        />
                        {fieldErrors.teamLocation && <p className={styles.fieldError} id="teamLocation-error">{fieldErrors.teamLocation}</p>}
                        <div className={styles.countRow}>{employerJobsiteArea.length}/120</div>
                      </div>

                      <div className={styles.field}>
                        <label className={styles.label}>One person coordinating?</label>
                        <SelectMenu
                          ariaLabel="One person coordinating"
                          value={singleCoordinator}
                          options={yesNoOptions}
                          onChange={setSingleCoordinator}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className={styles.gridThree}>
                    <div className={styles.field}>
                      <label className={styles.label}>{showEmployerFields ? "Expected Crew Count" : "Workers Coming"}</label>
                      <SelectMenu
                        ariaLabel="Workers count"
                        value={workersCount}
                        options={["1", "2", "3", "4", "5", "6", "8", "10+"]}
                        onChange={setWorkersCount}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>{showEmployerFields ? "Expected RV Count" : "RVs Coming"}</label>
                      <SelectMenu
                        ariaLabel="Rigs count"
                        value={rigsCount}
                        options={["1", "2", "3", "4", "5", "6", "8+"]}
                        onChange={setRigsCount}
                        formatOption={(value) => `${value} RVs`}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Separate spots needed?</label>
                      <SelectMenu
                        ariaLabel="Separate spots needed"
                        value={separateSpotsNeeded}
                        options={yesNoOptions}
                        onChange={setSeparateSpotsNeeded}
                      />
                    </div>
                  </div>

                  <div className={styles.gridTwo}>
                    <div className={styles.field}>
                      <label className={styles.label}>Approximate RV spots needed</label>
                      <SelectMenu
                        ariaLabel="Spots needed"
                        value={spotsNeeded}
                        options={["1", "2", "3", "4", "5", "6", "8+"]}
                        onChange={setSpotsNeeded}
                        formatOption={(value) => `${value} spots`}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>Stay length expectation</label>
                      <div className={styles.durationRow}>
                        <button
                          type="button"
                          className={
                            stayDurationType === "Short-term"
                              ? styles.durationButtonActive
                              : styles.durationButton
                          }
                          onClick={() => setStayDurationType("Short-term")}
                        >
                          Short-term
                        </button>
                        <button
                          type="button"
                          className={
                            stayDurationType === "Long-term"
                              ? styles.durationButtonActive
                              : styles.durationButton
                          }
                          onClick={() => setStayDurationType("Long-term")}
                        >
                          Long-term
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </>
            )}

            <div className={styles.divider} />

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>RV/Stay Needs</h2>
              </div>

              <p style={sectionNote}>
                Start with the primary RV, then add more if this request
                involves multiple rigs, trailers, or team units.
              </p>
              {hasLegacyRvValues && (
                <p role="status" style={sectionNote}>
                  Some saved RV preferences are not in the standard choices. They are shown in the menus and will be preserved unless you change them.
                </p>
              )}

              <div className={styles.subsectionLabel}>Primary RV</div>

              <div className={styles.gridThree}>
                <div className={styles.field}>
                  <label className={styles.label}>RV type</label>
                  <SelectMenu
                    ariaLabel="RV type"
                    value={rigType}
                    options={optionsWithStoredValue(rigTypeOptions, rigType)}
                    onChange={(value) => {
                      primaryRvTouched.current.add("rigType");
                      setRigType(value);
                    }}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Rig length</label>
                  <SelectMenu
                    ariaLabel="Rig length"
                    value={rigLength}
                    options={optionsWithStoredValue(rigLengthOptions, rigLength)}
                    onChange={(value) => {
                      primaryRvTouched.current.add("rigLength");
                      setRigLength(value);
                    }}
                    formatOption={(value) => `${value} ft.`}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Hookups</label>
                  <SelectMenu
                    ariaLabel="Hookups"
                    value={hookupsPreference}
                    options={optionsWithStoredValue(hookupsOptions, hookupsPreference)}
                    onChange={(value) => {
                      primaryRvTouched.current.add("hookupsPreference");
                      setHookupsPreference(value);
                    }}
                  />
                </div>
              </div>

              <div className={styles.gridThree}>
                {!showWorkFields ? (
                  <div className={styles.field}>
                    <label className={styles.label}>Duration</label>
                    <div className={styles.durationRow}>
                      <button
                        type="button"
                        className={
                          stayDurationType === "Short-term"
                            ? styles.durationButtonActive
                            : styles.durationButton
                        }
                        onClick={() => setStayDurationType("Short-term")}
                      >
                        Short-term
                      </button>
                      <button
                        type="button"
                        className={
                          stayDurationType === "Long-term"
                            ? styles.durationButtonActive
                            : styles.durationButton
                        }
                        onClick={() => setStayDurationType("Long-term")}
                      >
                        Long-term
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className={styles.field}>
                  <label className={styles.label}>Pull-through</label>
                  <SelectMenu
                    ariaLabel="Pull-through"
                    value={pullThroughPreference}
                    options={optionsWithStoredValue(pullThroughOptions, pullThroughPreference)}
                    onChange={(value) => {
                      primaryRvTouched.current.add("pullThroughPreference");
                      setPullThroughPreference(value);
                    }}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Laundry Area</label>
                  <SelectMenu
                    ariaLabel="Laundry area"
                    value={laundryNeed}
                    options={optionsWithStoredValue(laundryOptions, laundryNeed)}
                    onChange={(value) => {
                      primaryRvTouched.current.add("laundryNeed");
                      setLaundryNeed(value);
                    }}
                  />
                </div>
              </div>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={petsTraveling}
                  onChange={(e) => {
                    primaryRvTouched.current.add("petsTraveling");
                    setPetsTraveling(e.target.checked);
                  }}
                />
                <span>Pets traveling</span>
              </label>

              <div className={styles.multiRvToggleWrap}>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={moreThanOneRv}
                    onChange={(e) => handleToggleMoreThanOneRv(e.target.checked)}
                  />
                  <span>More than 1 RV</span>
                </label>
              </div>

              {moreThanOneRv && (
                <div className={styles.additionalRvsWrap}>
                  <div className={styles.additionalRvsHeader}>
                    <div className={styles.subsectionLabel}>Additional RVs</div>
                    <button
                      type="button"
                      className={styles.addAnotherButton}
                      onClick={addAnotherRv}
                      disabled={additionalRvs.length >= 10}
                    >
                      {additionalRvs.length >= 10 ? "10 additional RV maximum reached" : "+ Add another RV"}
                    </button>
                  </div>

                  <div className={styles.additionalRvsList}>
                    {additionalRvs.map((rv, index) => (
                      <div key={rv.id} className={styles.additionalRvCard}>
                        <div className={styles.additionalRvTop}>
                          <div className={styles.additionalRvTitle}>
                            Additional RV {index + 1}
                          </div>

                          <button
                            type="button"
                            className={styles.removeRvButton}
                            onClick={() => removeAdditionalRv(rv.id)}
                          >
                            Remove
                          </button>
                        </div>

                        <div className={styles.gridThree}>
                          <div className={styles.field}>
                            <label className={styles.label}>RV type</label>
                            <SelectMenu
                              ariaLabel={`Additional RV ${index + 1} type`}
                              value={rv.rigType}
                              options={optionsWithStoredValue(rigTypeOptions, rv.rigType)}
                              onChange={(value) => updateAdditionalRv(rv.id, "rigType", value)}
                            />
                          </div>

                          <div className={styles.field}>
                            <label className={styles.label}>Rig length</label>
                            <SelectMenu
                              ariaLabel={`Additional RV ${index + 1} rig length`}
                              value={rv.rigLength}
                              options={optionsWithStoredValue(rigLengthOptions, rv.rigLength)}
                              onChange={(value) => updateAdditionalRv(rv.id, "rigLength", value)}
                              formatOption={(value) => `${value} ft.`}
                            />
                          </div>

                          <div className={styles.field}>
                            <label className={styles.label}>Hookups</label>
                            <SelectMenu
                              ariaLabel={`Additional RV ${index + 1} hookups`}
                              value={rv.hookupsPreference}
                              options={optionsWithStoredValue(hookupsOptions, rv.hookupsPreference)}
                              onChange={(value) => updateAdditionalRv(rv.id, "hookupsPreference", value)}
                            />
                          </div>
                        </div>

                        <div className={styles.gridThree}>
                          <div className={styles.field}>
                            <label className={styles.label}>Pull-through</label>
                            <SelectMenu
                              ariaLabel={`Additional RV ${index + 1} pull-through`}
                              value={rv.pullThroughPreference}
                              options={optionsWithStoredValue(pullThroughOptions, rv.pullThroughPreference)}
                              onChange={(value) => updateAdditionalRv(rv.id, "pullThroughPreference", value)}
                            />
                          </div>

                          <div className={styles.field}>
                            <label className={styles.label}>Laundry Area</label>
                            <SelectMenu
                              ariaLabel={`Additional RV ${index + 1} laundry area`}
                              value={rv.laundryNeed}
                              options={optionsWithStoredValue(laundryOptions, rv.laundryNeed)}
                              onChange={(value) => updateAdditionalRv(rv.id, "laundryNeed", value)}
                            />
                          </div>

                          <div className={styles.field}>
                            <label className={styles.label}>Pets traveling</label>
                            <label className={styles.checkRowCard}>
                              <input
                                type="checkbox"
                                checked={rv.petsTraveling}
                                onChange={(e) =>
                                  updateAdditionalRv(
                                    rv.id,
                                    "petsTraveling",
                                    e.target.checked
                                  )
                                }
                              />
                              <span>Include pets for this RV</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <div className={styles.divider} />

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Budget</h2>
              </div>

              <p style={sectionNote}>
                Set the budget lane that best fits this stay so RVNB has a
                better starting point when this request moves into matching.
              </p>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label className={styles.label}>Budget amount</label>
                  <input
                    className={styles.input}
                    type="number"
                    min={0}
                    max={100000}
                    aria-label="Budget amount"
                    value={budgetAmount}
                    onChange={(e) => setBudgetAmount(e.target.value)}
                    placeholder="4000"
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label}>Budget period</label>
                  <SelectMenu
                    ariaLabel="Budget period"
                    value={budgetPeriod}
                    options={budgetPeriodOptions}
                    onChange={setBudgetPeriod}
                    formatOption={(value) => `/ ${value}`}
                  />
                </div>
              </div>
            </section>

            <div className={styles.divider} />

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Additional Notes</h2>
              </div>

              <p style={sectionNote}>
                Use this area for access needs, jobsite context, timing notes,
                special requests, or anything that helps RVNB understand your
                stay more clearly.
              </p>

              <div className={styles.field}>
                <textarea
                  className={styles.textarea}
                  aria-label="Additional notes"
                  aria-invalid={Boolean(fieldErrors.notes)}
                  aria-describedby={fieldErrors.notes ? "notes-error" : undefined}
                  ref={(element) => { fieldRefs.current.notes = element; }}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setFieldErrors((current) => ({ ...current, notes: "" }));
                  }}
                  placeholder="Describe any specific requirements, jobsite details, access needs, or preferences."
                  maxLength={500}
                />
                {fieldErrors.notes && <p className={styles.fieldError} id="notes-error">{fieldErrors.notes}</p>}
              </div>

              <div className={styles.countRow}>{notesCount}/500</div>
            </section>

            {requestMsg ? <div style={statusBox} role="status">{requestMsg}</div> : null}

            <div className={styles.submitWrap}>
              <button
                type="submit"
                className={styles.submitButton}
                disabled={requestSaving || draftLoading || Boolean(draftError)}
                style={{ opacity: requestSaving ? 0.75 : 1 }}
              >
                {requestSaving ? "Saving..." : "Continue Request"}
              </button>

              <p className={styles.submitNote}>
                After continuing, you&apos;ll go to the next step to confirm follow-up details and finalize the request profile. This does not guarantee a match yet; it gives RVNB the information needed to support matching and host response workflows.
              </p>
            </div>
          </form>

          <section className={styles.offerSpaceSection}>
            <div className={styles.offerSpaceCard}>
              <div className={styles.offerSpaceContent}>
                <div className={styles.offerSpaceTextWrap}>
                  <p style={introEyebrow}>For hosts</p>
                  <h4 className={styles.offerSpaceTitle}>Have space near traveler demand?</h4>
                  <p className={styles.offerSpaceText}>
                    If you have RV-friendly space near job sites, travel corridors, or high-demand areas, you can respond from the host side without interrupting this traveler request form.
                  </p>
                </div>

                <Link href="/request-spot/respond" className={styles.offerSpaceBtn}>
                  Offer Space →
                </Link>
              </div>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

function RequestSpotRoute() {
  const params = useSearchParams();
  const { user } = useAuth();
  const requestId = params.get("requestId")?.trim() || "";
  return <RequestSpotContent key={`${user?.uid || "anonymous"}:${requestId}`} requestId={requestId} />;
}

export default function RequestSpotPage() {
  return <Suspense fallback={<p role="status">Loading request form...</p>}><RequestSpotRoute /></Suspense>;
}