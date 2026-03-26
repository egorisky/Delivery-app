"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.onDeliveryUpdated = exports.onNotificationCreated = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-functions/v2/firestore");
const firebase_functions_1 = require("firebase-functions");
admin.initializeApp();
const ANDROID_CHANNEL_ID = 'fcm_fallback_notification_channel';
async function sendPushNotification(token, title, body, data = {}) {
    if (!token)
        return;
    await admin.messaging().send({
        token,
        notification: { title, body },
        data,
        android: {
            priority: 'high',
            notification: {
                channelId: ANDROID_CHANNEL_ID,
            },
        },
        apns: { payload: { aps: { sound: 'default' } } },
    });
}
exports.onNotificationCreated = (0, firestore_1.onDocumentCreated)({
    document: 'notifications/{docId}',
    region: 'us-central1', // וודא שזה ה-Region שמופיע לך ב-Firebase Console
}, async (event) => {
    const snap = event.data;
    if (!snap) {
        firebase_functions_1.logger.error('No data found in the snapshot');
        return;
    }
    const data = snap.data();
    firebase_functions_1.logger.info('New notification detected', { data });
    // בדיקה שמדובר בבקשת התעניינות וכל ה-IDs קיימים
    if (data.type !== 'INTEREST_REQUEST' || !data.senderId || !data.driverId || !data.deliveryId) {
        firebase_functions_1.logger.info('Notification skipped: not an INTEREST_REQUEST or missing IDs');
        return;
    }
    const senderId = String(data.senderId);
    const driverId = String(data.driverId);
    const deliveryId = String(data.deliveryId);
    try {
        const [senderProfileSnap, driverProfileSnap, deliverySnap] = await Promise.all([
            admin.firestore().collection('profiles').doc(senderId).get(),
            admin.firestore().collection('profiles').doc(driverId).get(),
            admin.firestore().collection('deliveries').doc(deliveryId).get(),
        ]);
        if (!senderProfileSnap.exists) {
            firebase_functions_1.logger.warn('Sender profile missing in "profiles" collection', { senderId });
            return;
        }
        const senderProfile = senderProfileSnap.data();
        const token = senderProfile?.fcmToken;
        if (!token) {
            firebase_functions_1.logger.warn('Sender found but has no fcmToken', { senderId });
            return;
        }
        const driverProfile = driverProfileSnap.exists
            ? driverProfileSnap.data()
            : null;
        const driverName = driverProfile?.fullNameOrCompany || 'נהג';
        const deliveryData = deliverySnap.exists ? deliverySnap.data() : null;
        const deliveryTitle = deliveryData?.title || '';
        const notificationTitle = `${driverName} מעוניין במשלוח שלך: ${deliveryTitle}`;
        const notificationBody = 'כנס לפרטים ותראה את ההצעה.';
        await sendPushNotification(token, notificationTitle, notificationBody, {
            type: 'INTEREST_REQUEST',
            deliveryId,
            driverId,
            senderId,
        });
        firebase_functions_1.logger.info('Push notification sent successfully!', { senderId, driverId, deliveryId });
    }
    catch (error) {
        firebase_functions_1.logger.error('Error sending push notification:', error);
    }
});
exports.onDeliveryUpdated = (0, firestore_1.onDocumentUpdated)('deliveries/{deliveryId}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const becameInProgress = before.status !== 'in_progress' && after.status === 'in_progress';
    const becameCompleted = before.status !== 'completed' && after.status === 'completed';
    if (becameInProgress && typeof after.assignedDriverId === 'string') {
        const driverId = after.assignedDriverId;
        const senderId = typeof after.createdBy === 'string' ? after.createdBy : undefined;
        const deliveryId = event.params.deliveryId;
        if (!senderId)
            return;
        const [driverSnap, senderSnap, deliverySnap] = await Promise.all([
            admin.firestore().collection('profiles').doc(driverId).get(),
            admin.firestore().collection('profiles').doc(senderId).get(),
            admin.firestore().collection('deliveries').doc(deliveryId).get(),
        ]);
        const driverToken = driverSnap.exists ? driverSnap.data()?.fcmToken : undefined;
        if (!driverToken)
            return;
        const senderProfile = senderSnap.exists
            ? senderSnap.data()
            : null;
        const senderName = senderProfile?.fullNameOrCompany || 'השולח';
        const deliveryData = deliverySnap.exists ? deliverySnap.data() : null;
        const deliveryTitle = deliveryData?.title || '';
        await sendPushNotification(driverToken, 'ההצעה שלך התקבלה!', `${senderName} אישר אותך למשלוח ${deliveryTitle}`, {
            type: 'PROPOSAL_ACCEPTED',
            deliveryId,
            senderId,
            driverId,
        });
    }
    if (becameCompleted && typeof after.createdBy === 'string') {
        const senderSnap = await admin.firestore().collection('profiles').doc(after.createdBy).get();
        const senderToken = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
        if (senderToken) {
            await sendPushNotification(senderToken, 'המשלוח נמסר בהצלחה!', 'המשלוח שלך הגיע ליעדו. היכנס לאפליקציה כדי לדרג את הנהג.', { type: 'DELIVERY_COMPLETED', deliveryId: event.params.deliveryId });
        }
    }
});
//# sourceMappingURL=index.js.map