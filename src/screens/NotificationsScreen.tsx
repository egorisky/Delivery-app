import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import { useNavigation } from '@react-navigation/native';
import { COLORS } from '../constants/Colors';

export default function NotificationsScreen() {
  const navigation = useNavigation();
  // פיצול ה-State כדי לטפל בשתי השאילתות בנפרד
  const [senderNotifs, setSenderNotifs] = useState([]);
  const [driverNotifs, setDriverNotifs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [driverRatings, setDriverRatings] = useState<Record<string, number>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvedRemovedIds, setApprovedRemovedIds] = useState<string[]>([]);

  const user = auth().currentUser;

useEffect(() => {
  if (!user?.uid) return;

  const transform = (snapshot) => 
    snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

  // הסרנו את ה-orderBy מכאן כדי למנוע את שגיאת ה-Index
  const unsubSender = firestore()
    .collection('notifications')
    .where('senderId', '==', user.uid)
    .onSnapshot(snap => {
      setSenderNotifs(transform(snap));
      setLoading(false);
    }, err => console.error("Sender Query Error:", err));

  const unsubDriver = firestore()
    .collection('notifications')
    .where('driverId', '==', user.uid)
    .onSnapshot(snap => {
      setDriverNotifs(transform(snap));
      setLoading(false);
    }, err => console.error("Driver Query Error:", err));

  return () => {
    unsubSender();
    unsubDriver();
  };
}, [user?.uid]); // פותר את שגיאת ה-Lint

// מיון ידני בזכרון - פותר את שגיאת ה-Index ב-Console; hide cards we just approved so they disappear
const allNotificationsRaw = [...senderNotifs, ...driverNotifs].sort((a, b) => {
  const timeA = a.createdAt?.seconds || 0;
  const timeB = b.createdAt?.seconds || 0;
  return timeB - timeA; // מהחדש לישן
});
const allNotifications = allNotificationsRaw.filter((n: any) => !approvedRemovedIds.includes(n.id));

// Fetch driver ratingAverage for each unique driverId (for sender view)
useEffect(() => {
  const driverIds = [...new Set(allNotifications.map((n: any) => n.driverId).filter(Boolean))] as string[];
  if (driverIds.length === 0) {
    setDriverRatings({});
    return;
  }
  const load = async () => {
    const next: Record<string, number> = {};
    await Promise.all(
      driverIds.map(async (id) => {
        try {
          const doc = await firestore().collection('profiles').doc(id).get();
          const data = doc.data();
          const avg = data?.ratingAverage;
          if (typeof avg === 'number' && !Number.isNaN(avg)) next[id] = avg;
        } catch (_) {}
      })
    );
    setDriverRatings((prev) => ({ ...prev, ...next }));
  };
  load();
}, [senderNotifs.length, driverNotifs.length]);


  const handleApprove = async (item: any) => {
    setApprovingId(item.id);
    try {
      await firestore().runTransaction(async (tx) => {
        const notifRef = firestore().collection('notifications').doc(item.id);
        const deliveryRef = firestore().collection('deliveries').doc(item.deliveryId);
        const deliverySnap = await tx.get(deliveryRef);

        if (!deliverySnap.exists) {
          throw new Error('המשלוח לא נמצא.');
        }

        const deliveryData: any = deliverySnap.data();

        // למנוע מצב שבו כבר שויך נהג אחר או שהמשלוח כבר יצא/הושלם
        if (
          deliveryData.assignedDriverId &&
          deliveryData.assignedDriverId !== item.driverId
        ) {
          throw new Error('המשלוח כבר שויך לנהג אחר.');
        }
        if (['in_progress', 'picked_up', 'completed', 'cancelled'].includes(deliveryData.status)) {
          throw new Error('לא ניתן לאשר משלוח שכבר יצא לדרך, הושלם או בוטל.');
        }

        // שליפת טלפון הנהג מהפרופיל
        const driverProfileRef = firestore().collection('profiles').doc(item.driverId);
        const driverSnap = await tx.get(driverProfileRef);
        const driverProfile: any = driverSnap.exists ? driverSnap.data() : null;
        const driverPhone = driverProfile?.phone || item.driverPhone || null;

        tx.update(notifRef, { status: 'approved' });
        tx.update(deliveryRef, {
          status: 'in_progress',
          assignedDriverId: item.driverId,
          assignedDriverPhone: driverPhone,
        });
      });

      setApprovedRemovedIds((prev) => [...prev, item.id]);
      (navigation as any).navigate('DeliveryDetails', { deliveryId: item.deliveryId });
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לעדכן את המערכת.');
    } finally {
      setApprovingId(null);
    }
  };

const renderItem = ({ item }) => {
    const isOwner = user?.uid === item.senderId;

    return (
      <View style={styles.card}>
        <Text style={styles.title}>{item.deliveryTitle}</Text>
        <Text style={styles.body}>
          {isOwner 
            ? `הנהג ${item.driverName}${typeof driverRatings[item.driverId] === 'number' ? ` (${driverRatings[item.driverId].toFixed(1)} ★) ` : ' '}מעוניין במשלוח שלך` 
            : `שלחת בקשה להובלה. סטטוס: ${item.status === 'pending' ? 'ממתין' : 'אושר'}`}
        </Text>

        {/* אפשרות 1: השולח רואה כפתור אישור רק אם הסטטוס ממתין */}
        {isOwner && item.status === 'pending' && (
          <TouchableOpacity
            style={[styles.btn, approvingId === item.id && styles.btnDisabled]}
            onPress={() => handleApprove(item)}
            disabled={approvingId !== null}
          >
            {approvingId === item.id ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Text style={styles.btnText}>אשר נהג</Text>
            )}
          </TouchableOpacity>
        )}

        {/* אפשרות 2: הנהג רואה כפתור ניהול נסיעה רק אחרי שאישרו אותו */}
        {!isOwner && item.status === 'approved' && (
          <TouchableOpacity 
            style={[styles.btn, { backgroundColor: COLORS.secondary, marginTop: 10 }]} 
            onPress={() => navigation.navigate('ActiveDelivery', { deliveryId: item.deliveryId })}
          >
            <Text style={styles.btnText}>פתח ניהול משלוח וניווט</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };
  if (loading) return <ActivityIndicator style={{marginTop: 50}} />;

  return (
    <View style={styles.container}>
      <Text style={styles.header}>הודעות ופעילות</Text>
      <FlatList 
        data={allNotifications} 
        renderItem={renderItem} 
        keyExtractor={item => item.id}
        ListEmptyComponent={<Text style={styles.empty}>אין הודעות חדשות</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background, padding: 20 },
  header: { fontSize: 22, fontWeight: 'bold', color: COLORS.textPrimary, marginBottom: 20, textAlign: 'right' },
  card: { backgroundColor: COLORS.cardBackground, padding: 15, borderRadius: 12, marginBottom: 12, elevation: 3 },
  title: { fontWeight: 'bold', fontSize: 16, textAlign: 'right', color: COLORS.textPrimary },
  body: { textAlign: 'right', marginVertical: 8, color: COLORS.textSecondary },
  btn: { backgroundColor: COLORS.primary, padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  btnDisabled: { opacity: 0.7 },
  btnText: { color: 'white', fontWeight: 'bold' },
  empty: { textAlign: 'center', marginTop: 50, color: COLORS.textSecondary }
});