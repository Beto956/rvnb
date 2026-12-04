function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function addMonthsClamped(date, months) {
  const monthIndex = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = daysInMonth(date.getUTCFullYear(), date.getUTCMonth());
  const targetLastDay = daysInMonth(year, month);
  const day = date.getUTCDate() === lastDay
    ? targetLastDay
    : Math.min(date.getUTCDate(), targetLastDay);
  return new Date(Date.UTC(year, month, day));
}

function fullMonthlyPeriods(checkIn, checkOut) {
  const start = validDate(checkIn);
  const end = validDate(checkOut);
  if (!start || !end || end <= start) return null;
  const maxPeriods = 120;
  for (let periods = 1; periods <= maxPeriods; periods += 1) {
    const expected = addMonthsClamped(start, periods);
    if (expected.getTime() === end.getTime()) return periods;
    if (expected > end) return null;
  }
  return null;
}

function safeAmount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

function moneyToCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000000) {
    return null;
  }
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 0.000001
    ? cents
    : null;
}

function centsToMoney(cents) {
  return Number.isSafeInteger(cents) ? cents / 100 : null;
}

function validatePricingDetails(pricing) {
  if (!pricing || typeof pricing !== "object" || Array.isArray(pricing)) {
    return "Complete the listing pricing details.";
  }
  const allowedKeys = new Set([
    "electricityMode",
    "includedElectricityKwh",
    "electricityRatePerKwh",
    "refundableDeposit",
    "cleaningFee",
    "mandatoryFee",
    "mandatoryFeeLabel",
    "petFee",
    "additionalVehicleFee",
  ]);
  if (Object.keys(pricing).length !== allowedKeys.size
    || Object.keys(pricing).some((key) => !allowedKeys.has(key))) {
    return "Pricing details contain missing or unsupported fields.";
  }
  if (!["included", "capped", "metered", "unconfirmed"].includes(pricing.electricityMode)) {
    return "Choose how electricity is billed.";
  }
  if (typeof pricing.includedElectricityKwh !== "number"
    || !Number.isFinite(pricing.includedElectricityKwh)
    || pricing.includedElectricityKwh < 0
    || pricing.includedElectricityKwh > 10000) {
    return "Included electricity must be from 0 to 10,000 kWh per night.";
  }
  for (const key of [
    "electricityRatePerKwh",
    "refundableDeposit",
    "cleaningFee",
    "mandatoryFee",
    "petFee",
    "additionalVehicleFee",
  ]) {
    if (moneyToCents(pricing[key]) === null) {
      return "Pricing amounts must be from 0 to 1,000,000 and use whole cents.";
    }
  }
  if (typeof pricing.mandatoryFeeLabel !== "string" || pricing.mandatoryFeeLabel.length > 80) {
    return "The other mandatory fee label must be 80 characters or fewer.";
  }
  if (pricing.mandatoryFee > 0 && !pricing.mandatoryFeeLabel.trim()) {
    return "Name the other mandatory fee or set its amount to zero.";
  }
  return null;
}

function normalizePricingDetails(value) {
  const pricing = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const fallback = {
    electricityMode: "unconfirmed",
    includedElectricityKwh: 0,
    electricityRatePerKwh: 0,
    refundableDeposit: 0,
    cleaningFee: 0,
    mandatoryFee: 0,
    mandatoryFeeLabel: "",
    petFee: 0,
    additionalVehicleFee: 0,
  };
  const normalized = { ...fallback, ...pricing };
  if (validatePricingDetails(normalized)) return fallback;
  return normalized;
}

