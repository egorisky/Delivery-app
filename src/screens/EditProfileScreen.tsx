import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
  StatusBar,
} from 'react-native';
import firebase from '@react-native-firebase/app';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type EditProfileNav = StackNavigationProp<RootStackParamList, 'EditProfile'>;

type Props = {
  navigation: EditProfileNav;
};

export default function EditProfileScreen({ navigation }: Props) {
  const uid = auth().currentUser?.uid;
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [fullNameOrCompany, setFullNameOrCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [accountType, setAccountType] = useState<'personal' | 'business'>('personal');
  const [role, setRole] = useState<'sender' | 'driver' | 'receiver' | null>(null);

  const [vehicleType, setVehicleType] = useState<string>('');
  const [maxWeightKg, setMaxWeightKg] = useState<string>('');
  const [licensePlate, setLicensePlate] = useState<string>('');
  const [capacityVolume, setCapacityVolume] = useState<string>('');

  useEffect(() => {
    const loadProfile = async () => {
      if (!uid) {
        setLoading(false);
        return;
      }
      try {
        const snap = await firestore().collection('profiles').doc(uid).get();
        if (snap.exists) {
          const data: any = snap.data();
          setFullNameOrCompany(data.fullNameOrCompany ?? '');
          setPhone(data.phone ?? '');
          setIdNumber(data.idNumber ?? '');
          setAccountType(data.accountType ?? 'personal');
          setRole(data.role ?? null);

          const driver = data.driver ?? {};
          setVehicleType(driver.vehicleType ?? '');
          setMaxWeightKg(
            typeof driver.maxWeightKg === 'number'
              ? String(driver.maxWeightKg)
              : driver.maxWeightKg ?? ''
          );
          setLicensePlate(driver.licensePlate ?? '');
          setCapacityVolume(driver.capacityVolume ?? '');
        }
      } catch (e) {
        Alert.alert('שגיאה', 'נכשל לטעון את פרטי הפרופיל לעריכה.');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [uid]);

  /** Israeli mobile: 05X XXXXXXX = 10 digits (05 + 8 more) */
  const isValidIsraeliPhone = (value: string) => /^05\d{8}$/.test(value.replace(/\s/g, ''));

  const handleSave = async () => {
    if (!uid) {
      Alert.alert('שגיאה', 'לא נמצא משתמש מחובר.');
      return;
    }

    if (!fullNameOrCompany.trim() || !phone.trim()) {
      Alert.alert('חסר מידע', 'אנא מלא שם וטלפון.');
      return;
    }

    const trimmedPhone = phone.trim();
    if (!isValidIsraeliPhone(trimmedPhone)) {
      Alert.alert(
        'מספר טלפון לא תקין',
        'אנא הזן מספר ישראלי תקין (מתחיל ב-05 ו-10 ספרות, למשל 0501234567).'
      );
      return;
    }

    try {
      setSaving(true);

      const update: any = {
        fullNameOrCompany: fullNameOrCompany.trim(),
        phone: trimmedPhone,
        accountType,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      };

      if (role === 'driver') {
        const maxKg =
          maxWeightKg.trim() === '' ? null : Number(maxWeightKg);
        if (typeof maxKg === 'number' && isNaN(maxKg)) {
          Alert.alert('שגיאה', 'משקל מקסימלי חייב להיות מספר.');
          setSaving(false);
          return;
        }
        update.driver = {
          vehicleType: vehicleType.trim(),
          maxWeightKg: maxKg,
          licensePlate: licensePlate.trim(),
          capacityVolume: capacityVolume.trim(),
          verificationStatus: 'pending',
        };
      }

      await firestore().collection('profiles').doc(uid).set(update, { merge: true });
      Alert.alert('נשמר', 'פרטי הפרופיל עודכנו בהצלחה.');
      navigation.goBack();
    } catch (e) {
      Alert.alert('שגיאה', 'משהו השתבש בשמירת הפרופיל.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar
          barStyle="light-content"
          backgroundColor="transparent"
          translucent={true}
        />
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent={true}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View
          style={[
            styles.header,
            { paddingTop: insets.top + SPACING.sm },
          ]}
        >
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerIconBtn}>
            <Icon name="arrow-right" size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>עריכת פרופיל</Text>
          <View style={styles.headerIconBtn} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
        {/* Avatar + basic info */}
        <View style={styles.avatarCard}>
          <View style={styles.avatarCircle}>
            <Icon name="account" size={40} color={COLORS.textSecondary} />
          </View>
          <View style={styles.avatarInfo}>
            <Text style={styles.avatarName}>{fullNameOrCompany || 'שם מלא'}</Text>
            <Text style={styles.avatarRole}>
              {role === 'driver'
                ? 'מוביל'
                : role === 'sender'
                ? 'שולח'
                : role === 'receiver'
                ? 'מקבל'
                : 'משתמש'}
            </Text>
          </View>
        </View>

        {/* Account type toggle */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>סוג חשבון</Text>
          <View style={styles.accountTypeRow}>
            <TouchableOpacity
              style={[
                styles.typePill,
                accountType === 'personal' && styles.typePillActive,
              ]}
              onPress={() => setAccountType('personal')}
            >
              <Text
                style={[
                  styles.typePillText,
                  accountType === 'personal' && styles.typePillTextActive,
                ]}
              >
                פרטי
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.typePill,
                accountType === 'business' && styles.typePillActive,
              ]}
              onPress={() => setAccountType('business')}
            >
              <Text
                style={[
                  styles.typePillText,
                  accountType === 'business' && styles.typePillTextActive,
                ]}
              >
                עסקי
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Text fields */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>פרטים אישיים</Text>
          <TextInput
            style={styles.input}
            placeholder="שם מלא / שם חברה"
            placeholderTextColor={COLORS.textSecondary}
            value={fullNameOrCompany}
            onChangeText={setFullNameOrCompany}
            textAlign="right"
          />
          <TextInput
            style={styles.input}
            placeholder="מספר טלפון (05X-XXXXXXX)"
            placeholderTextColor={COLORS.textSecondary}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            textAlign="right"
          />
          {idNumber ? (
            <View style={styles.readOnlyField}>
              <Text style={styles.sectionLabel}>מספר תעודת זהות (לא ניתן לשינוי)</Text>
              <Text style={styles.readOnlyText}>{idNumber}</Text>
            </View>
          ) : null}
        </View>

        {/* Driver-only section */}
        {role === 'driver' && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>פרטי רכב (לנהגים)</Text>
            <TextInput
              style={styles.input}
              placeholder="סוג רכב (למשל: רכב פרטי, ואן)"
              placeholderTextColor={COLORS.textSecondary}
              value={vehicleType}
              onChangeText={setVehicleType}
              textAlign="right"
            />
            <TextInput
              style={styles.input}
              placeholder="משקל מקסימלי (ק״ג)"
              placeholderTextColor={COLORS.textSecondary}
              keyboardType="numeric"
              value={maxWeightKg}
              onChangeText={setMaxWeightKg}
              textAlign="right"
            />
            <TextInput
              style={styles.input}
              placeholder="מספר רישוי"
              placeholderTextColor={COLORS.textSecondary}
              value={licensePlate}
              onChangeText={setLicensePlate}
              textAlign="right"
            />
            <TextInput
              style={styles.input}
              placeholder="נפח קיבולת פנויה"
              placeholderTextColor={COLORS.textSecondary}
              keyboardType="numeric"
              value={capacityVolume}
              onChangeText={setCapacityVolume}
              textAlign="right"
            />
          </View>
        )}
      </ScrollView>

        {/* Save button fixed at bottom */}
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, SPACING.xl) },
          ]}
        >
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.9}
          >
            <Text style={styles.saveBtnText}>
              {saving ? 'שומר...' : 'שמירת שינויים'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  header: {
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  avatarCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xl,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInfo: {
    flex: 1,
    alignItems: 'flex-end',
    marginRight: SPACING.lg,
  },
  avatarName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  avatarRole: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  section: {
    marginBottom: SPACING.xl,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  accountTypeRow: {
    flexDirection: 'row-reverse',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  typePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  typePillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  typePillText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  typePillTextActive: {
    color: '#fff',
  },
  input: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    fontSize: 16,
    color: COLORS.textPrimary,
    textAlign: 'right',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  readOnlyField: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  readOnlyText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
    paddingTop: SPACING.sm,
    backgroundColor: COLORS.background,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.xl,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
});

