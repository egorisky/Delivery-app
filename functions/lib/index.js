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
exports.paymentsPlanRescuePayoutSplit = exports.paymentsFinalizeDeliveryCaptureAndPayout = exports.paymentsConnectBeginDriverOnboarding = exports.paymentsEscrowCreateAuthorization = exports.onMarketplaceExpirySweepSchedule = exports.onDeliveryStartReminderSchedule = exports.onDeliveryUpdated = exports.onTripUpdated = exports.onNotificationWritten = exports.deleteTripListing = exports.deleteDeliveryListing = exports.deliveryMarkDriverStarted = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const firebase_functions_1 = require("firebase-functions");
const luxon_1 = require("luxon");
if (!admin.apps.length) {
    admin.initializeApp();
}
const ANDROID_CHANNEL_ID = 'fcm_fallback_notification_channel';
const TRIP_FN_REGION = 'us-central1';
/** שם תצוגה מפרופיל — לשימוש בכותרות ובגוף הפוש */
/** Pickup window from delivery fields (Israel local, same as app). */
function parseDeliveryScheduledMs(data) {
    const dateStr = data.date;
    const timeStr = (data.tripDepartureTime || data.departureTime);
    if (!dateStr || !timeStr)
        return null;
    const dm = dateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!dm || !tm)
        return null;
    const day = parseInt(dm[1], 10);
    const month = parseInt(dm[2], 10);
    const year = parseInt(dm[3], 10);
    const hour = parseInt(tm[1], 10);
    const minute = parseInt(tm[2], 10);
    const dt = luxon_1.DateTime.fromObject({ year, month, day, hour, minute, second: 0, millisecond: 0 }, { zone: 'Asia/Jerusalem' });
    if (!dt.isValid)
        return null;
    return dt.toMillis();
}
function parseTripScheduledMs(data) {
    const dateStr = data.departureDate;
    const timeStr = data.departureTime;
    if (!dateStr || !timeStr)
        return null;
    const dm = dateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!dm || !tm)
        return null;
    const day = parseInt(dm[1], 10);
    const month = parseInt(dm[2], 10);
    const year = parseInt(dm[3], 10);
    const hour = parseInt(tm[1], 10);
    const minute = parseInt(tm[2], 10);
    const dt = luxon_1.DateTime.fromObject({ year, month, day, hour, minute, second: 0, millisecond: 0 }, { zone: 'Asia/Jerusalem' });
    if (!dt.isValid)
        return null;
    return dt.toMillis();
}
function hasDriverStartedAt(data) {
    if (!data)
        return false;
    const v = data.driverStartedAt;
    if (v == null)
        return false;
    if (typeof v === 'object' && v !== null && 'seconds' in v)
        return true;
    if (typeof v === 'object' && v !== null && '_seconds' in v)
        return true;
    return false;
}
async function getDisplayName(uid) {
    if (!uid)
        return 'משתמש';
    try {
        const snap = await admin.firestore().collection('profiles').doc(uid).get();
        if (!snap.exists)
            return 'משתמש';
        const n = snap.data()?.fullNameOrCompany;
        const s = n != null ? String(n).trim() : '';
        return s || 'משתמש';
    }
    catch {
        return 'משתמש';
    }
}
async function sendPushNotification(token, title, body, data = {}) {
    if (!token)
        return;
    /** גם ב־data כדי ש־onMessage בפרונט יקבל כותרת/גוף גם כש־notification לא מגיע ל־JS */
    const dataPayload = {
        ...data,
        pushTitle: title,
        pushBody: body,
    };
    await admin.messaging().send({
        token,
        notification: { title, body },
        data: dataPayload,
        android: {
            priority: 'high',
            notification: {
                channelId: ANDROID_CHANNEL_ID,
            },
        },
        apns: { payload: { aps: { sound: 'default' } } },
    });
}
async function applyRatingToProfile(targetUid, scoreRaw) {
    const score = Number(scoreRaw);
    if (!targetUid || !Number.isFinite(score) || score < 1 || score > 5)
        return;
    const profileRef = admin.firestore().collection('profiles').doc(targetUid);
    await admin.firestore().runTransaction(async (tx) => {
        const profileSnap = await tx.get(profileRef);
        const profileData = profileSnap.exists
            ? profileSnap.data()
            : {};
        const currentSum = Number(profileData?.ratingSum ?? 0);
        const currentCount = Number(profileData?.ratingCount ?? 0);
        const nextSum = currentSum + score;
        const nextCount = currentCount + 1;
        const nextAvg = nextCount > 0 ? nextSum / nextCount : 0;
        tx.set(profileRef, {
            ratingSum: nextSum,
            ratingCount: nextCount,
            averageRating: nextAvg,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    });
}
/**
 * Driver marks start-time with server-authoritative schedule validation.
 * Prevents bypass via device clock tampering.
 */
exports.deliveryMarkDriverStarted = (0, https_1.onCall)({ region: TRIP_FN_REGION }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    const deliveryId = String(request.data?.deliveryId ?? '').trim();
    if (!deliveryId) {
        throw new https_1.HttpsError('invalid-argument', 'Missing deliveryId');
    }
    const db = admin.firestore();
    const deliveryRef = db.collection('deliveries').doc(deliveryId);
    const now = Date.now();
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(deliveryRef);
        if (!snap.exists) {
            throw new https_1.HttpsError('failed-precondition', 'Delivery not found or already removed');
        }
        const data = snap.data();
        const assignedDriverId = typeof data.assignedDriverId === 'string' ? data.assignedDriverId : '';
        if (assignedDriverId !== uid) {
            throw new https_1.HttpsError('permission-denied', 'Only assigned driver can mark started');
        }
        const status = typeof data.status === 'string' ? data.status : '';
        if (status !== 'in_progress') {
            throw new https_1.HttpsError('failed-precondition', 'Delivery is not in coordination state');
        }
        if (hasDriverStartedAt(data))
            return;
        const scheduledMs = parseDeliveryScheduledMs(data);
        if (scheduledMs != null && now < scheduledMs) {
            throw new https_1.HttpsError('failed-precondition', 'Scheduled start time has not arrived');
        }
        tx.update(deliveryRef, {
            driverStartedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    });
    return { ok: true };
});
async function deleteDocumentsWhereFieldEquals(db, collectionPath, field, value) {
    const snap = await db.collection(collectionPath).where(field, '==', value).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
}
/**
 * Sender deletes their delivery listing before scheduled time (server clock).
 * Notifies assigned driver if one was approved.
 */
exports.deleteDeliveryListing = (0, https_1.onCall)({ region: TRIP_FN_REGION }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    const deliveryId = String(request.data?.deliveryId ?? '').trim();
    if (!deliveryId) {
        throw new https_1.HttpsError('invalid-argument', 'Missing deliveryId');
    }
    const db = admin.firestore();
    const deliveryRef = db.collection('deliveries').doc(deliveryId);
    const snap = await deliveryRef.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('failed-precondition', 'Delivery not found or already removed');
    }
    const data = snap.data();
    if (String(data.createdBy ?? '') !== uid) {
        throw new https_1.HttpsError('permission-denied', 'Only the sender can delete this listing');
    }
    const status = String(data.status ?? '');
    const blocked = ['completed', 'cancelled', 'expired', 'picked_up'];
    if (blocked.includes(status)) {
        throw new https_1.HttpsError('failed-precondition', 'This delivery can no longer be deleted');
    }
    if (status === 'in_progress' && hasDriverStartedAt(data)) {
        throw new https_1.HttpsError('failed-precondition', 'Cannot delete after the driver has started');
    }
    const now = Date.now();
    const scheduledMs = parseDeliveryScheduledMs(data);
    if (scheduledMs != null && now >= scheduledMs) {
        throw new https_1.HttpsError('failed-precondition', 'Cannot delete after scheduled departure time');
    }
    const assignedDriverId = typeof data.assignedDriverId === 'string' && data.assignedDriverId.trim()
        ? String(data.assignedDriverId)
        : '';
    if (assignedDriverId) {
        const [driverSnap, senderName] = await Promise.all([
            admin.firestore().collection('profiles').doc(assignedDriverId).get(),
            getDisplayName(uid),
        ]);
        const token = driverSnap.exists ? driverSnap.data()?.fcmToken : undefined;
        const title = `${senderName} ביטל/ה את פרסום המשלוח`;
        const body = 'הפרסום הוסר. אם היה קישור למשלוח — הוא אינו פעיל.';
        if (token) {
            await sendPushNotification(token, title, body, {
                type: 'DELIVERY_LISTING_DELETED',
                deliveryId,
                senderId: uid,
                driverId: assignedDriverId,
                actorName: senderName,
            });
        }
    }
    await deleteDocumentsWhereFieldEquals(db, 'notifications', 'deliveryId', deliveryId);
    await deliveryRef.delete();
    return { ok: true };
});
/**
 * Driver deletes their trip listing before departure time (server clock).
 * Notifies approved sender if any.
 */
