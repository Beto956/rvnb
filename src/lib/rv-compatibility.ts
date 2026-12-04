export const RV_TYPES = [
  "Class A",
  "Class B",
  "Class C",
  "Travel trailer",
  "5th wheel",
  "Toy hauler",
  "Pop-up",
  "Truck camper",
  "Other",
] as const;

export type RvCompatibility = {
  rvTypesAllowed: string[];
  maxHeightFt: number | null;
  maxWidthFt: number | null;
  entranceClearanceFt: number | null;
  roadSurface: "paved" | "gravel" | "dirt" | "mixed" | "unknown";
  siteAccess: "pull_through" | "back_in" | "both" | "unknown";
  stepFreeEntrance: "available" | "unavailable" | "unknown";
  additionalParkingSpaces: number | null;
  accessInstructions: string;
  turningLimitations: string;
  restrictions: string;
};

export type RvCompatibilityRequirements = {
  rvType?: string;
  minHeightFt?: number;
  minWidthFt?: number;
  minEntranceClearanceFt?: number;
  roadSurface?: RvCompatibility["roadSurface"] | "Any";
  siteAccess?: RvCompatibility["siteAccess"] | "Any";
  additionalParkingSpaces?: number;
};

export const EMPTY_RV_COMPATIBILITY: RvCompatibility = {
  rvTypesAllowed: [],
  maxHeightFt: null,
  maxWidthFt: null,
  entranceClearanceFt: null,
  roadSurface: "unknown",
  siteAccess: "unknown",
  stepFreeEntrance: "unknown",
  additionalParkingSpaces: null,
  accessInstructions: "",
  turningLimitations: "",
  restrictions: "",
};

function isOptionalDimension(value: unknown, min: number, max: number): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= min && value <= max);
}

export function normalizeRvCompatibility(value: unknown): RvCompatibility {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...EMPTY_RV_COMPATIBILITY };
  const data = value as Record<string, unknown>;
  return {
    rvTypesAllowed: Array.isArray(data.rvTypesAllowed)
      ? data.rvTypesAllowed.filter((item): item is string => RV_TYPES.includes(item as typeof RV_TYPES[number]))
      : [],
    maxHeightFt: isOptionalDimension(data.maxHeightFt, 6, 30) ? data.maxHeightFt : null,
    maxWidthFt: isOptionalDimension(data.maxWidthFt, 6, 15) ? data.maxWidthFt : null,
    entranceClearanceFt: isOptionalDimension(data.entranceClearanceFt, 6, 30) ? data.entranceClearanceFt : null,
    roadSurface: ["paved", "gravel", "dirt", "mixed", "unknown"].includes(String(data.roadSurface))
      ? data.roadSurface as RvCompatibility["roadSurface"] : "unknown",
    siteAccess: ["pull_through", "back_in", "both", "unknown"].includes(String(data.siteAccess))
      ? data.siteAccess as RvCompatibility["siteAccess"] : "unknown",
    stepFreeEntrance: ["available", "unavailable", "unknown"].includes(String(data.stepFreeEntrance))
      ? data.stepFreeEntrance as RvCompatibility["stepFreeEntrance"] : "unknown",
    additionalParkingSpaces: Number.isInteger(data.additionalParkingSpaces)
      && Number(data.additionalParkingSpaces) >= 0
      && Number(data.additionalParkingSpaces) <= 50
      ? Number(data.additionalParkingSpaces) : null,
    accessInstructions: "",
    turningLimitations: typeof data.turningLimitations === "string" ? data.turningLimitations.slice(0, 500) : "",
    restrictions: typeof data.restrictions === "string" ? data.restrictions.slice(0, 500) : "",
  };
}

export function matchesRvCompatibility(value: unknown, requirements: RvCompatibilityRequirements): boolean {
  const compatibility = normalizeRvCompatibility(value);
  if (requirements.rvType && compatibility.rvTypesAllowed.length > 0
    && !compatibility.rvTypesAllowed.includes(requirements.rvType)) return false;
  if (requirements.minHeightFt && compatibility.maxHeightFt !== null
    && compatibility.maxHeightFt < requirements.minHeightFt) return false;
  if (requirements.minWidthFt && compatibility.maxWidthFt !== null
    && compatibility.maxWidthFt < requirements.minWidthFt) return false;
  if (requirements.minEntranceClearanceFt && compatibility.entranceClearanceFt !== null
    && compatibility.entranceClearanceFt < requirements.minEntranceClearanceFt) return false;
  if (requirements.roadSurface && requirements.roadSurface !== "Any"
    && (requirements.roadSurface === "unknown"
      ? compatibility.roadSurface !== "unknown"
      : compatibility.roadSurface !== "unknown" && compatibility.roadSurface !== requirements.roadSurface)) return false;
  if (requirements.siteAccess && requirements.siteAccess !== "Any"
    && (requirements.siteAccess === "unknown"
      ? compatibility.siteAccess !== "unknown"
      : compatibility.siteAccess !== "unknown" && compatibility.siteAccess !== "both"
        && compatibility.siteAccess !== requirements.siteAccess)) return false;
  if (requirements.additionalParkingSpaces && compatibility.additionalParkingSpaces !== null
    && compatibility.additionalParkingSpaces < requirements.additionalParkingSpaces) return false;
  return true;
}

export function validateRvCompatibility(value: RvCompatibility): string | null {
  if (!Array.isArray(value.rvTypesAllowed) || value.rvTypesAllowed.length > RV_TYPES.length
    || value.rvTypesAllowed.some((type) => !RV_TYPES.includes(type as typeof RV_TYPES[number]))
    || new Set(value.rvTypesAllowed).size !== value.rvTypesAllowed.length) {
    return "Choose valid RV types or leave the list empty until confirmed.";
  }
  if (!isOptionalDimension(value.maxHeightFt, 6, 30)
    || !isOptionalDimension(value.maxWidthFt, 6, 15)
    || !isOptionalDimension(value.entranceClearanceFt, 6, 30)) {
    return "RV height and width must be within 6–30 ft and entrance clearance within 6–30 ft.";
  }
  if (!["paved", "gravel", "dirt", "mixed", "unknown"].includes(value.roadSurface)
    || !["pull_through", "back_in", "both", "unknown"].includes(value.siteAccess)
    || !["available", "unavailable", "unknown"].includes(value.stepFreeEntrance)) {
    return "Choose valid road-surface, site-access, and accessibility options.";
  }
  if (value.additionalParkingSpaces !== null
    && (!Number.isInteger(value.additionalParkingSpaces) || value.additionalParkingSpaces < 0 || value.additionalParkingSpaces > 50)) {
    return "Additional vehicle parking must be a whole number from 0 to 50.";
  }
  if (value.accessInstructions.trim().length > 0) {
    return "Private arrival instructions must not be stored on public listings.";
  }
  if (value.turningLimitations.length > 500
    || value.restrictions.length > 500) {
    return "Turning limitations and restrictions must be 500 characters or fewer.";
  }
  return null;
}
