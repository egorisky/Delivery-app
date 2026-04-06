"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPayMeClient = createPayMeClient;
const axios_1 = __importDefault(require("axios"));
const constants_1 = require("./constants");
/**
 * Axios client for PayMe marketplace REST endpoints.
 * Endpoint paths below are placeholders — align method + path + body with official PayMe API docs.
 */
function createPayMeClient(apiKey) {
    const trimmed = (apiKey ?? '').trim();
    if (!trimmed) {
        throw new Error('PAYME_API_KEY is empty (Secret Manager / defineSecret).');
    }
    return axios_1.default.create({
        baseURL: constants_1.PAYME_API_BASE_URL.replace(/\/$/, ''),
        timeout: 45000,
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            [constants_1.PAYME_API_KEY_HEADER]: `${constants_1.PAYME_API_KEY_PREFIX}${trimmed}`,
        },
        validateStatus: (status) => status >= 200 && status < 500,
    });
}
//# sourceMappingURL=paymeClient.js.map