exports.deleteTripListing = (0, https_1.onCall)({ region: TRIP_FN_REGION }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required');
    }
    const tripId = String(request.data?.tripId ?? '').trim();
    if (!tripId) {
        throw new https_1.HttpsError('invalid-argument', 'Missing tripId');
    }
    const db = admin.firestore();
    const tripRef = db.collection('trips').doc(tripId);
    const snap = await tripRef.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('failed-precondition', 'Trip not found or already removed');
    }
    const data = snap.data();
    if (String(data.driverId ?? '') !== uid) {
        throw new https_1.HttpsError('permission-denied', 'Only the driver can delete this listing');
    }
    const status = String(data.status ?? '');
    if (status !== 'active') {
        throw new https_1.HttpsError('failed-precondition', 'Only active listings can be deleted');
    }
    const now = Date.now();
    const scheduledMs = parseTripScheduledMs(data);
    if (scheduledMs != null && now >= scheduledMs) {
        throw new https_1.HttpsError('failed-precondition', 'Cannot delete after scheduled departure time');
    }
    const approvedSenderId = typeof data.approvedSenderId === 'string' && data.approvedSenderId.trim()
        ? String(data.approvedSenderId)
        : '';
    if (approvedSenderId) {
        const [senderSnap, driverName] = await Promise.all([
            admin.firestore().collection('profiles').doc(approvedSenderId).get(),
            getDisplayName(uid),
        ]);
        const token = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
        const title = `${driverName} ביטל/ה את פרסום הנסיעה`;
        const body = 'הפרסום הוסר. אם היית משובץ/ת לנסיעה — היא בוטלה.';
        if (token) {
            await sendPushNotification(token, title, body, {
                type: 'TRIP_LISTING_DELETED',
                tripId,
                driverId: uid,
                senderId: approvedSenderId,
                actorName: driverName,
            });
        }
    }
    await deleteDocumentsWhereFieldEquals(db, 'notifications', 'tripId', tripId);
    await deleteDocumentsWhereFieldEquals(db, 'deliveries', 'linkedTripId', tripId);
    await tripRef.delete();
    return { ok: true };
});
async function handleNotificationCreate(data) {
    firebase_functions_1.logger.info('New notification detected', { data });
    if (data.type === 'TRIP_INTEREST_REQUEST' && data.senderId && data.driverId && data.tripId) {
        const senderId = String(data.senderId);
        const driverId = String(data.driverId);
        const tripId = String(data.tripId);
        try {
            const [senderProfileSnap, driverProfileSnap] = await Promise.all([
                admin.firestore().collection('profiles').doc(senderId).get(),
                admin.firestore().collection('profiles').doc(driverId).get(),
            ]);
            const senderProfile = senderProfileSnap.exists
                ? senderProfileSnap.data()
                : null;
            const senderName = senderProfile?.fullNameOrCompany || 'שולח';
            const driverToken = driverProfileSnap.exists
                ? driverProfileSnap.data()?.fcmToken
                : undefined;
            if (!driverToken) {
                firebase_functions_1.logger.warn('Trip interest: driver has no fcmToken', { driverId });
                return;
            }
            const tripSnap = await admin.firestore().collection('trips').doc(tripId).get();
            const tripData = tripSnap.exists ? tripSnap.data() : null;
            const routeLabel = tripData?.origin && tripData?.destination
                ? `${tripData.origin} ← ${tripData.destination}`
                : 'נסיעה';
            await sendPushNotification(driverToken, `בקשה מ${senderName}`, `${senderName} מעוניין/ת להצטרף לנסיעה · ${routeLabel}`, {
                type: 'TRIP_INTEREST_REQUEST',
                tripId,
                senderId,
                driverId,
                actorName: senderName,
            });
            firebase_functions_1.logger.info('Trip INTEREST_REQUEST push sent to driver', { senderId, driverId, tripId });
        }
        catch (error) {
            firebase_functions_1.logger.error('Error sending trip interest push:', error);
        }
        return;
    }
    if (data.type !== 'INTEREST_REQUEST' || !data.senderId || !data.driverId || !data.deliveryId) {
        firebase_functions_1.logger.info('Notification skipped: not a handled INTEREST_REQUEST or missing IDs');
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
        await sendPushNotification(token, `בקשה מ${driverName}`, `${driverName} מעוניין/ת במשלוח שלך: ${deliveryTitle}`, {
            type: 'INTEREST_REQUEST',
            deliveryId,
            driverId,
            senderId,
            actorName: driverName,
        });
        firebase_functions_1.logger.info('Push notification sent successfully!', { senderId, driverId, deliveryId });
    }
    catch (error) {
        firebase_functions_1.logger.error('Error sending push notification:', error);
    }
}
/**
 * יצירה / עדכון / מחיקה של notifications — פוש אחד ליצירה; דחייה; ביטול / נבחר שולח אחר.
 * פונקציה אחת במקום Created + Updated + Deleted כדי לקצר זמן ניתוח בפריסה (Timeout 10s).
 */
