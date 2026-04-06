import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { PAYMENTS_REGION } from './constants';
import { escrowCreateJ5Hold } from './escrow';
import { sellerCreateOnboardingRequest } from './onboarding';
import { finalizeCaptureAndSplit } from './finalize';
import { executeThreeWayRescueSplit, planThreeWayRescueSplit } from './rescue';
import type {
  FinalizeCaptureSplitInput,
  RescueThreeWayInput,
  SellerOnboardingInput,
  EscrowJ5Input,
} from './types';

function requireAuth(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  return uid;
}

/**
 * 1) PayMe J5 escrow — tokenize + delayed capture hold before driver approval.
 */
export const paymentsEscrowCreateAuthorization = onCall(
  { region: PAYMENTS_REGION },
  async (request) => {
    requireAuth(request);
    const data = request.data as Partial<EscrowJ5Input>;
    if (!data.deliveryId || data.amountCents == null || !data.currency) {
      throw new HttpsError('invalid-argument', 'deliveryId, amountCents, and currency are required.');
    }
    const input: EscrowJ5Input = {
      deliveryId: String(data.deliveryId),
      amountCents: Number(data.amountCents),
      currency: String(data.currency).toLowerCase(),
      senderUid: request.auth!.uid,
      paymePaymentMethodToken: data.paymePaymentMethodToken,
    };
    logger.info('paymentsEscrowCreateAuthorization (PayMe J5 stub)', { deliveryId: input.deliveryId });
    return escrowCreateJ5Hold(null, request, input);
  },
);

/**
 * 2) PayMe Seller — sub-merchant creation / onboarding for drivers.
 */
export const paymentsConnectBeginDriverOnboarding = onCall(
  { region: PAYMENTS_REGION },
  async (request) => {
    const uid = requireAuth(request);
    const data = request.data as Partial<SellerOnboardingInput>;
    if (!data.returnUrl || !data.refreshUrl) {
      throw new HttpsError('invalid-argument', 'returnUrl and refreshUrl are required.');
    }
    const input: SellerOnboardingInput = {
      driverUid: data.driverUid ?? uid,
      returnUrl: String(data.returnUrl),
      refreshUrl: String(data.refreshUrl),
      contactEmail: data.contactEmail,
      contactPhone: data.contactPhone,
    };
    if (input.driverUid !== uid) {
      throw new HttpsError('permission-denied', 'Can only start onboarding for your own account.');
    }
    logger.info('paymentsConnectBeginDriverOnboarding (PayMe Seller stub)', { driverUid: input.driverUid });
    return sellerCreateOnboardingRequest(null, request, input);
  },
);

/**
 * 3) Capture J5 + split: platform fee + driver Seller remainder (non-rescue default path).
 */
export const paymentsFinalizeDeliveryCaptureAndPayout = onCall(
  { region: PAYMENTS_REGION },
  async (request) => {
    requireAuth(request);
    const data = request.data as Partial<FinalizeCaptureSplitInput>;
    if (
      !data.deliveryId ||
      !data.paymeJ5TransactionId ||
      !data.driverPaymeSellerId ||
      data.platformFeeCents == null ||
      !data.currency
    ) {
      throw new HttpsError(
        'invalid-argument',
        'deliveryId, paymeJ5TransactionId, driverPaymeSellerId, platformFeeCents, and currency are required.',
      );
    }
    const input: FinalizeCaptureSplitInput = {
      deliveryId: String(data.deliveryId),
      paymeJ5TransactionId: String(data.paymeJ5TransactionId),
      driverPaymeSellerId: String(data.driverPaymeSellerId),
      platformFeeCents: Number(data.platformFeeCents),
      currency: String(data.currency).toLowerCase(),
    };
    logger.info('paymentsFinalizeDeliveryCaptureAndPayout (PayMe capture+split stub)', {
      deliveryId: input.deliveryId,
    });
    return finalizeCaptureAndSplit(null, request, input);
  },
);

/**
 * 4) Rescue — 3-way plan (platform + driver A + driver B). Optional `runExecute` runs PayMe execute stub.
 */
export const paymentsPlanRescuePayoutSplit = onCall({ region: PAYMENTS_REGION }, async (request) => {
  requireAuth(request);
  const data = request.data as Partial<RescueThreeWayInput>;
  if (
    !data.deliveryId ||
    data.totalGrossCents == null ||
    data.platformFeeCents == null ||
    !data.currency ||
    !data.paymeSellerIdDriverA ||
    !data.paymeSellerIdDriverB ||
    !data.driverAUid ||
    !data.driverBUid ||
    data.driverPoolWeightA == null ||
    data.driverPoolWeightB == null
  ) {
    throw new HttpsError(
      'invalid-argument',
      'deliveryId, totalGrossCents, platformFeeCents, currency, paymeSellerIdDriverA/B, driverAUid/BUid, driverPoolWeightA/B required.',
    );
  }

  const input: RescueThreeWayInput = {
    deliveryId: String(data.deliveryId),
    totalGrossCents: Number(data.totalGrossCents),
    currency: String(data.currency).toLowerCase(),
    platformFeeCents: Number(data.platformFeeCents),
    paymeSellerIdDriverA: String(data.paymeSellerIdDriverA),
    paymeSellerIdDriverB: String(data.paymeSellerIdDriverB),
    driverAUid: String(data.driverAUid),
    driverBUid: String(data.driverBUid),
    driverPoolWeightA: Number(data.driverPoolWeightA),
    driverPoolWeightB: Number(data.driverPoolWeightB),
    runExecute: Boolean(data.runExecute),
    paymeJ5TransactionId: data.paymeJ5TransactionId ? String(data.paymeJ5TransactionId) : undefined,
  };

  const plan = planThreeWayRescueSplit(input);
  logger.info('paymentsPlanRescuePayoutSplit (PayMe 3-way)', {
    deliveryId: input.deliveryId,
    runExecute: input.runExecute,
  });

  if (!input.runExecute) {
    return { ok: true as const, plan, execution: null };
  }

  if (!input.paymeJ5TransactionId) {
    throw new HttpsError(
      'invalid-argument',
      'paymeJ5TransactionId is required when runExecute is true.',
    );
  }

  const execution = await executeThreeWayRescueSplit(
    null,
    request,
    plan,
    input.paymeJ5TransactionId,
  );
  return { ok: true as const, plan, execution };
});
