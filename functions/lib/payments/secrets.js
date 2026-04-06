"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymeApiKey = void 0;
/**
 * PayMe credentials — never hardcode.
 *
 *   firebase functions:secrets:set PAYME_API_KEY
 *
 * When implementing real HTTP calls, attach the secret to each callable:
 *   onCall({ region: PAYMENTS_REGION, secrets: [paymeApiKey] }, handler)
 * and use: createPayMeClient(paymeApiKey.value())
 */
const params_1 = require("firebase-functions/params");
exports.paymeApiKey = (0, params_1.defineSecret)('PAYME_API_KEY');
//# sourceMappingURL=secrets.js.map