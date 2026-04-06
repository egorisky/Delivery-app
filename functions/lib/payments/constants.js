"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAYME_API_KEY_PREFIX = exports.PAYME_API_KEY_HEADER = exports.PAYME_API_BASE_URL = exports.PAYMENTS_REGION = void 0;
/** Keep payment callables in the same region as your other HTTPS/Firestore functions. */
exports.PAYMENTS_REGION = 'us-central1';
/**
 * PayMe REST base URL — replace with sandbox/production URL from PayMe documentation.
 * You may later move this to `defineString('PAYME_API_BASE_URL')` if it must differ per project.
 */
exports.PAYME_API_BASE_URL = 'https://api.payme.io/v1';
/**
 * How the API key is sent on each request. PayMe may use `Bearer`, raw key, or a custom header — confirm in their docs.
 */
exports.PAYME_API_KEY_HEADER = 'Authorization';
exports.PAYME_API_KEY_PREFIX = 'Bearer ';
//# sourceMappingURL=constants.js.map