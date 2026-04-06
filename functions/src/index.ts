import * as admin from 'firebase-admin';
import { onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { DateTime } from 'luxon';

if (!admin.apps.length) {
  admin.initializeApp();
}

const ANDROID_CHANNEL_ID = 'fcm_fallback_notification_channel';
const TRIP_FN_REGION = 'us-central1';

/** שם תצוגה מפרופיל — לשימוש בכותרות ובגוף הפוש */
/** Pickup window from delivery fields (Israel local, same as app). */
function parseDeliveryScheduledMs(data: Record<string, unknown>): number | null {
  const dateStr = data.date as string | undefined;
  const timeStr = (data.tripDepartureTime || data.departureTime) as string | undefined;
  if (!dateStr || !timeStr) return null;
  const dm = dateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const day = parseInt(dm[1], 10);
  const month = parseInt(dm[2], 10);
  const year = parseInt(dm[3], 10);
  const hour = parseInt(tm[1], 10);
  const minute = parseInt(tm[2], 10);
  const dt = DateTime.fromObject(
    { year, month, day, hour, minute, second: 0, millisecond: 0 },
    { zone: 'Asia/Jerusalem' },
  );
  if (!dt.isValid) return null;
  return dt.toMillis();
}

function parseTripScheduledMs(data: Record<string, unknown>): number | null {
  const dateStr = data.departureDate as string | undefined;
  const timeStr = data.departureTime as string | undefined;
  if (!dateStr || !timeStr) return null;
  const dm = dateStr.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const day = parseInt(dm[1], 10);
  const month = parseInt(dm[2], 10);
  const year = parseInt(dm[3], 10);
  const hour = parseInt(tm[1], 10);
  const minute = parseInt(tm[2], 10);
  const dt = DateTime.fromObject(
    { year, month, day, hour, minute, second: 0, millisecond: 0 },
    { zone: 'Asia/Jerusalem' },
  );
  if (!dt.isValid) return null;
  return dt.toMillis();
}

function hasDriverStartedAt(data: Record<string, unknown> | undefined): boolean {
  if (!data) return false;
  const v = data.driverStartedAt;
  if (v == null) return false;
  if (typeof v === 'object' && v !== null && 'seconds' in v) return true;
  if (typeof v === 'object' && v !== null && '_seconds' in v) return true;
  return false;
}

async function getDisplayName(uid: string): Promise<string> {
  if (!uid) return 'משתמש';
  try {
    const snap = await admin.firestore().collection('profiles').doc(uid).get();
    if (!snap.exists) return 'משתמש';
    const n = (snap.data() as { fullNameOrCompany?: string })?.fullNameOrCompany;
    const s = n != null ? String(n).trim() : '';
    return s || 'משתמש';
  } catch {
    return 'משתמש';
  }
}

async function sendPushNotification(token: string, title: string, body: string, data: Record<string, string> = {}) {
  if (!token) return;
  /** גם ב־data כדי ש־onMessage בפרונט יקבל כותרת/גוף גם כש־notification לא מגיע ל־JS */
  const dataPayload: Record<string, string> = {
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

async function applyRatingToProfile(targetUid: string, scoreRaw: unknown): Promise<void> {
  const score = Number(scoreRaw);
  if (!targetUid || !Number.isFinite(score) || score < 1 || score > 5) return;

  const profileRef = admin.firestore().collection('profiles').doc(targetUid);
  await admin.firestore().runTransaction(async (tx) => {
    const profileSnap = await tx.get(profileRef);
    const profileData = profileSnap.exists
      ? (profileSnap.data() as { ratingSum?: number; ratingCount?: number })
      : {};
    const currentSum = Number(profileData?.ratingSum ?? 0);
    const currentCount = Number(profileData?.ratingCount ?? 0);
    const nextSum = currentSum + score;
    const nextCount = currentCount + 1;
    const nextAvg = nextCount > 0 ? nextSum / nextCount : 0;

    tx.set(
      profileRef,
      {
        ratingSum: nextSum,
        ratingCount: nextCount,
        averageRating: nextAvg,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}

/**
 * Driver marks start-time with server-authoritative schedule validation.
 * Prevents bypass via device clock tampering.
 */
export const deliveryMarkDriverStarted = onCall(
  { region: TRIP_FN_REGION },
  async (request: CallableRequest<{ deliveryId?: string }>) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }
    const deliveryId = String(request.data?.deliveryId ?? '').trim();
    if (!deliveryId) {
      throw new HttpsError('invalid-argument', 'Missing deliveryId');
    }

    const db = admin.firestore();
    const deliveryRef = db.collection('deliveries').doc(deliveryId);
    const now = Date.now();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(deliveryRef);
      if (!snap.exists) {
        throw new HttpsError('failed-precondition', 'Delivery not found or already removed');
      }
      const data = snap.data() as Record<string, unknown>;
      const assignedDriverId = typeof data.assignedDriverId === 'string' ? data.assignedDriverId : '';
      if (assignedDriverId !== uid) {
        throw new HttpsError('permission-denied', 'Only assigned driver can mark started');
      }
      const status = typeof data.status === 'string' ? data.status : '';
      if (status !== 'in_progress') {
        throw new HttpsError('failed-precondition', 'Delivery is not in coordination state');
      }
      if (hasDriverStartedAt(data)) return;

      const scheduledMs = parseDeliveryScheduledMs(data);
      if (scheduledMs != null && now < scheduledMs) {
        throw new HttpsError('failed-precondition', 'Scheduled start time has not arrived');
      }

      tx.update(deliveryRef, {
        driverStartedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    return { ok: true };
  },
);

async function deleteDocumentsWhereFieldEquals(
  db: admin.firestore.Firestore,
  collectionPath: string,
  field: string,
  value: string,
): Promise<void> {
  const snap = await db.collection(collectionPath).where(field, '==', value).get();
  await Promise.all(snap.docs.map((d) => d.ref.delete()));
}

/**
 * Sender deletes their delivery listing before scheduled time (server clock).
 * Notifies assigned driver if one was approved.
 */
export const deleteDeliveryListing = onCall(
  { region: TRIP_FN_REGION },
  async (request: CallableRequest<{ deliveryId?: string }>) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }
    const deliveryId = String(request.data?.deliveryId ?? '').trim();
    if (!deliveryId) {
      throw new HttpsError('invalid-argument', 'Missing deliveryId');
    }

    const db = admin.firestore();
    const deliveryRef = db.collection('deliveries').doc(deliveryId);
    const snap = await deliveryRef.get();
    if (!snap.exists) {
      throw new HttpsError('failed-precondition', 'Delivery not found or already removed');
    }
    const data = snap.data() as Record<string, unknown>;
    if (String(data.createdBy ?? '') !== uid) {
      throw new HttpsError('permission-denied', 'Only the sender can delete this listing');
    }

    const status = String(data.status ?? '');
    const blocked = ['completed', 'cancelled', 'expired', 'picked_up'];
    if (blocked.includes(status)) {
      throw new HttpsError('failed-precondition', 'This delivery can no longer be deleted');
    }
    if (status === 'in_progress' && hasDriverStartedAt(data)) {
      throw new HttpsError('failed-precondition', 'Cannot delete after the driver has started');
    }

    const now = Date.now();
    const scheduledMs = parseDeliveryScheduledMs(data);
    if (scheduledMs != null && now >= scheduledMs) {
      throw new HttpsError('failed-precondition', 'Cannot delete after scheduled departure time');
    }

    const assignedDriverId =
      typeof data.assignedDriverId === 'string' && data.assignedDriverId.trim()
        ? String(data.assignedDriverId)
        : '';
    if (assignedDriverId) {
      const [driverSnap, senderName] = await Promise.all([
        admin.firestore().collection('profiles').doc(assignedDriverId).get(),
        getDisplayName(uid),
      ]);
      const token = driverSnap.exists ? (driverSnap.data()?.fcmToken as string | undefined) : undefined;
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
  },
);

/**
 * Driver deletes their trip listing before departure time (server clock).
 * Notifies approved sender if any.
 */
export const deleteTripListing = onCall(
  { region: TRIP_FN_REGION },
  async (request: CallableRequest<{ tripId?: string }>) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }
    const tripId = String(request.data?.tripId ?? '').trim();
    if (!tripId) {
      throw new HttpsError('invalid-argument', 'Missing tripId');
    }

    const db = admin.firestore();
    const tripRef = db.collection('trips').doc(tripId);
    const snap = await tripRef.get();
    if (!snap.exists) {
      throw new HttpsError('failed-precondition', 'Trip not found or already removed');
    }
    const data = snap.data() as Record<string, unknown>;
    if (String(data.driverId ?? '') !== uid) {
      throw new HttpsError('permission-denied', 'Only the driver can delete this listing');
    }

    const status = String(data.status ?? '');
    if (status !== 'active') {
      throw new HttpsError('failed-precondition', 'Only active listings can be deleted');
    }

    const now = Date.now();
    const scheduledMs = parseTripScheduledMs(data);
    if (scheduledMs != null && now >= scheduledMs) {
      throw new HttpsError('failed-precondition', 'Cannot delete after scheduled departure time');
    }

    const approvedSenderId =
      typeof data.approvedSenderId === 'string' && data.approvedSenderId.trim()
        ? String(data.approvedSenderId)
        : '';
    if (approvedSenderId) {
      const [senderSnap, driverName] = await Promise.all([
        admin.firestore().collection('profiles').doc(approvedSenderId).get(),
        getDisplayName(uid),
      ]);
      const token = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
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
  },
);

async function handleNotificationCreate(data: {
  type?: string;
  senderId?: string;
  driverId?: string;
  deliveryId?: string;
  tripId?: string;
}): Promise<void> {
  logger.info('New notification detected', { data });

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
        ? (senderProfileSnap.data() as { fullNameOrCompany?: string; fcmToken?: string })
        : null;
      const senderName = senderProfile?.fullNameOrCompany || 'שולח';

      const driverToken = driverProfileSnap.exists
        ? (driverProfileSnap.data()?.fcmToken as string | undefined)
        : undefined;
      if (!driverToken) {
        logger.warn('Trip interest: driver has no fcmToken', { driverId });
        return;
      }

      const tripSnap = await admin.firestore().collection('trips').doc(tripId).get();
      const tripData = tripSnap.exists ? (tripSnap.data() as { origin?: string; destination?: string }) : null;
      const routeLabel =
        tripData?.origin && tripData?.destination
          ? `${tripData.origin} ← ${tripData.destination}`
          : 'נסיעה';

      await sendPushNotification(
        driverToken,
        `בקשה מ${senderName}`,
        `${senderName} מעוניין/ת להצטרף לנסיעה · ${routeLabel}`,
        {
          type: 'TRIP_INTEREST_REQUEST',
          tripId,
          senderId,
          driverId,
          actorName: senderName,
        },
      );

      logger.info('Trip INTEREST_REQUEST push sent to driver', { senderId, driverId, tripId });
    } catch (error) {
      logger.error('Error sending trip interest push:', error);
    }
    return;
  }

  if (data.type !== 'INTEREST_REQUEST' || !data.senderId || !data.driverId || !data.deliveryId) {
    logger.info('Notification skipped: not a handled INTEREST_REQUEST or missing IDs');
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
      logger.warn('Sender profile missing in "profiles" collection', { senderId });
      return;
    }

    const senderProfile = senderProfileSnap.data() as { fcmToken?: string };
    const token = senderProfile?.fcmToken;
    if (!token) {
      logger.warn('Sender found but has no fcmToken', { senderId });
      return;
    }

    const driverProfile = driverProfileSnap.exists
      ? (driverProfileSnap.data() as { fullNameOrCompany?: string })
      : null;
    const driverName = driverProfile?.fullNameOrCompany || 'נהג';

    const deliveryData = deliverySnap.exists ? (deliverySnap.data() as { title?: string }) : null;
    const deliveryTitle = deliveryData?.title || '';

    await sendPushNotification(
      token,
      `בקשה מ${driverName}`,
      `${driverName} מעוניין/ת במשלוח שלך: ${deliveryTitle}`,
      {
        type: 'INTEREST_REQUEST',
        deliveryId,
        driverId,
        senderId,
        actorName: driverName,
      },
    );

    logger.info('Push notification sent successfully!', { senderId, driverId, deliveryId });
  } catch (error) {
    logger.error('Error sending push notification:', error);
  }
}

/**
 * יצירה / עדכון / מחיקה של notifications — פוש אחד ליצירה; דחייה; ביטול / נבחר שולח אחר.
 * פונקציה אחת במקום Created + Updated + Deleted כדי לקצר זמן ניתוח בפריסה (Timeout 10s).
 */
export const onNotificationWritten = onDocumentWritten(
  { document: 'notifications/{docId}', region: TRIP_FN_REGION },
  async (event) => {
    const change = event.data;
    if (!change) return;

    const beforeSnap = change.before;
    const afterSnap = change.after;

    // --- יצירה: בקשת עניין במשלוח או בנסיעה ---
    if (!beforeSnap.exists && afterSnap.exists) {
      const data = afterSnap.data() as {
        type?: string;
        senderId?: string;
        driverId?: string;
        deliveryId?: string;
        tripId?: string;
      };
      await handleNotificationCreate(data);
      return;
    }

    // --- מחיקה: ביטול שולח או מחיקת בקשות אחרות אחרי אישור ---
    if (beforeSnap.exists && !afterSnap.exists) {
      const data = beforeSnap.data() as {
        type?: string;
        status?: string;
        senderId?: string;
        driverId?: string;
        tripId?: string;
        tripTitle?: string;
      };
      if (!data || data.type !== 'TRIP_INTEREST_REQUEST' || data.status !== 'pending') return;
      if (!data.senderId || !data.driverId || !data.tripId) return;

      const senderId = String(data.senderId);
      const driverId = String(data.driverId);
      const tripId = String(data.tripId);

      try {
        const tripSnap = await admin.firestore().collection('trips').doc(tripId).get();
        const approved = tripSnap.exists
          ? ((tripSnap.data() as { approvedSenderId?: string })?.approvedSenderId as string | undefined)
          : undefined;

        if (approved && approved !== senderId) {
          const [senderTokenSnap, driverName] = await Promise.all([
            admin.firestore().collection('profiles').doc(senderId).get(),
            getDisplayName(driverId),
          ]);
          const token = senderTokenSnap.exists
            ? (senderTokenSnap.data()?.fcmToken as string | undefined)
            : undefined;
          if (token) {
            await sendPushNotification(
              token,
              `עדכון מ${driverName}`,
              `${driverName} בחר/ה שולח אחר לנסיעה. בקשתך נסגרה.`,
              {
                type: 'TRIP_INTEREST_SUPERSEDED',
                tripId,
                senderId,
                driverId,
                actorName: driverName,
              },
            );
          }
          logger.info('TRIP_INTEREST_SUPERSEDED push', { senderId, tripId });
          return;
        }

        const [driverTokenSnap, senderNameForCancel] = await Promise.all([
          admin.firestore().collection('profiles').doc(driverId).get(),
          getDisplayName(senderId),
        ]);
        const driverToken = driverTokenSnap.exists
          ? (driverTokenSnap.data()?.fcmToken as string | undefined)
          : undefined;
        if (driverToken) {
          await sendPushNotification(
            driverToken,
            `ביטול מ${senderNameForCancel}`,
            `${senderNameForCancel} ביטל/ה את בקשת העניין · ${data.tripTitle || 'נסיעה'}`,
            {
              type: 'TRIP_INTEREST_CANCELLED_BY_SENDER',
              tripId,
              senderId,
              driverId,
              actorName: senderNameForCancel,
            },
          );
        }
        logger.info('TRIP_INTEREST_CANCELLED_BY_SENDER push', { driverId, tripId });
      } catch (e) {
        logger.error('onNotificationWritten delete', e);
      }
      return;
    }

    // --- עדכון: pending → rejected ---
    if (beforeSnap.exists && afterSnap.exists) {
      const before = beforeSnap.data() as Record<string, unknown>;
      const after = afterSnap.data() as Record<string, unknown>;
      if (after.type !== 'TRIP_INTEREST_REQUEST') return;
      if (before.status !== 'pending' || after.status !== 'rejected') return;

      const senderId = String(after.senderId ?? '');
      const driverId = String(after.driverId ?? '');
      const tripId = String(after.tripId ?? '');
      if (!senderId || !tripId) return;

      try {
        const [senderSnap, driverName] = await Promise.all([
          admin.firestore().collection('profiles').doc(senderId).get(),
          getDisplayName(driverId),
        ]);
        const token = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
        if (!token) return;

        await sendPushNotification(
          token,
          `דחייה מ${driverName}`,
          `${driverName} דחה/תה את בקשתך לנסיעה זו.`,
          {
            type: 'TRIP_INTEREST_REJECTED_BY_DRIVER',
            tripId,
            senderId,
            driverId,
            actorName: driverName,
          },
        );
        logger.info('TRIP_INTEREST_REJECTED_BY_DRIVER push', { senderId, tripId });
      } catch (e) {
        logger.error('onNotificationWritten update', e);
      }
    }
  },
);

/**
 * נהג אישר שולח — עדכון trip עם approvedSenderId → דוחף לשולח
 */
export const onTripUpdated = onDocumentUpdated(
  { document: 'trips/{tripId}', region: TRIP_FN_REGION },
  async (event) => {
    const before = event.data?.before.data() as Record<string, unknown> | undefined;
    const after = event.data?.after.data() as Record<string, unknown> | undefined;
    if (!before || !after) return;

    const beforeApproved = before.approvedSenderId as string | undefined;
    const afterApproved = after.approvedSenderId as string | undefined;
    if (!afterApproved || beforeApproved === afterApproved) return;

    const tripId = event.params.tripId as string;
    try {
      const senderSnap = await admin.firestore().collection('profiles').doc(afterApproved).get();
      const token = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
      if (!token) {
        logger.warn('Trip approved: sender has no fcmToken', { senderId: afterApproved });
        return;
      }

      const driverSnap = await admin.firestore().collection('profiles').doc(after.driverId as string).get();
      const driverName = driverSnap.exists
        ? ((driverSnap.data() as { fullNameOrCompany?: string })?.fullNameOrCompany ?? 'נהג')
        : 'נהג';

      const routeLabel =
        after.origin && after.destination
          ? `${after.origin} ← ${after.destination}`
          : 'נסיעה';

      await sendPushNotification(
        token,
        `${driverName} אישר/ה את בקשתך`,
        `נסיעה: ${routeLabel}`,
        {
          type: 'TRIP_APPROVED_BY_DRIVER',
          tripId,
          senderId: String(afterApproved),
          driverId: String(after.driverId ?? ''),
          actorName: driverName,
        },
      );
      logger.info('TRIP_APPROVED_BY_DRIVER push sent', { tripId, senderId: afterApproved });
    } catch (e) {
      logger.error('onTripUpdated push error', e);
    }
  },
);

export const onDeliveryUpdated = onDocumentUpdated(
  { document: 'deliveries/{deliveryId}', region: TRIP_FN_REGION },
  async (event) => {
  const before = event.data?.before.data() as Record<string, unknown> | undefined;
  const after = event.data?.after.data() as Record<string, unknown> | undefined;
  if (!before || !after) return;

  const deliveryId = event.params.deliveryId as string;

  const becameInProgress = before.status !== 'in_progress' && after.status === 'in_progress';
  const becameCompleted = before.status !== 'completed' && after.status === 'completed';
  const senderRatedNow = before.senderRatedDriver !== true && after.senderRatedDriver === true;
  const driverRatedNow = before.driverRatedSender !== true && after.driverRatedSender === true;
  const becameDriverOnTheWay =
    after.status === 'in_progress' &&
    !hasDriverStartedAt(before) &&
    hasDriverStartedAt(after) &&
    typeof after.assignedDriverId === 'string' &&
    typeof after.createdBy === 'string';

  if (becameDriverOnTheWay) {
    const senderId = after.createdBy as string;
    const driverId = after.assignedDriverId as string;
    try {
      const [senderSnap, driverName, deliveryTitle] = await Promise.all([
        admin.firestore().collection('profiles').doc(senderId).get(),
        getDisplayName(driverId),
        Promise.resolve((after.title as string | undefined) || ''),
      ]);
      const senderToken = senderSnap.exists
        ? (senderSnap.data()?.fcmToken as string | undefined)
        : undefined;
      if (!senderToken) {
        logger.warn('DRIVER_STARTED: sender has no fcmToken', { senderId, deliveryId });
      } else {
        await sendPushNotification(
          senderToken,
          `${driverName} בדרך`,
          `הנהג/ת סימן/ה "יצאתי לדרך" · משלוח: ${deliveryTitle || deliveryId}`,
          {
            type: 'DRIVER_STARTED',
            deliveryId,
            senderId,
            driverId,
            actorName: driverName,
          },
        );
        logger.info('DRIVER_STARTED push sent', { deliveryId, senderId, driverId });
      }
    } catch (e) {
      logger.error('DRIVER_STARTED push error', e);
    }
  }

  if (becameInProgress && typeof after.assignedDriverId === 'string') {
    const driverId = after.assignedDriverId;
    const senderId = typeof after.createdBy === 'string' ? after.createdBy : undefined;
    if (!senderId) return;

    const [driverSnap, senderSnap, deliverySnap] = await Promise.all([
      admin.firestore().collection('profiles').doc(driverId).get(),
      admin.firestore().collection('profiles').doc(senderId).get(),
      admin.firestore().collection('deliveries').doc(deliveryId).get(),
    ]);

    const driverToken = driverSnap.exists ? (driverSnap.data()?.fcmToken as string | undefined) : undefined;
    if (!driverToken) return;

    const senderProfile = senderSnap.exists
      ? (senderSnap.data() as { fullNameOrCompany?: string })
      : null;
    const senderName = senderProfile?.fullNameOrCompany || 'השולח';

    const deliveryData = deliverySnap.exists ? (deliverySnap.data() as { title?: string }) : null;
    const deliveryTitle = deliveryData?.title || '';

    await sendPushNotification(
      driverToken,
      `${senderName} אישר/ה אותך`,
      `משלוח: ${deliveryTitle}`,
      {
        type: 'PROPOSAL_ACCEPTED',
        deliveryId,
        senderId,
        driverId,
        actorName: senderName,
      }
    );
  }

  if (becameCompleted && typeof after.createdBy === 'string') {
    const assignedDriverId =
      typeof after.assignedDriverId === 'string' ? after.assignedDriverId : undefined;
    const [senderSnap, driverNameCompleted] = await Promise.all([
      admin.firestore().collection('profiles').doc(after.createdBy).get(),
      assignedDriverId ? getDisplayName(assignedDriverId) : Promise.resolve('נהג'),
    ]);
    const senderToken = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
    if (senderToken) {
      await sendPushNotification(
        senderToken,
        'המשלוח נמסר בהצלחה!',
        `${driverNameCompleted} השלים/ה את המשלוח. היכנס לאפליקציה כדי לדרג.`,
        {
          type: 'DELIVERY_COMPLETED',
          deliveryId,
          ...(assignedDriverId ? { driverId: assignedDriverId, actorName: driverNameCompleted } : {}),
        }
      );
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
        const ratedToken = ratedSnap.exists ? (ratedSnap.data()?.fcmToken as string | undefined) : undefined;
        if (ratedToken) {
          await sendPushNotification(
            ratedToken,
            `${senderName} דירג/ה אותך`,
            'קיבלת דירוג חדש. לחץ/י כדי לצפות באזור הביקורות בחשבון.',
            {
              type: 'RATING_RECEIVED',
              deliveryId,
              raterUserId: senderId,
              ratedUserId: targetDriverId,
              ratingScore: String(after.senderRatingScore ?? ''),
              actorName: senderName,
              raterRole: 'sender',
            },
          );
        }
      }
      logger.info('Applied sender->driver rating', {
        deliveryId,
        targetDriverId,
        score: after.senderRatingScore,
      });
    } catch (e) {
      logger.error('Failed applying sender->driver rating', {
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
        const ratedToken = ratedSnap.exists ? (ratedSnap.data()?.fcmToken as string | undefined) : undefined;
        if (ratedToken) {
          await sendPushNotification(
            ratedToken,
            `${driverName} דירג/ה אותך`,
            'קיבלת דירוג חדש. לחץ/י כדי לצפות באזור הביקורות בחשבון.',
            {
              type: 'RATING_RECEIVED',
              deliveryId,
              raterUserId: driverId,
              ratedUserId: targetSenderId,
              ratingScore: String(after.driverRatingScore ?? ''),
              actorName: driverName,
              raterRole: 'driver',
            },
          );
        }
      }
      logger.info('Applied driver->sender rating', {
        deliveryId,
        targetSenderId,
        score: after.driverRatingScore,
      });
    } catch (e) {
      logger.error('Failed applying driver->sender rating', {
        deliveryId,
        targetSenderId,
        err: e instanceof Error ? e.message : String(e),
      });
    }
  }
  },
);

/**
 * תזכורת לשולח ~15 דק׳ לפני זמן האיסוף המתוכנן (משלוח מאושר, נהג עדיין לא סימן יציאה).
 */
export const onDeliveryStartReminderSchedule = onSchedule(
  {
    schedule: 'every 10 minutes',
    region: TRIP_FN_REGION,
    timeZone: 'Asia/Jerusalem',
  },
  async () => {
    const db = admin.firestore();
    const now = Date.now();
    const fifteenMin = 15 * 60 * 1000;

    let snap;
    try {
      snap = await db.collection('deliveries').where('status', '==', 'in_progress').get();
    } catch (e) {
      logger.error('onDeliveryStartReminderSchedule query failed', e);
      return;
    }

    for (const doc of snap.docs) {
      const d = doc.data() as Record<string, unknown>;
      if (d.driverStartedAt) continue;
      if (d.senderScheduleReminderSent === true) continue;
      const driverId = d.assignedDriverId;
      const senderId = d.createdBy;
      if (typeof driverId !== 'string' || typeof senderId !== 'string') continue;

      const scheduledMs = parseDeliveryScheduledMs(d);
      if (scheduledMs == null) continue;

      // חלון: 15 דק׳ לפני עד רגע הזמן המתוכנן
      if (now < scheduledMs - fifteenMin || now >= scheduledMs) continue;

      try {
        const senderSnap = await db.collection('profiles').doc(senderId).get();
        const token = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
        const driverName = await getDisplayName(driverId);
        const title = (d.title as string | undefined) || 'משלוח';

        if (!token) {
          await doc.ref.update({
            senderScheduleReminderSent: true,
            senderScheduleReminderNote: 'no_sender_fcm',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          logger.warn('DELIVERY_START_REMINDER: no sender fcmToken', { deliveryId: doc.id, senderId });
          continue;
        }

        const minutesLeft = Math.max(1, Math.round((scheduledMs - now) / 60000));
        await sendPushNotification(
          token,
          'זמן איסוף מתקרב',
          `עוד כ־${minutesLeft} דק׳ לזמן המתוכנן · ${title}. ${driverName} אמור/ה להגיע לאיסוף.`,
          {
            type: 'DELIVERY_START_REMINDER',
            deliveryId: doc.id,
            senderId,
            driverId,
            actorName: driverName,
          },
        );

        await doc.ref.update({
          senderScheduleReminderSent: true,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        logger.info('DELIVERY_START_REMINDER sent', { deliveryId: doc.id, senderId });
      } catch (e) {
        logger.error('onDeliveryStartReminderSchedule doc error', {
          id: doc.id,
          err: e instanceof Error ? e.message : String(e),
        });
      }
    }
  },
);

/**
 * Server-time sweep: expire listings that passed departure time.
 * This removes client-device clock dependence for marketplace visibility.
 */
export const onMarketplaceExpirySweepSchedule = onSchedule(
  {
    schedule: 'every 10 minutes',
    region: TRIP_FN_REGION,
    timeZone: 'Asia/Jerusalem',
  },
  async () => {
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
        const d = doc.data() as Record<string, unknown>;
        if (typeof d.assignedDriverId === 'string' && d.assignedDriverId.trim()) continue;
        const scheduledMs = parseDeliveryScheduledMs(d);
        if (scheduledMs == null || now <= scheduledMs) continue;
        await doc.ref.update({
          status: 'expired',
          expiredAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        expiredDeliveries += 1;
      }
    } catch (e) {
      logger.error('onMarketplaceExpirySweepSchedule deliveries query failed', e);
    }

    try {
      const tripsSnap = await db
        .collection('trips')
        .where('status', '==', 'active')
        .limit(batchSize)
        .get();

      for (const doc of tripsSnap.docs) {
        const d = doc.data() as Record<string, unknown>;
        const scheduledMs = parseTripScheduledMs(d);
        if (scheduledMs == null || now <= scheduledMs) continue;
        await doc.ref.update({
          status: 'expired',
          expiredAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        expiredTrips += 1;
      }
    } catch (e) {
      logger.error('onMarketplaceExpirySweepSchedule trips query failed', e);
    }

    logger.info('onMarketplaceExpirySweepSchedule completed', {
      expiredDeliveries,
      expiredTrips,
    });
  },
);

// --- PayMe marketplace payments (skeleton; see `src/payments/`) ---
export {
  paymentsEscrowCreateAuthorization,
  paymentsConnectBeginDriverOnboarding,
  paymentsFinalizeDeliveryCaptureAndPayout,
  paymentsPlanRescuePayoutSplit,
} from './payments';
