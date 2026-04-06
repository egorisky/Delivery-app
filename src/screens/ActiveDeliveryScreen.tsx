import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Alert,
  ScrollView,
  ActivityIndicator,
  PermissionsAndroid,
  Platform,
  TextInput,
} from 'react-native';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { sendPushNotification } from '../services/sendPushNotification';
import { getExpectedPinDigits } from '../utils/deliveryCode';
import Geolocation from 'react-native-geolocation-service';

export default function ActiveDeliveryScreen({ route, navigation }: any) {
  const { deliveryId } = route.params;
  const [delivery, setDelivery] = useState<any>(null);
  const [completing, setCompleting] = useState(false);
  const [rescuing, setRescuing] = useState(false);
  const [inputPin, setInputPin] = useState('');

  useEffect(() => {
    const unsubscribe = firestore()
      .collection('deliveries')
      .doc(deliveryId)
      .onSnapshot(doc => {
        if (doc.exists) setDelivery({ id: doc.id, ...doc.data() });
      });
    return () => unsubscribe();
  }, [deliveryId]);

  const openNavigation = (address: string) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
    Linking.openURL(url);
  };

  const completePickup = () => {
    firestore().collection('deliveries').doc(deliveryId).update({
      status: 'picked_up'
    });
    Alert.alert('עודכן', 'המשלוח נאסף בהצלחה!');
  };

  const getCurrentCoordinates = async (): Promise<{ lat: number; lng: number }> => {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error('נדרשת הרשאת מיקום כדי לדווח על תקלה.');
      }
    }

    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => reject(new Error(error.message || 'נכשל באיתור מיקום נוכחי')),
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 5000,
          forceRequestLocation: true,
        },
      );
    });
  };

  const handleCompleteDelivery = async () => {
    const currentUid = auth().currentUser?.uid;
    if (!currentUid || !delivery?.assignedDriverId) return;
    if (currentUid !== delivery.assignedDriverId) {
      Alert.alert('שגיאה', 'רק הנהג המשויך יכול להשלים את המשלוח.');
      return;
    }
    const expectedDigits = getExpectedPinDigits(delivery ?? {});
    if (expectedDigits.length !== 4) {
      Alert.alert('שגיאה', 'קוד אימות חסר או לא תקין במשלוח. פנה לשולח.');
      return;
    }
    const enteredDigits = String(inputPin).replace(/\D/g, '');
    if (enteredDigits !== expectedDigits) {
      Alert.alert('שגיאה', 'קוד אימות שגוי. ודא שהוזן קוד בן 4 ספרות מהמקבל.');
      return;
    }

    setCompleting(true);
    try {
      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);
      const driverProfileRef = firestore().collection('profiles').doc(currentUid);

      await firestore().runTransaction(async (tx) => {
        const deliverySnap = await tx.get(deliveryRef);
        if (!deliverySnap.exists) throw new Error('משלוח לא נמצא');
        const latest = deliverySnap.data() as any;
        if ((latest?.assignedDriverId ?? null) !== currentUid) {
          throw new Error('המשלוח כבר לא משויך אליך.');
        }
        if (String(latest?.status ?? '').toLowerCase() === 'completed') {
          throw new Error('המשלוח כבר סומן כהושלם.');
        }

        tx.update(deliveryRef, {
          status: 'completed',
          completedAt: firestore.FieldValue.serverTimestamp(),
          updatedAt: firestore.FieldValue.serverTimestamp(),
        });
        tx.set(
          driverProfileRef,
          {
            completedDeliveries: firestore.FieldValue.increment(1),
          },
          { merge: true },
        );
      });

      const senderId = delivery?.createdBy;
      if (senderId) {
        try {
          const senderProfileSnap = await firestore().collection('profiles').doc(senderId).get();
          const senderToken = senderProfileSnap.exists ? senderProfileSnap.data()?.fcmToken : undefined;
          if (!senderToken) {
            console.warn('[PUSH] Sender profile has no fcmToken:', senderId);
          } else {
            await sendPushNotification(
              String(senderToken),
              'החבילה הגיעה! ✅',
              'המשלוח הסתיים בהצלחה. נשמח אם תדרג את השליח.',
              {
                type: 'DELIVERY_COMPLETED',
                deliveryId: String(deliveryId),
              },
            );
          }
        } catch (pushError) {
          console.warn('[PUSH] Failed to fetch sender profile for completion push:', pushError);
        }
      } else {
        console.warn('[PUSH] Missing delivery.createdBy, cannot notify sender.');
      }

      Alert.alert('כל הכבוד!', 'המשלוח הושלם בהצלחה.');
      setInputPin('');
      navigation.navigate('MainTabs');
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message ?? 'לא הצלחנו להשלים את המשלוח.');
    } finally {
      setCompleting(false);
    }
  };

  const handleRescueRelist = async () => {
    const currentUid = auth().currentUser?.uid;
    if (!currentUid || !delivery?.assignedDriverId) return;
    if (currentUid !== delivery.assignedDriverId) {
      Alert.alert('שגיאה', 'רק הנהג המשויך יכול לדווח על תקלה.');
      return;
    }

    setRescuing(true);
    try {
      const coords = await getCurrentCoordinates();
      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);
      const driverProfileRef = firestore().collection('profiles').doc(currentUid);

      let senderIdForPush: string | null = null;
      await firestore().runTransaction(async (tx) => {
        const [deliverySnap, driverProfileSnap] = await Promise.all([
          tx.get(deliveryRef),
          tx.get(driverProfileRef),
        ]);

        if (!deliverySnap.exists) throw new Error('משלוח לא נמצא');
        const latest = deliverySnap.data() as any;
        if ((latest?.assignedDriverId ?? null) !== currentUid) {
          throw new Error('המשלוח כבר לא משויך אליך.');
        }
        if (String(latest?.status ?? '').toLowerCase() === 'completed') {
          throw new Error('לא ניתן לדווח על תקלה במשלוח שהושלם.');
        }

        senderIdForPush = typeof latest?.createdBy === 'string' ? latest.createdBy : null;
        const profileData = driverProfileSnap.exists ? (driverProfileSnap.data() as any) : {};
        const existingAverage = Number(profileData?.averageRating ?? 0);
        const adjustedAverage = Math.max(0, existingAverage - 0.5);
        const driverPhone =
          String(profileData?.phone || auth().currentUser?.phoneNumber || '').trim() || null;

        tx.update(deliveryRef, {
          status: 'rescue_pending',
          assignedDriverId: null,
          pickupLocation: {
            lat: coords.lat,
            lng: coords.lng,
            address: 'Breakdown Location - Needs Rescue',
          },
          isRescue: true,
          originalDriverPhone: driverPhone,
          updatedAt: firestore.FieldValue.serverTimestamp(),
        });

        tx.set(
          driverProfileRef,
          {
            lastCancellationAt: firestore.FieldValue.serverTimestamp(),
            averageRating: adjustedAverage,
            rescueLockUntil: Date.now() + 4 * 60 * 60 * 1000,
            isLockedForRescue: true,
          },
          { merge: true },
        );
      });

      if (senderIdForPush) {
        try {
          const senderProfileSnap = await firestore().collection('profiles').doc(senderIdForPush).get();
          const senderToken = senderProfileSnap.exists ? senderProfileSnap.data()?.fcmToken : undefined;
          if (!senderToken) {
            console.warn('[PUSH] Sender profile has no fcmToken:', senderIdForPush);
          } else {
            await sendPushNotification(
              String(senderToken),
              "עדכון: תקלה במשלוח",
              "הנהג דיווח על תקלה. סימנו את המשלוח כ'משימת חילוץ' למציאת מחליף ממיקומו הנוכחי.",
              {
                type: 'RESCUE_RELISTED',
                deliveryId: String(deliveryId),
              },
            );
          }
        } catch (pushError) {
          console.warn('[PUSH] Failed to notify sender on rescue relist:', pushError);
        }
      }

      Alert.alert('עודכן', 'המשלוח הוחזר כמשימת חילוץ וממתין לנהג מחליף.');
      navigation.navigate('MainTabs');
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message ?? 'לא הצלחנו להחזיר את המשלוח לחילוץ.');
    } finally {
      setRescuing(false);
    }
  };

  if (!delivery) return <View style={styles.container}><Text>טוען נתונים...</Text></View>;
  const currentUid = auth().currentUser?.uid;
  const isAssignedDriver = delivery.assignedDriverId && currentUid === delivery.assignedDriverId;
  const isCompleted = String(delivery.status ?? '').toLowerCase() === 'completed';

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{delivery.title}</Text>
        <View style={[styles.statusBadge, { backgroundColor: delivery.status === 'picked_up' ? '#4CAF50' : '#FF9800' }]}>
          <Text style={styles.statusText}>{delivery.status === 'picked_up' ? 'בדרך ליעד' : 'בדרך לאיסוף'}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>נקודת איסוף:</Text>
        <Text style={styles.address}>{delivery.origin}</Text>
        <TouchableOpacity style={styles.navBtn} onPress={() => openNavigation(delivery.origin)}>
          <Icon name="navigation" size={20} color="white" />
          <Text style={styles.navBtnText}>נווט לאיסוף</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>יעד למסירה:</Text>
        <Text style={styles.address}>{delivery.destination}</Text>
        <TouchableOpacity style={[styles.navBtn, { backgroundColor: COLORS.secondary }]} onPress={() => openNavigation(delivery.destination)}>
          <Icon name="flag-checkered" size={20} color="white" />
          <Text style={styles.navBtnText}>נווט ליעד</Text>
        </TouchableOpacity>
      </View>

      {delivery.status === 'in_progress' && (
        <TouchableOpacity style={styles.completeBtn} onPress={completePickup}>
          <Text style={styles.completeBtnText}>סימנתי: אספתי את החבילה</Text>
        </TouchableOpacity>
      )}

      {isAssignedDriver && !isCompleted && (
        <View style={styles.section}>
          <Text style={styles.label}>אימות מסירה (PIN)</Text>
          <TextInput
            style={styles.pinInput}
            value={inputPin}
            onChangeText={(text) => setInputPin(text.replace(/[^0-9]/g, '').slice(0, 4))}
            keyboardType="number-pad"
            placeholder="הכנס קוד PIN בן 4 ספרות"
            maxLength={4}
          />
          {delivery?.isRescue === true && (
            <Text style={styles.rescueReminder}>
              תזכורת: יש צורך בקוד PIN בן 4 ספרות מהמקבל כדי להשלים משלוח חילוץ.
            </Text>
          )}
        </View>
      )}

      {isAssignedDriver && !isCompleted && (
        <TouchableOpacity
          style={[styles.completeBtn, styles.doneBtn, completing && styles.buttonDisabled]}
          onPress={handleCompleteDelivery}
          disabled={completing}
        >
          {completing ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.completeBtnText}>השלם משלוח</Text>
          )}
        </TouchableOpacity>
      )}

      {isAssignedDriver && !isCompleted && (
        <TouchableOpacity
          style={[styles.completeBtn, styles.rescueBtn, rescuing && styles.buttonDisabled]}
          onPress={handleRescueRelist}
          disabled={rescuing}
        >
          {rescuing ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.completeBtnText}>דווח תקלה והחזר לחילוץ</Text>
          )}
        </TouchableOpacity>
      )}

      {isCompleted && (
        <View style={styles.successBanner}>
          <Icon name="check-circle" size={22} color="#1FA74E" />
          <Text style={styles.successText}>המשלוח הושלם בהצלחה</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background, padding: 20 },
  header: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 },
  title: { fontSize: 24, fontWeight: 'bold', color: COLORS.textPrimary },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  statusText: { color: 'white', fontWeight: 'bold', fontSize: 12 },
  section: { backgroundColor: COLORS.cardBackground, padding: 20, borderRadius: RADIUS.lg, marginBottom: 20, elevation: 2 },
  label: { fontSize: 14, color: COLORS.textSecondary, textAlign: 'right', marginBottom: 5 },
  address: { fontSize: 16, fontWeight: '600', color: COLORS.textPrimary, textAlign: 'right', marginBottom: 15 },
  navBtn: { backgroundColor: COLORS.primary, flexDirection: 'row-reverse', padding: 12, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  navBtnText: { color: 'white', fontWeight: 'bold', marginRight: 8 },
  pinInput: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 4,
    color: COLORS.textPrimary,
  },
  rescueReminder: {
    marginTop: 8,
    color: '#8A4B00',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  completeBtn: { backgroundColor: '#4CAF50', padding: 18, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  doneBtn: { backgroundColor: '#1FA74E' },
  rescueBtn: { backgroundColor: '#D9534F' },
  completeBtnText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
  successBanner: {
    marginTop: 16,
    backgroundColor: '#EAF8EF',
    borderWidth: 1,
    borderColor: '#B7E6C6',
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  successText: { color: '#1E7A3E', fontWeight: '800', fontSize: 15 },
  buttonDisabled: { opacity: 0.6 },
});