exports.onNotificationWritten = (0, firestore_1.onDocumentWritten)({ document: 'notifications/{docId}', region: TRIP_FN_REGION }, async (event) => {
    const change = event.data;
    if (!change)
        return;
    const beforeSnap = change.before;
    const afterSnap = change.after;
    // --- יצירה: בקשת עניין במשלוח או בנסיעה ---
    if (!beforeSnap.exists && afterSnap.exists) {
        const data = afterSnap.data();
        await handleNotificationCreate(data);
        return;
    }
    // --- מחיקה: ביטול שולח או מחיקת בקשות אחרות אחרי אישור ---
    if (beforeSnap.exists && !afterSnap.exists) {
        const data = beforeSnap.data();
        if (!data || data.type !== 'TRIP_INTEREST_REQUEST' || data.status !== 'pending')
            return;
        if (!data.senderId || !data.driverId || !data.tripId)
            return;
        const senderId = String(data.senderId);
        const driverId = String(data.driverId);
        const tripId = String(data.tripId);
        try {
            const tripSnap = await admin.firestore().collection('trips').doc(tripId).get();
            const approved = tripSnap.exists
                ? tripSnap.data()?.approvedSenderId
                : undefined;
            if (approved && approved !== senderId) {
                const [senderTokenSnap, driverName] = await Promise.all([
                    admin.firestore().collection('profiles').doc(senderId).get(),
                    getDisplayName(driverId),
                ]);
                const token = senderTokenSnap.exists
                    ? senderTokenSnap.data()?.fcmToken
                    : undefined;
                if (token) {
                    await sendPushNotification(token, `עדכון מ${driverName}`, `${driverName} בחר/ה שולח אחר לנסיעה. בקשתך נסגרה.`, {
                        type: 'TRIP_INTEREST_SUPERSEDED',
                        tripId,
                        senderId,
                        driverId,
                        actorName: driverName,
                    });
                }
                firebase_functions_1.logger.info('TRIP_INTEREST_SUPERSEDED push', { senderId, tripId });
                return;
            }
            const [driverTokenSnap, senderNameForCancel] = await Promise.all([
                admin.firestore().collection('profiles').doc(driverId).get(),
                getDisplayName(senderId),
            ]);
            const driverToken = driverTokenSnap.exists
                ? driverTokenSnap.data()?.fcmToken
                : undefined;
            if (driverToken) {
                await sendPushNotification(driverToken, `ביטול מ${senderNameForCancel}`, `${senderNameForCancel} ביטל/ה את בקשת העניין · ${data.tripTitle || 'נסיעה'}`, {
                    type: 'TRIP_INTEREST_CANCELLED_BY_SENDER',
                    tripId,
                    senderId,
                    driverId,
                    actorName: senderNameForCancel,
                });
            }
            firebase_functions_1.logger.info('TRIP_INTEREST_CANCELLED_BY_SENDER push', { driverId, tripId });
        }
        catch (e) {
            firebase_functions_1.logger.error('onNotificationWritten delete', e);
        }
        return;
    }
    // --- עדכון: pending → rejected ---
    if (beforeSnap.exists && afterSnap.exists) {
        const before = beforeSnap.data();
        const after = afterSnap.data();
        if (after.type !== 'TRIP_INTEREST_REQUEST')
            return;
        if (before.status !== 'pending' || after.status !== 'rejected')
            return;
        const senderId = String(after.senderId ?? '');
        const driverId = String(after.driverId ?? '');
        const tripId = String(after.tripId ?? '');
        if (!senderId || !tripId)
            return;
        try {
            const [senderSnap, driverName] = await Promise.all([
                admin.firestore().collection('profiles').doc(senderId).get(),
                getDisplayName(driverId),
            ]);
            const token = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
            if (!token)
                return;
            await sendPushNotification(token, `דחייה מ${driverName}`, `${driverName} דחה/תה את בקשתך לנסיעה זו.`, {
                type: 'TRIP_INTEREST_REJECTED_BY_DRIVER',
                tripId,
                senderId,
                driverId,
                actorName: driverName,
            });
            firebase_functions_1.logger.info('TRIP_INTEREST_REJECTED_BY_DRIVER push', { senderId, tripId });
        }
        catch (e) {
            firebase_functions_1.logger.error('onNotificationWritten update', e);
        }
    }
});
/**
 * נהג אישר שולח — עדכון trip עם approvedSenderId → דוחף לשולח
 */
