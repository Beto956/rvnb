const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUsdFromCents(cents: number | null | undefined): string {
  if (!Number.isSafeInteger(cents) || cents === null || cents === undefined) return "N/A";
  return usdFormatter.format(cents / 100);
}

export function formatUsdFromDollars(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "N/A";
  const cents = Math.round(amount * 100);
  return formatUsdFromCents(cents);
}