function calculatePricingEstimate({
  price,
  pricingType,
  nights,
  checkIn,
  checkOut,
  pricing,
  petCount = 0,
  additionalVehicleCount = 0,
}) {
  const rateCents = moneyToCents(price);
  const validNights = Number.isSafeInteger(nights) && nights > 0 ? nights : 0;
  const details = pricing && typeof pricing === "object" ? pricing : {};
  const periods = pricingType === "Night"
    ? validNights > 0 ? validNights : null
    : pricingType === "Weekly"
      ? validNights > 0 && validNights % 7 === 0 ? validNights / 7 : null
      : pricingType === "Monthly"
        ? fullMonthlyPeriods(checkIn, checkOut)
        : null;
  const cleaningFeeCents = details.cleaningFee === undefined ? 0 : moneyToCents(details.cleaningFee);
  const mandatoryFeeCents = details.mandatoryFee === undefined ? 0 : moneyToCents(details.mandatoryFee);
  const refundableDepositCents = details.refundableDeposit === undefined
    ? 0 : moneyToCents(details.refundableDeposit);
  const petRateCents = details.petFee === undefined ? 0 : moneyToCents(details.petFee);
  const vehicleRateCents = details.additionalVehicleFee === undefined
    ? 0 : moneyToCents(details.additionalVehicleFee);
  const chargedPetCount = Number.isInteger(petCount) && petCount >= 0 ? petCount : 0;
  const chargedVehicleCount = Number.isInteger(additionalVehicleCount) && additionalVehicleCount >= 0
    ? additionalVehicleCount : 0;
  const petFeeCents = petRateCents === null ? null : petRateCents * chargedPetCount;
  const additionalVehicleFeeCents = vehicleRateCents === null
    ? null : vehicleRateCents * chargedVehicleCount;
  const electricityRateCents = details.electricityRatePerKwh === undefined
    ? 0 : moneyToCents(details.electricityRatePerKwh);
  const validFeeAmounts = [
    cleaningFeeCents,
    mandatoryFeeCents,
    refundableDepositCents,
    petFeeCents,
    additionalVehicleFeeCents,
    electricityRateCents,
  ].every(Number.isSafeInteger);
  const fixedFeesCents = validFeeAmounts
    ? cleaningFeeCents + mandatoryFeeCents + petFeeCents + additionalVehicleFeeCents
    : null;
  const baseRentCents = rateCents === null || periods === null
    ? null : rateCents * periods;
  const estimatedTotalCents = baseRentCents === null || fixedFeesCents === null
    ? null
    : baseRentCents + fixedFeesCents;
  const validEstimate = Number.isSafeInteger(baseRentCents)
    && Number.isSafeInteger(fixedFeesCents)
    && Number.isSafeInteger(estimatedTotalCents);
  const electricityMode = ["included", "capped", "metered", "unconfirmed"].includes(details.electricityMode)
    ? details.electricityMode
    : "unconfirmed";
  const variableElectricity = electricityMode !== "included";
  const includedElectricityKwh = safeAmount(details.includedElectricityKwh);

  return {
    baseRentCents: validEstimate ? baseRentCents : null,
    baseRent: validEstimate ? centsToMoney(baseRentCents) : null,
    periods,
    periodLabel: pricingType === "Night" ? "night" : pricingType === "Weekly" ? "week" : "month",
    fixedFeesCents: validFeeAmounts ? fixedFeesCents : null,
    cleaningFeeCents: validFeeAmounts ? cleaningFeeCents : null,
    cleaningFee: validFeeAmounts ? centsToMoney(cleaningFeeCents) : null,
    mandatoryFeeCents: validFeeAmounts ? mandatoryFeeCents : null,
    mandatoryFee: validFeeAmounts ? centsToMoney(mandatoryFeeCents) : null,
    mandatoryFeeLabel: typeof details.mandatoryFeeLabel === "string" ? details.mandatoryFeeLabel : "",
    petFeeCents: validFeeAmounts ? petFeeCents : null,
    petFee: validFeeAmounts ? centsToMoney(petFeeCents) : null,
    additionalVehicleFeeCents: validFeeAmounts ? additionalVehicleFeeCents : null,
    additionalVehicleFee: validFeeAmounts ? centsToMoney(additionalVehicleFeeCents) : null,
    refundableDepositCents: validFeeAmounts ? refundableDepositCents : null,
    refundableDeposit: validFeeAmounts ? centsToMoney(refundableDepositCents) : null,
    electricityMode,
    includedElectricityKwh,
    electricityRatePerKwhCents: validFeeAmounts ? electricityRateCents : null,
    electricityRatePerKwh: validFeeAmounts ? centsToMoney(electricityRateCents) : null,
    variableElectricity,
    estimatedTotalCents: validEstimate ? estimatedTotalCents : null,
    estimatedTotal: validEstimate ? centsToMoney(estimatedTotalCents) : null,
    requiresHostConfirmation: !validEstimate || variableElectricity,
  };
}

module.exports = {
  calculatePricingEstimate,
  isValidMoneyAmount: (value) => moneyToCents(value) !== null,
  normalizePricingDetails,
  validatePricingDetails,
};