exports.onTripUpdated = (0, firestore_1.onDocumentUpdated)({ document: 'trips/{tripId}', region: TRIP_FN_REGION }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const beforeApproved = before.approvedSenderId;
    const afterApproved = after.approvedSenderId;
    if (!afterApproved || beforeApproved === afterApproved)
        return;
    const tripId = event.params.tripId;
    try {
        const senderSnap = await admin.firestore().collection('profiles').doc(afterApproved).get();
        const token = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
        if (!token) {
            firebase_functions_1.logger.warn('Trip approved: sender has no fcmToken', { senderId: afterApproved });
            return;
        }
        const driverSnap = await admin.firestore().collection('profiles').doc(after.driverId).get();
        const driverName = driverSnap.exists
            ? (driverSnap.data()?.fullNameOrCompany ?? 'נהג')
            : 'נהג';
        const routeLabel = after.origin && after.destination
            ? `${after.origin} ← ${after.destination}`
            : 'נסיעה';
        await sendPushNotification(token, `${driverName} אישר/ה את בקשתך`, `נסיעה: ${routeLabel}`, {
            type: 'TRIP_APPROVED_BY_DRIVER',
            tripId,
            senderId: String(afterApproved),
            driverId: String(after.driverId ?? ''),
            actorName: driverName,
        });
        firebase_functions_1.logger.info('TRIP_APPROVED_BY_DRIVER push sent', { tripId, senderId: afterApproved });
    }
    catch (e) {
        firebase_functions_1.logger.error('onTripUpdated push error', e);
    }
});
exports.onDeliveryUpdated = (0, firestore_1.onDocumentUpdated)({ document: 'deliveries/{deliveryId}', region: TRIP_FN_REGION }, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const deliveryId = event.params.deliveryId;
    const becameInProgress = before.status !== 'in_progress' && after.status === 'in_progress';
    const becameCompleted = before.status !== 'completed' && after.status === 'completed';
    const senderRatedNow = before.senderRatedDriver !== true && after.senderRatedDriver === true;
    const driverRatedNow = before.driverRatedSender !== true && after.driverRatedSender === true;
    const becameDriverOnTheWay = after.status === 'in_progress' &&
        !hasDriverStartedAt(before) &&
        hasDriverStartedAt(after) &&
        typeof after.assignedDriverId === 'string' &&
        typeof after.createdBy === 'string';
    if (becameDriverOnTheWay) {
        const senderId = after.createdBy;
        const driverId = after.assignedDriverId;
        try {
            const [senderSnap, driverName, deliveryTitle] = await Promise.all([
                admin.firestore().collection('profiles').doc(senderId).get(),
                getDisplayName(driverId),
                Promise.resolve(after.title || ''),
            ]);
            const senderToken = senderSnap.exists
                ? senderSnap.data()?.fcmToken
                : undefined;
            if (!senderToken) {
                firebase_functions_1.logger.warn('DRIVER_STARTED: sender has no fcmToken', { senderId, deliveryId });
            }
            else {
                await sendPushNotification(senderToken, `${driverName} בדרך`, `הנהג/ת סימן/ה "יצאתי לדרך" · משלוח: ${deliveryTitle || deliveryId}`, {
                    type: 'DRIVER_STARTED',
                    deliveryId,
                    senderId,
                    driverId,
                    actorName: driverName,
                });
                firebase_functions_1.logger.info('DRIVER_STARTED push sent', { deliveryId, senderId, driverId });
            }
        }
        catch (e) {
            firebase_functions_1.logger.error('DRIVER_STARTED push error', e);
        }
    }
    if (becameInProgress && typeof after.assignedDriverId === 'string') {
        const driverId = after.assignedDriverId;
        const senderId = typeof after.createdBy === 'string' ? after.createdBy : undefined;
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
        await sendPushNotification(driverToken, `${senderName} אישר/ה אותך`, `משלוח: ${deliveryTitle}`, {
            type: 'PROPOSAL_ACCEPTED',
            deliveryId,
            senderId,
            driverId,
            actorName: senderName,
        });
    }
    if (becameCompleted && typeof after.createdBy === 'string') {
        const assignedDriverId = typeof after.assignedDriverId === 'string' ? after.assignedDriverId : undefined;
        const [senderSnap, driverNameCompleted] = await Promise.all([
            admin.firestore().collection('profiles').doc(after.createdBy).get(),
            assignedDriverId ? getDisplayName(assignedDriverId) : Promise.resolve('נהג'),
        ]);
        const senderToken = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
        if (senderToken) {
            await sendPushNotification(senderToken, 'המשלוח נמסר בהצלחה!', `${driverNameCompleted} השלים/ה את המשלוח. היכנס לאפליקציה כדי לדרג.`, {
                type: 'DELIVERY_COMPLETED',
                deliveryId,
                ...(assignedDriverId ? { driverId: assignedDriverId, actorName: driverNameCompleted } : {}),
            });
        }
    }
    if (senderRatedNow) {
        const targetDriverId = typeof after.senderRatedDriverId === 'string'
            ? after.senderRatedDriverId
            : (typeof after.assignedDriverId === 'string' ? after.assignedDriverId : '');
        const senderId = typeof after.createdBy === 'string' ? after.createdBy : '';
        try {
            await applyRatingToProfile(targetDriverId, after.senderRatingScore);
            if (targetDriverId) {
                const [ratedSnap, senderName] = await Promise.all([
                    admin.firestore().collection('profiles').doc(targetDriverId).get(),
                    senderId ? getDisplayName(senderId) : Promise.resolve('משתמש'),
                ]);
                const ratedToken = ratedSnap.exists ? ratedSnap.data()?.fcmToken : undefined;
                if (ratedToken) {
                    await sendPushNotification(ratedToken, `${senderName} דירג/ה אותך`, 'קיבלת דירוג חדש. לחץ/י כדי לצפות באזור הביקורות בחשבון.', {
                        type: 'RATING_RECEIVED',
                        deliveryId,
                        raterUserId: senderId,
                        ratedUserId: targetDriverId,
                        ratingScore: String(after.senderRatingScore ?? ''),
                        actorName: senderName,
                        raterRole: 'sender',
                    });
                }
            }
            firebase_functions_1.logger.info('Applied sender->driver rating', {
                deliveryId,
                targetDriverId,
                score: after.senderRatingScore,
            });
        }
        catch (e) {
            firebase_functions_1.logger.error('Failed applying sender->driver rating', {
                deliveryId,
                targetDriverId,
                err: e instanceof Error ? e.message : String(e),
            });
        }
    }
    if (driverRatedNow) {
        const targetSenderId = typeof after.driverRatedSenderId === 'string'
            ? after.driverRatedSenderId
            : (typeof after.createdBy === 'string' ? after.createdBy : '');
        const driverId = typeof after.assignedDriverId === 'string' ? after.assignedDriverId : '';
        try {
            await applyRatingToProfile(targetSenderId, after.driverRatingScore);
            if (targetSenderId) {
                const [ratedSnap, driverName] = await Promise.all([
                    admin.firestore().collection('profiles').doc(targetSenderId).get(),
                    driverId ? getDisplayName(driverId) : Promise.resolve('משתמש'),
                ]);
                const ratedToken = ratedSnap.exists ? ratedSnap.data()?.fcmToken : undefined;
                if (ratedToken) {
                    await sendPushNotification(ratedToken, `${driverName} דירג/ה אותך`, 'קיבלת דירוג חדש. לחץ/י כדי לצפות באזור הביקורות בחשבון.', {
                        type: 'RATING_RECEIVED',
                        deliveryId,
                        raterUserId: driverId,
                        ratedUserId: targetSenderId,
                        ratingScore: String(after.driverRatingScore ?? ''),
                        actorName: driverName,
                        raterRole: 'driver',
                    });
                }
            }
            firebase_functions_1.logger.info('Applied driver->sender rating', {
                deliveryId,
                targetSenderId,
                score: after.driverRatingScore,
            });
        }
        catch (e) {
            firebase_functions_1.logger.error('Failed applying driver->sender rating', {
                deliveryId,
                targetSenderId,
                err: e instanceof Error ? e.message : String(e),
            });
        }
    }
});
/**
 * תזכורת לשולח ~15 דק׳ לפני זמן האיסוף המתוכנן (משלוח מאושר, נהג עדיין לא סימן יציאה).
 */
