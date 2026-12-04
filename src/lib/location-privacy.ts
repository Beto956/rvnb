export type Coordinates = { lat: number; lng: number };

const COARSE_STEP = 0.01;
const COORDINATE_MAX = { lat: 90, lng: 180 };
const COORDINATE_MIN = { lat: -90, lng: -180 };

function coarseCoordinate(value: number, minimum: number, maximum: number): number {
  const rounded = Math.round(value / COARSE_STEP) * COARSE_STEP;
  if (Math.abs(rounded - value) > 0.000001) return Number(rounded.toFixed(2));
  const shifted = rounded + COARSE_STEP <= maximum ? rounded + COARSE_STEP : rounded - COARSE_STEP;
  return Number(Math.max(minimum, Math.min(maximum, shifted)).toFixed(2));
}

export function approximatePublicCoordinates(lat: number, lng: number): Coordinates | null {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < COORDINATE_MIN.lat ||
    lat > COORDINATE_MAX.lat ||
    lng < COORDINATE_MIN.lng ||
    lng > COORDINATE_MAX.lng
  ) {
    return null;
  }

  return {
    lat: coarseCoordinate(lat, COORDINATE_MIN.lat, COORDINATE_MAX.lat),
    lng: coarseCoordinate(lng, COORDINATE_MIN.lng, COORDINATE_MAX.lng),
  };
}
