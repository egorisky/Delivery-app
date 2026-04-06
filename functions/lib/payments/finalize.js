"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.finalizeCaptureAndSplit = finalizeCaptureAndSplit;
/**
 * After PIN-verified delivery: capture the J5 hold and run a split payment —
 * platform fee to main account, remainder to driver's Seller ID.
 *
 * Stub: no HTTP. When implementing:
 * - POST capture on the J5 transaction id.
 * - POST split payout: { platform_amount, seller_id, seller_amount } per PayMe split API.
 * - Idempotency: Firestore `paymePayoutStatus` + PayMe idempotency keys if supported.
 *
 * Example placeholders:
 *   await http.post(`/transactions/${paymeJ5TransactionId}/capture`, { amount })
 *   await http.post('/marketplace/split', { parent_id, legs: [...] })
 */
async function finalizeCaptureAndSplit(_http, _request, input) {
    void _http;
    void _request;
    void input;
    return {
        ok: false,
        errorCode: 'NOT_IMPLEMENTED',
        message: 'PayMe capture + split not implemented. Wire J5 capture and marketplace split REST calls per PayMe docs.',
    };
}
//# sourceMappingURL=finalize.js.map