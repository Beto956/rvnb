/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculatePricingEstimate,
  isValidMoneyAmount,
  validatePricingDetails,
} = require("./functions/pricing-estimate");

const pricing = {
  electricityMode: "included",
  includedElectricityKwh: 0,
  electricityRatePerKwh: 0,
  refundableDeposit: 250,
  cleaningFee: 35,
  mandatoryFee: 12,
  mandatoryFeeLabel: "Site preparation",
  petFee: 20,
  additionalVehicleFee: 8,
};

test("nightly estimates itemize mandatory, optional, and refundable charges", () => {
  const estimate = calculatePricingEstimate({
    price: 90,
    pricingType: "Night",
    nights: 2,
    checkIn: "2026-04-01",
    checkOut: "2026-04-03",
    pricing,
    petCount: 1,
    additionalVehicleCount: 2,
  });
  assert.equal(estimate.baseRent, 180);
  assert.equal(estimate.cleaningFee, 35);
  assert.equal(estimate.mandatoryFee, 12);
  assert.equal(estimate.petFee, 20);
  assert.equal(estimate.additionalVehicleFee, 16);
  assert.equal(estimate.refundableDeposit, 250);
  assert.equal(estimate.estimatedTotal, 263);
  assert.equal(estimate.requiresHostConfirmation, false);
});

test("currency estimates use integer cents and reject sub-cent listing amounts", () => {
  const estimate = calculatePricingEstimate({
    price: 0.1,
    pricingType: "Night",
    nights: 3,
    checkIn: "2026-04-01",
    checkOut: "2026-04-04",
    pricing: {
      ...pricing,
      refundableDeposit: 0.01,
      cleaningFee: 0.1,
      mandatoryFee: 0.2,
      petFee: 0.05,
      additionalVehicleFee: 0.01,
      electricityRatePerKwh: 0.4,
    },
    petCount: 3,
    additionalVehicleCount: 2,
  });
  assert.equal(estimate.baseRentCents, 30);
  assert.equal(estimate.fixedFeesCents, 47);
  assert.equal(estimate.refundableDepositCents, 1);
  assert.equal(estimate.electricityRatePerKwhCents, 40);
  assert.equal(estimate.estimatedTotalCents, 77);
  assert.equal(estimate.estimatedTotal, 0.77);
  assert.equal(isValidMoneyAmount(1.15), true);
  assert.equal(isValidMoneyAmount(1.005), false);
  assert.match(validatePricingDetails({ ...pricing, cleaningFee: 1.005 }), /whole cents/);
});

test("weekly prices estimate only complete seven-night periods", () => {
  const complete = calculatePricingEstimate({
    price: 500, pricingType: "Weekly", nights: 14,
    checkIn: "2026-04-01", checkOut: "2026-04-15", pricing,
  });
  const partial = calculatePricingEstimate({
    price: 500, pricingType: "Weekly", nights: 10,
    checkIn: "2026-04-01", checkOut: "2026-04-11", pricing,
  });
  assert.equal(complete.estimatedTotal, 1047);
  assert.equal(partial.baseRent, null);
  assert.equal(partial.fixedFeesCents, 4700);
  assert.equal(partial.estimatedTotal, null);
  assert.equal(partial.requiresHostConfirmation, true);
});

test("monthly prices recognize full calendar periods including month-end and leap dates", () => {
  const leapMonth = calculatePricingEstimate({
    price: 1800, pricingType: "Monthly", nights: 29,
    checkIn: "2024-01-31", checkOut: "2024-02-29", pricing,
  });
  const partial = calculatePricingEstimate({
    price: 1800, pricingType: "Monthly", nights: 28,
    checkIn: "2024-01-31", checkOut: "2024-02-28", pricing,
  });
  assert.equal(leapMonth.baseRent, 1800);
  assert.equal(leapMonth.estimatedTotal, 1847);
  assert.equal(partial.estimatedTotal, null);
});

test("capped and metered electricity remain variable and require host confirmation", () => {
  for (const electricityMode of ["capped", "metered"]) {
    const estimate = calculatePricingEstimate({
      price: 100, pricingType: "Night", nights: 1,
      checkIn: "2026-04-01", checkOut: "2026-04-02",
      pricing: { ...pricing, electricityMode, includedElectricityKwh: 15, electricityRatePerKwh: 0.4 },
    });
    assert.equal(estimate.estimatedTotal, 147);
    assert.equal(estimate.variableElectricity, true);
    assert.equal(estimate.requiresHostConfirmation, true);
  }
});

test("invalid stay lengths do not produce a rent estimate", () => {
  const estimate = calculatePricingEstimate({
    price: 90,
    pricingType: "Night",
    nights: 0,
    checkIn: "2026-04-03",
    checkOut: "2026-04-01",
    pricing,
  });
  assert.equal(estimate.baseRent, null);
  assert.equal(estimate.estimatedTotal, null);
  assert.equal(estimate.requiresHostConfirmation, true);
});
