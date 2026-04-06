"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escrowCreateJ5Hold = escrowCreateJ5Hold;
/**
 * PayMe J5: tokenize sender card + open delayed-capture hold before driver is approved.
 *
 * Stub: no HTTP. When implementing:
 * - POST PayMe endpoint for J5 / pre-auth (per PayMe docs).
 * - Body: amount, currency, buyer token, metadata.deliveryId, capture_delay / manual_capture flags as required.
 * - Store `paymeJ5TransactionId` on `deliveries/{deliveryId}`.
 *
 * Example placeholder path (replace with real PayMe path):
 *   await http.post('/marketplace/j5/authorize', { ... })
 */
async function escrowCreateJ5Hold(_http, _request, input) {
    void _http;
    void _request;
    void input;
    return {
        ok: false,
        errorCode: 'NOT_IMPLEMENTED',
        message: 'PayMe J5 escrow not implemented. Wire createPayMeClient(paymeApiKey.value()) and the PayMe J5 / tokenize REST flow.',
    };
}
//# sourceMappingURL=escrow.js.map