const RV_PROFILE_FIELDS = [
  "rigType",
  "rigLength",
  "hookupsPreference",
  "pullThroughPreference",
  "laundryNeed",
  "petsTraveling",
] as const;

export function validateRequestDraftInputs(input: {
  locationText: string;
  stateCode: string;
  arrivalDate: string;
  departureDate: string;
  employerName: string;
  teamName: string;
  teamLocation: string;
  representativeRole: string;
  notes: string;
  workersCount: string;
  rigsCount: string;
  spotsNeeded: string;
  showWorkFields: boolean;
  showEmployerFields: boolean;
  budgetMax?: number;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const location = input.locationText.trim();
  const employerName = input.employerName.trim();
  const teamName = input.teamName.trim();
  const teamLocation = input.teamLocation.trim();
  const representativeRole = input.representativeRole.trim();
  const notes = input.notes.trim();

  if (!location) errors.locationText = "Enter a city or location.";
  else if (location.length > 80) errors.locationText = "Location must be 80 characters or fewer.";
  if (!/^[A-Za-z]{2}$/.test(input.stateCode.trim())) errors.stateCode = "Enter a valid 2-letter state.";
  if (input.arrivalDate && !isValidDate(input.arrivalDate)) {
    errors.arrivalDate = "Enter a valid arrival date.";
  }
  if (input.departureDate && !isValidDate(input.departureDate)) {
    errors.departureDate = "Enter a valid departure date.";
  } else if (input.arrivalDate && input.departureDate
    && new Date(`${input.departureDate}T00:00:00Z`) <= new Date(`${input.arrivalDate}T00:00:00Z`)) {
    errors.departureDate = "Departure must be after arrival.";
  }
  if (input.showEmployerFields && !employerName) errors.employerName = "Enter the company or employer name.";
  if (employerName.length > 100) errors.employerName = "Employer name must be 100 characters or fewer.";
  if (teamName.length > 100) errors.teamName = "Team or project name must be 100 characters or fewer.";
  if (input.showWorkFields && !teamLocation) errors.teamLocation = "Enter the work location or jobsite area.";
  if (teamLocation.length > 120) errors.teamLocation = "Work location must be 120 characters or fewer.";
  if (input.showEmployerFields && !representativeRole) {
    errors.representativeRole = "Enter your representative or contact role.";
  }
  if (representativeRole.length > 80) {
    errors.representativeRole = "Representative role must be 80 characters or fewer.";
  }
  if (notes.length > 500) errors.notes = "Additional notes must be 500 characters or fewer.";

  const counts = [input.workersCount, input.rigsCount, input.spotsNeeded];
  if (!counts.every((value, index) => {
    if (value.trim() === "") return true;
    if (!/^\d+$/.test(value.trim())) return false;
    const count = Number(value);
    return index === 1 ? count >= 1 && count <= 11 : count >= 0 && count <= 100;
  })) {
    errors.requestCounts = "Workers and spaces are limited to 100; the primary RV plus up to 10 additional RVs may be listed.";
  }
  if (input.budgetMax !== undefined
    && (!Number.isFinite(input.budgetMax) || input.budgetMax < 0 || input.budgetMax > 100_000)) {
    errors.budgetMax = "The stay budget must not exceed USD $100,000.";
  }
  return errors;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function readDraftText(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

export function readDraftSelection(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

export function optionsWithStoredValue(options: readonly string[], value: string): string[] {
  return options.includes(value) ? [...options] : [value, ...options];
}

export function mergeUneditedRvProfile(
  original: unknown,
  current: Record<string, unknown>,
  touched: ReadonlySet<string>,
): Record<string, unknown> {
  const source = original && typeof original === "object" && !Array.isArray(original)
    ? original as Record<string, unknown>
    : {};
  const result = { ...current };
  for (const field of RV_PROFILE_FIELDS) {
    if (!touched.has(field) && Object.prototype.hasOwnProperty.call(source, field)) {
      result[field] = source[field];
    }
  }
  return result;
}
