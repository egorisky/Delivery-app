export type LatLngPoint = {
  lat: number;
  lng: number;
};

export type RoutePoints = {
  origin: LatLngPoint;
  destination: LatLngPoint;
};

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

export const haversineDistanceKm = (from: LatLngPoint, to: LatLngPoint): number => {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const routeEndpointScoreKm = (
  route: RoutePoints,
  pickup: LatLngPoint,
  dropoff: LatLngPoint,
): number => {
  const pickupToClosestEndpoint = Math.min(
    haversineDistanceKm(pickup, route.origin),
    haversineDistanceKm(pickup, route.destination),
  );

  const dropoffToClosestEndpoint = Math.min(
    haversineDistanceKm(dropoff, route.origin),
    haversineDistanceKm(dropoff, route.destination),
  );

  return pickupToClosestEndpoint + dropoffToClosestEndpoint;
};

export const bestRouteMatchScoreKm = (
  pickup: LatLngPoint,
  dropoff: LatLngPoint,
  routes: RoutePoints[],
): number => {
  if (routes.length === 0) return Number.POSITIVE_INFINITY;

  let best = Number.POSITIVE_INFINITY;
  for (const route of routes) {
    const score = routeEndpointScoreKm(route, pickup, dropoff);
    if (score < best) best = score;
  }
  return best;
};
