export type PricingDetails = {
  electricityMode: "included" | "capped" | "metered" | "unconfirmed";
  includedElectricityKwh: number;
  electricityRatePerKwh: number;
  refundableDeposit: number;
  cleaningFee: number;
  mandatoryFee: number;
  mandatoryFeeLabel: string;
  petFee: number;
  additionalVehicleFee: number;
};

export type PricingEstimate = {
  baseRentCents: number | null;
  baseRent: number | null;
  periods: number | null;
  periodLabel: string;
  fixedFeesCents: number | null;
  cleaningFeeCents: number | null;
  cleaningFee: number | null;
  mandatoryFeeCents: number | null;
  mandatoryFee: number | null;
  mandatoryFeeLabel: string;
  petFeeCents: number | null;
  petFee: number | null;
  additionalVehicleFeeCents: number | null;
  additionalVehicleFee: number | null;
  refundableDepositCents: number | null;
  refundableDeposit: number | null;
  electricityMode: "included" | "capped" | "metered" | "unconfirmed";
  includedElectricityKwh: number;
  electricityRatePerKwhCents: number | null;
  electricityRatePerKwh: number | null;
  variableElectricity: boolean;
  estimatedTotalCents: number | null;
  estimatedTotal: number | null;
  requiresHostConfirmation: boolean;
};

export function calculatePricingEstimate(input: {
  price: number | null;
  pricingType: string | null;
  nights: number;
  checkIn: string;
  checkOut: string;
  pricing: Partial<PricingDetails> | null;
  petCount?: number;
  additionalVehicleCount?: number;
}): PricingEstimate;
export function normalizePricingDetails(value: unknown): PricingDetails;
export function validatePricingDetails(value: unknown): string | null;
export function isValidMoneyAmount(value: unknown): boolean;
