type PushData = Record<string, string>;

/**
 * Best-effort client push sender.
 * If server key is missing, this function warns and returns false without throwing.
 */
export async function sendPushNotification(
  token: string,
  title: string,
  body: string,
  data: PushData = {},
): Promise<boolean> {
  if (!token) {
    console.warn('[PUSH] Missing recipient fcmToken, skipping push send.');
    return false;
  }

  const serverKey = process.env.FCM_SERVER_KEY || process.env.EXPO_PUBLIC_FCM_SERVER_KEY;
  if (!serverKey) {
    console.warn('[PUSH] FCM server key missing on client env; skipping push send.');
    return false;
  }

  try {
    const response = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        Authorization: `key=${serverKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        priority: 'high',
        notification: { title, body },
        data: { ...data, pushTitle: title, pushBody: body },
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      console.warn('[PUSH] Send failed:', response.status, text);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('[PUSH] sendPushNotification threw:', error);
    return false;
  }
}
