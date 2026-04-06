"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentsPlanRescuePayoutSplit = exports.paymentsFinalizeDeliveryCaptureAndPayout = exports.paymentsConnectBeginDriverOnboarding = exports.paymentsEscrowCreateAuthorization = void 0;
const https_1 = require("firebase-functions/v2/https");
const firebase_functions_1 = require("firebase-functions");
const constants_1 = require("./constants");
const escrow_1 = require("./escrow");
const onboarding_1 = require("./onboarding");
const finalize_1 = require("./finalize");
const rescue_1 = require("./rescue");
function requireAuth(request) {
    const uid = request.auth?.uid;
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    return uid;
}
/**
 * 1) PayMe J5 escrow — tokenize + delayed capture hold before driver approval.
 */
exports.paymentsEscrowCreateAuthorization = (0, https_1.onCall)({ region: constants_1.PAYMENTS_REGION }, async (request) => {
    requireAuth(request);
    const data = request.data;
    if (!data.deliveryId || data.amountCents == null || !data.currency) {
        throw new https_1.HttpsError('invalid-argument', 'deliveryId, amountCents, and currency are required.');
    }
    const input = {
        deliveryId: String(data.deliveryId),
        amountCents: Number(data.amountCents),
        currency: String(data.currency).toLowerCase(),
        senderUid: request.auth.uid,
        paymePaymentMethodToken: data.paymePaymentMethodToken,
    };
    firebase_functions_1.logger.info('paymentsEscrowCreateAuthorization (PayMe J5 stub)', { deliveryId: input.deliveryId });
    return (0, escrow_1.escrowCreateJ5Hold)(null, request, input);
});
/**
 * 2) PayMe Seller — sub-merchant creation / onboarding for drivers.
 */
exports.paymentsConnectBeginDriverOnboarding = (0, https_1.onCall)({ region: constants_1.PAYMENTS_REGION }, async (request) => {
    const uid = requireAuth(request);
    const data = request.data;
    if (!data.returnUrl || !data.refreshUrl) {
        throw new https_1.HttpsError('invalid-argument', 'returnUrl and refreshUrl are required.');
    }
    const input = {
        driverUid: data.driverUid ?? uid,
        returnUrl: String(data.returnUrl),
        refreshUrl: String(data.refreshUrl),
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
    };
    if (input.driverUid !== uid) {
        throw new https_1.HttpsError('permission-denied', 'Can only start onboarding for your own account.');
    }
    firebase_functions_1.logger.info('paymentsConnectBeginDriverOnboarding (PayMe Seller stub)', { driverUid: input.driverUid });
    return (0, onboarding_1.sellerCreateOnboardingRequest)(null, request, input);
});
/**
 * 3) Capture J5 + split: platform fee + driver Seller remainder (non-rescue default path).
 */
exports.paymentsFinalizeDeliveryCaptureAndPayout = (0, https_1.onCall)({ region: constants_1.PAYMENTS_REGION }, async (request) => {
    requireAuth(request);
    const data = request.data;
    if (!data.deliveryId ||
        !data.paymeJ5TransactionId ||
        !data.driverPaymeSellerId ||
        data.platformFeeCents == null ||
        !data.currency) {
        throw new https_1.HttpsError('invalid-argument', 'deliveryId, paymeJ5TransactionId, driverPaymeSellerId, platformFeeCents, and currency are required.');
    }
    const input = {
        deliveryId: String(data.deliveryId),
        paymeJ5TransactionId: String(data.paymeJ5TransactionId),
        driverPaymeSellerId: String(data.driverPaymeSellerId),
        platformFeeCents: Number(data.platformFeeCents),
        currency: String(data.currency).toLowerCase(),
    };
    firebase_functions_1.logger.info('paymentsFinalizeDeliveryCaptureAndPayout (PayMe capture+split stub)', {
        deliveryId: input.deliveryId,
    });
    return (0, finalize_1.finalizeCaptureAndSplit)(null, request, input);
});
/**
 * 4) Rescue — 3-way plan (platform + driver A + driver B). Optional `runExecute` runs PayMe execute stub.
 */
exports.paymentsPlanRescuePayoutSplit = (0, https_1.onCall)({ region: constants_1.PAYMENTS_REGION }, async (request) => {
    requireAuth(request);
    const data = request.data;
    if (!data.deliveryId ||
        data.totalGrossCents == null ||
        data.platformFeeCents == null ||
        !data.currency ||
        !data.paymeSellerIdDriverA ||
        !data.paymeSellerIdDriverB ||
        !data.driverAUid ||
        !data.driverBUid ||
        data.driverPoolWeightA == null ||
        data.driverPoolWeightB == null) {
        throw new https_1.HttpsError('invalid-argument', 'deliveryId, totalGrossCents, platformFeeCents, currency, paymeSellerIdDriverA/B, driverAUid/BUid, driverPoolWeightA/B required.');
    }
    const input = {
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
    const plan = (0, rescue_1.planThreeWayRescueSplit)(input);
    firebase_functions_1.logger.info('paymentsPlanRescuePayoutSplit (PayMe 3-way)', {
        deliveryId: input.deliveryId,
        runExecute: input.runExecute,
    });
    if (!input.runExecute) {
        return { ok: true, plan, execution: null };
    }
    if (!input.paymeJ5TransactionId) {
        throw new https_1.HttpsError('invalid-argument', 'paymeJ5TransactionId is required when runExecute is true.');
    }
    const execution = await (0, rescue_1.executeThreeWayRescueSplit)(null, request, plan, input.paymeJ5TransactionId);
    return { ok: true, plan, execution };
});
//# sourceMappingURL=callables.js.map