exports.onDeliveryStartReminderSchedule = (0, scheduler_1.onSchedule)({
    schedule: 'every 10 minutes',
    region: TRIP_FN_REGION,
    timeZone: 'Asia/Jerusalem',
}, async () => {
    const db = admin.firestore();
    const now = Date.now();
    const fifteenMin = 15 * 60 * 1000;
    let snap;
    try {
        snap = await db.collection('deliveries').where('status', '==', 'in_progress').get();
    }
    catch (e) {
        firebase_functions_1.logger.error('onDeliveryStartReminderSchedule query failed', e);
        return;
    }
    for (const doc of snap.docs) {
        const d = doc.data();
        if (d.driverStartedAt)
            continue;
        if (d.senderScheduleReminderSent === true)
            continue;
        const driverId = d.assignedDriverId;
        const senderId = d.createdBy;
        if (typeof driverId !== 'string' || typeof senderId !== 'string')
            continue;
        const scheduledMs = parseDeliveryScheduledMs(d);
        if (scheduledMs == null)
            continue;
        // חלון: 15 דק׳ לפני עד רגע הזמן המתוכנן
        if (now < scheduledMs - fifteenMin || now >= scheduledMs)
            continue;
        try {
            const senderSnap = await db.collection('profiles').doc(senderId).get();
            const token = senderSnap.exists ? senderSnap.data()?.fcmToken : undefined;
            const driverName = await getDisplayName(driverId);
            const title = d.title || 'משלוח';
            if (!token) {
                await doc.ref.update({
                    senderScheduleReminderSent: true,
                    senderScheduleReminderNote: 'no_sender_fcm',
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                firebase_functions_1.logger.warn('DELIVERY_START_REMINDER: no sender fcmToken', { deliveryId: doc.id, senderId });
                continue;
            }
            const minutesLeft = Math.max(1, Math.round((scheduledMs - now) / 60000));
            await sendPushNotification(token, 'זמן איסוף מתקרב', `עוד כ־${minutesLeft} דק׳ לזמן המתוכנן · ${title}. ${driverName} אמור/ה להגיע לאיסוף.`, {
                type: 'DELIVERY_START_REMINDER',
                deliveryId: doc.id,
                senderId,
                driverId,
                actorName: driverName,
            });
            await doc.ref.update({
                senderScheduleReminderSent: true,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            firebase_functions_1.logger.info('DELIVERY_START_REMINDER sent', { deliveryId: doc.id, senderId });
        }
        catch (e) {
            firebase_functions_1.logger.error('onDeliveryStartReminderSchedule doc error', {
                id: doc.id,
                err: e instanceof Error ? e.message : String(e),
            });
        }
    }
});
/**
 * Server-time sweep: expire listings that passed departure time.
 * This removes client-device clock dependence for marketplace visibility.
 */
exports.onMarketplaceExpirySweepSchedule = (0, scheduler_1.onSchedule)({
    schedule: 'every 10 minutes',
    region: TRIP_FN_REGION,
    timeZone: 'Asia/Jerusalem',
}, async () => {
    const db = admin.firestore();
    const now = Date.now();
    const batchSize = 350;
    let expiredDeliveries = 0;
    let expiredTrips = 0;
    try {
        const deliveriesSnap = await db
            .collection('deliveries')
            .where('status', 'in', ['pending', 'active', 'rescue_pending'])
            .limit(batchSize)
            .get();
        for (const doc of deliveriesSnap.docs) {
            const d = doc.data();
            if (typeof d.assignedDriverId === 'string' && d.assignedDriverId.trim())
                continue;
            const scheduledMs = parseDeliveryScheduledMs(d);
            if (scheduledMs == null || now <= scheduledMs)
                continue;
            await doc.ref.update({
                status: 'expired',
                expiredAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            expiredDeliveries += 1;
        }
    }
    catch (e) {
        firebase_functions_1.logger.error('onMarketplaceExpirySweepSchedule deliveries query failed', e);
    }
    try {
        const tripsSnap = await db
            .collection('trips')
            .where('status', '==', 'active')
            .limit(batchSize)
            .get();
        for (const doc of tripsSnap.docs) {
            const d = doc.data();
            const scheduledMs = parseTripScheduledMs(d);
            if (scheduledMs == null || now <= scheduledMs)
                continue;
            await doc.ref.update({
                status: 'expired',
                expiredAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            expiredTrips += 1;
        }
    }
    catch (e) {
        firebase_functions_1.logger.error('onMarketplaceExpirySweepSchedule trips query failed', e);
    }
    firebase_functions_1.logger.info('onMarketplaceExpirySweepSchedule completed', {
        expiredDeliveries,
        expiredTrips,
    });
});
// --- PayMe marketplace payments (skeleton; see `src/payments/`) ---
var payments_1 = require("./payments");
Object.defineProperty(exports, "paymentsEscrowCreateAuthorization", { enumerable: true, get: function () { return payments_1.paymentsEscrowCreateAuthorization; } });
Object.defineProperty(exports, "paymentsConnectBeginDriverOnboarding", { enumerable: true, get: function () { return payments_1.paymentsConnectBeginDriverOnboarding; } });
Object.defineProperty(exports, "paymentsFinalizeDeliveryCaptureAndPayout", { enumerable: true, get: function () { return payments_1.paymentsFinalizeDeliveryCaptureAndPayout; } });
Object.defineProperty(exports, "paymentsPlanRescuePayoutSplit", { enumerable: true, get: function () { return payments_1.paymentsPlanRescuePayoutSplit; } });
//# sourceMappingURL=index.js.map