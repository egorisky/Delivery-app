import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  Alert,
} from 'react-native';
import firestore from '@react-native-firebase/firestore';
import { RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import { sendPushNotification } from '../services/sendPushNotification';

type Props = {
  navigation: StackNavigationProp<RootStackParamList, 'UserProfile'>;
  route: RouteProp<RootStackParamList, 'UserProfile'>;
};

export default function UserProfileScreen({ route, navigation }: Props): React.JSX.Element {
  const { userId, deliveryId } = route.params;
  const [profile, setProfile] = useState<any>(null);
  const [delivery, setDelivery] = useState<any>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadingDelivery, setLoadingDelivery] = useState(true);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    const unsubscribeProfile = firestore()
      .collection('profiles')
      .doc(userId)
      .onSnapshot(
        (doc) => {
          setProfile(doc.exists ? doc.data() : null);
          setLoadingProfile(false);
        },
        () => {
          setProfile(null);
          setLoadingProfile(false);
        },
      );

    return () => unsubscribeProfile();
  }, [userId]);

  useEffect(() => {
    const unsubscribeDelivery = firestore()
      .collection('deliveries')
      .doc(deliveryId)
      .onSnapshot(
        (doc) => {
          setDelivery(doc.exists ? { id: doc.id, ...doc.data() } : null);
          setLoadingDelivery(false);
        },
        () => {
          setDelivery(null);
          setLoadingDelivery(false);
        },
      );

    return () => unsubscribeDelivery();
  }, [deliveryId]);

  const averageRating = useMemo(() => {
    if (typeof profile?.averageRating === 'number') {
      return profile.averageRating.toFixed(1);
    }
    if (profile?.ratingCount != null && profile?.ratingCount > 0) {
      return (Number(profile.ratingSum) / Number(profile.ratingCount)).toFixed(1);
    }
    return '0.0';
  }, [profile]);

  const deliveryStatus = String(delivery?.status ?? '').toLowerCase();
  // שורה 73 בקובץ שהעלית
  const isDeliveryAvailable = deliveryStatus === 'pending' || deliveryStatus === 'rescue_pending';
  const loading = loadingProfile || loadingDelivery;

  const handleApproveDriver = async () => {
    if (!deliveryId || !userId) return;
    setApproving(true);
    try {
      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);

      await firestore().runTransaction(async (tx) => {
        const snap = await tx.get(deliveryRef);
        if (!snap.exists) {
          throw new Error('משלוח לא נמצא');
        }

        const latest = snap.data() as any;
        const latestStatus = String(latest?.status ?? '').toLowerCase();
        if (latestStatus !== 'pending') {
          throw new Error('This delivery is no longer available.');
        }

        tx.update(deliveryRef, {
          status: 'active',
          assignedDriverId: userId,
          updatedAt: firestore.FieldValue.serverTimestamp(),
        });
      });

      const driverToken = profile?.fcmToken;
      if (!driverToken) {
        console.warn('[PUSH] Driver profile has no fcmToken:', userId);
      } else {
        await sendPushNotification(
          String(driverToken),
          'אישור משלוח! 🚀',
          'השולח אישר אותך למשלוח. פרטי האיסוף מחכים לך באפליקציה.',
          {
            type: 'DELIVERY_ASSIGNED',
            deliveryId: String(deliveryId),
          },
        );
      }

      Alert.alert('הצלחה', 'הנהג אושר בהצלחה.');
      navigation.replace('ActiveDelivery', { deliveryId });
    } catch (error: any) {
      const msg = error?.message ?? 'האישור נכשל, נסה שוב.';
      Alert.alert('שגיאה', msg);
    } finally {
      setApproving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!profile || !delivery) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>לא נמצאו נתונים להצגה</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} bounces={false}>
      <View style={styles.header}>
        {profile.profileImageUrl ? (
          <Image source={{ uri: profile.profileImageUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Text style={styles.avatarPlaceholderText}>ללא תמונה</Text>
          </View>
        )}
        <Text style={styles.name}>{profile.fullNameOrCompany || 'משתמש'}</Text>
        <Text style={styles.badge}>{profile.role === 'driver' ? 'נהג' : 'שולח'}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>מדדי אמון</Text>
        <View style={styles.statsRow}>
          <View style={styles.statChip}>
            <Text style={styles.statChipValue}>★ {averageRating}</Text>
            <Text style={styles.statChipLabel}>דירוג</Text>
          </View>
          <View style={styles.statChip}>
            <Text style={styles.statChipValue}>{Number(profile.completedDeliveries ?? 0)}</Text>
            <Text style={styles.statChipLabel}>משלוחים</Text>
          </View>
          <View style={styles.statChip}>
            <Text style={styles.statChipValue}>{profile.vehicleType || 'NONE'}</Text>
            <Text style={styles.statChipLabel}>רכב</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>הקשר למשלוח</Text>
        <View style={styles.row}>
          <Text style={styles.label}>מוצא</Text>
          <Text style={styles.value}>{delivery.origin || '-'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>יעד</Text>
          <Text style={styles.value}>{delivery.destination || '-'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>סטטוס</Text>
          <Text style={styles.value}>{String(delivery.status || '-')}</Text>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.primaryButton, (!isDeliveryAvailable || approving) && styles.buttonDisabled]}
          onPress={handleApproveDriver}
          disabled={!isDeliveryAvailable || approving}
        >
          <Text style={styles.primaryButtonText}>
            {approving ? 'מאשר...' : 'Approve Driver'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryButton} onPress={() => navigation.navigate('MainTabs')}>
          <Text style={styles.secondaryButtonText}>Decline</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  header: {
    backgroundColor: COLORS.cardBackground,
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 25,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    alignItems: 'center',
  },
  avatar: { width: 84, height: 84, borderRadius: 42, marginBottom: 12 },
  avatarPlaceholder: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholderText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  name: { fontSize: 26, fontWeight: 'bold', color: COLORS.textPrimary, textAlign: 'right' },
  badge: {
    marginTop: 8,
    backgroundColor: COLORS.primary,
    alignSelf: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    color: COLORS.textPrimary,
    fontWeight: '600',
    fontSize: 12,
  },
  card: {
    marginTop: 18,
    marginHorizontal: 20,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textSecondary, textAlign: 'right' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 10 },
  statChip: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statChipValue: { color: COLORS.textPrimary, fontWeight: '800', fontSize: 16 },
  statChipLabel: { color: COLORS.textSecondary, fontWeight: '600', fontSize: 12, marginTop: 4 },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 12, alignItems: 'center' },
  label: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  value: { color: COLORS.textPrimary, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  title: { color: COLORS.textSecondary, fontWeight: '700' },
  actions: { marginHorizontal: 20, marginTop: 18, marginBottom: 30, gap: 10 },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryButton: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 16 },
  buttonDisabled: { opacity: 0.5 },
});

