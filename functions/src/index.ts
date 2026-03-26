import * as admin from 'firebase-admin';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';

admin.initializeApp();

const ANDROID_CHANNEL_ID = 'fcm_fallback_notification_channel';

async function sendPushNotification(token: string, title: string, body: string, data: Record<string, string> = {}) {
  if (!token) return;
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

export const onNotificationCreated = onDocumentCreated(
  {
    document: 'notifications/{docId}',
    region: 'us-central1', // וודא שזה ה-Region שמופיע לך ב-Firebase Console
  },
  async (event) => {
    const snap = event.data;
    if (!snap) {
      logger.error('No data found in the snapshot');
      return;
    }

    const data = snap.data() as {
      type?: string;
      senderId?: string;
      driverId?: string;
      deliveryId?: string;
    };

    logger.info('New notification detected', { data });

    // בדיקה שמדובר בבקשת התעניינות וכל ה-IDs קיימים
    if (data.type !== 'INTEREST_REQUEST' || !data.senderId || !data.driverId || !data.deliveryId) {
      logger.info('Notification skipped: not an INTEREST_REQUEST or missing IDs');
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

      const notificationTitle = `${driverName} מעוניין במשלוח שלך: ${deliveryTitle}`;
      const notificationBody = 'כנס לפרטים ותראה את ההצעה.';

      await sendPushNotification(token, notificationTitle, notificationBody, {
        type: 'INTEREST_REQUEST',
        deliveryId,
        driverId,
        senderId,
      });

      logger.info('Push notification sent successfully!', { senderId, driverId, deliveryId });
    } catch (error) {
      logger.error('Error sending push notification:', error);
    }
  }
);

export const onDeliveryUpdated = onDocumentUpdated('deliveries/{deliveryId}', async (event) => {
  const before = event.data?.before.data() as Record<string, unknown> | undefined;
  const after = event.data?.after.data() as Record<string, unknown> | undefined;
  if (!before || !after) return;

  const becameInProgress = before.status !== 'in_progress' && after.status === 'in_progress';
  const becameCompleted = before.status !== 'completed' && after.status === 'completed';

  if (becameInProgress && typeof after.assignedDriverId === 'string') {
    const driverId = after.assignedDriverId;
    const senderId = typeof after.createdBy === 'string' ? after.createdBy : undefined;
    const deliveryId = event.params.deliveryId;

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
      'ההצעה שלך התקבלה!',
      `${senderName} אישר אותך למשלוח ${deliveryTitle}`,
      {
        type: 'PROPOSAL_ACCEPTED',
        deliveryId,
        senderId,
        driverId,
      }
    );
  }

  if (becameCompleted && typeof after.createdBy === 'string') {
    const senderSnap = await admin.firestore().collection('profiles').doc(after.createdBy).get();
    const senderToken = senderSnap.exists ? (senderSnap.data()?.fcmToken as string | undefined) : undefined;
    if (senderToken) {
      await sendPushNotification(
        senderToken,
        'המשלוח נמסר בהצלחה!',
        'המשלוח שלך הגיע ליעדו. היכנס לאפליקציה כדי לדרג את הנהג.',
        { type: 'DELIVERY_COMPLETED', deliveryId: event.params.deliveryId }
      );
    }
  }
});
