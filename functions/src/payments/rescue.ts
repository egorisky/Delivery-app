import type { AxiosInstance } from 'axios';
import type { CallableRequest } from 'firebase-functions/v2/https';
import type {
  PaymentCallableResult,
  RescueThreeWayExecuteSuccess,
  RescueThreeWayInput,
  RescueThreeWayPlan,
} from './types';

/**
 * Allocate gross amount: platform fee + driver A + driver B (rescue with two drivers).
 */
export function planThreeWayRescueSplit(input: RescueThreeWayInput): RescueThreeWayPlan {
  const {
    deliveryId,
    totalGrossCents,
    currency,
    platformFeeCents,
    paymeSellerIdDriverA,
    paymeSellerIdDriverB,
    driverAUid,
    driverBUid,
    driverPoolWeightA,
    driverPoolWeightB,
  } = input;

  const platformCents = Math.min(Math.max(0, Math.floor(platformFeeCents)), totalGrossCents);
  const driverPoolCents = Math.max(0, totalGrossCents - platformCents);

  const wA = Math.max(0, driverPoolWeightA);
  const wB = Math.max(0, driverPoolWeightB);
  const wSum = wA + wB;

  let driverACents = 0;
  let driverBCents = 0;
  if (driverPoolCents > 0 && wSum > 0) {
    const nA = wA / wSum;
    driverACents = Math.floor(driverPoolCents * nA);
    driverBCents = driverPoolCents - driverACents;
  }

  const sumParts = platformCents + driverACents + driverBCents;
  const roundingAdjustmentCents = totalGrossCents - sumParts;

  return {
    deliveryId,
    currency,
    totalGrossCents,
    platformCents,
    driverPoolCents,
    driverA: { uid: driverAUid, paymeSellerId: paymeSellerIdDriverA, amountCents: driverACents },
    driverB: { uid: driverBUid, paymeSellerId: paymeSellerIdDriverB, amountCents: driverBCents },
    roundingAdjustmentCents,
  };
}

/**
 * Execute 3-way split via PayMe after capture (rescue flow, isRescue === true).
 *
 * Stub: no HTTP. When implementing, send one split request with three legs (platform + seller A + seller B)
 * or chained calls per PayMe specification.
 */
export async function executeThreeWayRescueSplit(
  _http: AxiosInstance | null,
  _request: CallableRequest,
  plan: RescueThreeWayPlan,
  _paymeJ5TransactionId: string,
): Promise<PaymentCallableResult<RescueThreeWayExecuteSuccess>> {
  void _http;
  void _request;
  void plan;
  void _paymeJ5TransactionId;
  return {
    ok: false,
    errorCode: 'NOT_IMPLEMENTED',
    message:
      'PayMe 3-way rescue split execution not implemented. Wire split API with platform + two seller recipients.',
  };
}
