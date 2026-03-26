import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  ScrollView,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import storage from '@react-native-firebase/storage';
import { launchImageLibrary } from 'react-native-image-picker';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS } from '../constants/Colors';
import { VehicleType } from '../types/user';

const { width } = Dimensions.get('window');

type Props = { navigation: StackNavigationProp<RootStackParamList, 'ProfileSetup'> };

const VEHICLE_TYPES: Array<{ key: Exclude<VehicleType, 'NONE'>; label: string; icon: string }> = [
  { key: 'CAR', label: 'רכב פרטי', icon: '🚗' },
  { key: 'SCOOTER', label: 'אופנוע', icon: '🛵' },
  { key: 'VAN', label: 'ואן / טנדר', icon: '🚐' },
  { key: 'TRUCK', label: 'משאית / משאית קלה', icon: '🚚' },
] as const;

export default function ProfileSetupScreen({ navigation }: Props) {
  const uid = auth().currentUser?.uid;
  const [step, setStep] = useState(1);
  
  // States
  const [idNumber, setIdNumber] = useState(''); // ת.ז או דרכון
  const [licensePlate, setLicensePlate] = useState(''); // מספר רישוי (לנהג)
  const [capacityVolume, setCapacityVolume] = useState(''); // קיבולת פנויה/נפח

  const [role, setRole] = useState<'sender' | 'driver' | 'receiver'>('sender');
  const [accountType, setAccountType] = useState<'personal' | 'business'>('personal');
  const [fullNameOrCompany, setFullNameOrCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('NONE');
  const [profileImageUri, setProfileImageUri] = useState<string | null>(null);
  const [maxWeightKg, setMaxWeightKg] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Animations
  const fadeAnim = useState(new Animated.Value(1))[0];

  const nextStep = () => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
      setStep(step + 1);
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    });
  };

  const prevStep = () => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
      setStep(step - 1);
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    });
  };

  const pickProfileImage = async () => {
    const result = await launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: 1,
      includeBase64: false,
    });

    if (result.didCancel) return;
    const asset = result.assets?.[0];
    if (!asset?.uri) {
      Alert.alert('שגיאה', 'לא נבחרה תמונה תקינה');
      return;
    }
    setProfileImageUri(asset.uri);
  };

const handleSave = async () => {
  if (!uid) {
    Alert.alert('שגיאה', 'לא נמצא משתמש מחובר');
    return;
  }

  if (!fullNameOrCompany || !phone || !idNumber) {
    Alert.alert('חסר מידע', 'אנא מלא שם, טלפון ומספר זהות');
    return;
  }

  if (role === 'driver' && vehicleType === 'NONE') {
    Alert.alert('חסר מידע', 'אנא בחר סוג רכב');
    return;
  }
  
  try {
    setSaving(true);
    const now = Date.now();
    let uploadedProfileImageUrl: string | undefined;

    if (profileImageUri && uid) {
      const imageRef = storage().ref(`profiles/${uid}/profile_image.jpg`);
      await imageRef.putFile(profileImageUri);
      uploadedProfileImageUrl = await imageRef.getDownloadURL();
    }

    const selectedVehicleType: VehicleType = role === 'driver' ? vehicleType : 'NONE';
    const payload: any = {
      uid,
      role,
      accountType,
      fullNameOrCompany: fullNameOrCompany.trim(),
      phone: phone.trim(),
      idNumber: idNumber.trim(),
      updatedAt: now,
      createdAt: now,
      ratingSum: 0,
      ratingCount: 0,
      vehicleType: selectedVehicleType,
      completedDeliveries: 0,
      averageRating: 0,
    };

    if (uploadedProfileImageUrl) {
      payload.profileImageUrl = uploadedProfileImageUrl;
    }

    if (role === 'driver') {
      payload.driver = {
        vehicleType: selectedVehicleType,
        maxWeightKg: Number(maxWeightKg),
        licensePlate: licensePlate.trim(),
        capacityVolume: capacityVolume.trim(),
        verificationStatus: 'pending',
      };
    }

    await firestore().collection('profiles').doc(uid).set(payload, { merge: true });
    navigation.replace('MainTabs');
  } catch (error: any) {
    console.error('[PROFILE_SAVE_ERROR] Explicit failure:', error);
    Alert.alert('שגיאה', error?.message ?? 'משהו השתבש בשמירת הפרופיל');
  } finally {
    setSaving(false);
  }
};

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <View style={styles.header}>
        <View style={styles.progressContainer}>
          <View style={[styles.progressBar, { width: `${(step / 3) * 100}%` }]} />
        </View>
        {step > 1 && (
          <TouchableOpacity onPress={prevStep} style={styles.backBtn}>
            <Text style={styles.backText}>←</Text>
          </TouchableOpacity>
        )}
      </View>

      <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
        <ScrollView showsVerticalScrollIndicator={false}>
          
          {/* שלב 1: בחירת תפקיד */}
          {step === 1 && (
            <View>
              <Text style={styles.title}>איך תרצה להשתמש באפליקציה?</Text>
              <Text style={styles.subtitle}>תוכל לשנות זאת בהגדרות בכל עת</Text>
              
              <View style={styles.roleGrid}>
                {[
                  { id: 'sender', title: 'אני שולח חבילות', desc: 'צריך להעביר משהו', icon: '📦' },
                  { id: 'driver', title: 'אני מוביל', desc: 'רוצה להרוויח ממשלוחים', icon: '🚛' },
                  { id: 'receiver', title: 'אני מקבל', desc: 'ממתין למשלוח עבורי', icon: '🏠' },
                ].map((item) => (
                  <TouchableOpacity 
                    key={item.id}
                    onPress={() => setRole(item.id as any)}
                    style={[styles.roleCard, role === item.id && styles.activeCard]}
                  >
                    <Text style={styles.roleIcon}>{item.icon}</Text>
                    <View style={{alignItems: 'flex-end'}}>
                      <Text style={[styles.roleTitle, role === item.id && styles.activeText]}>{item.title}</Text>
                      <Text style={styles.roleDesc}>{item.desc}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* שלב 2: פרטים אישיים */}
          {step === 2 && (
            <View>
              <Text style={styles.title}>נעים להכיר! 👋</Text>
              <Text style={styles.subtitle}>ספר לנו קצת על עצמך</Text>

              <View style={styles.avatarSection}>
                {profileImageUri ? (
                  <Image source={{ uri: profileImageUri }} style={styles.avatarPreview} />
                ) : (
                  <View style={[styles.avatarPreview, styles.avatarPlaceholder]}>
                    <Text style={styles.avatarPlaceholderText}>ללא תמונה</Text>
                  </View>
                )}
                <TouchableOpacity onPress={pickProfileImage} style={styles.avatarButton}>
                  <Text style={styles.avatarButtonText}>בחר תמונת פרופיל (אופציונלי)</Text>
                </TouchableOpacity>
              </View>
              
              <View style={styles.accountTypeRow}>
                <TouchableOpacity 
                  onPress={() => setAccountType('personal')}
                  style={[styles.typePill, accountType === 'personal' && styles.activePill]}
                >
                  <Text style={[styles.typePillText, accountType === 'personal' && styles.activePillText]}>פרטי</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  onPress={() => setAccountType('business')}
                  style={[styles.typePill, accountType === 'business' && styles.activePill]}
                >
                  <Text style={[styles.typePillText, accountType === 'business' && styles.activePillText]}>עסקי</Text>
                </TouchableOpacity>
              </View>

              <TextInput 
                style={styles.bigInput} 
                placeholder="שם מלא / שם חברה" 
                value={fullNameOrCompany} 
                onChangeText={setFullNameOrCompany}
                placeholderTextColor={COLORS.textSecondary}
              />
              <TextInput 
                style={styles.bigInput} 
                placeholder="מספר תעודת זהות / דרכון" 
                value={idNumber} 
                onChangeText={setIdNumber}
                keyboardType="number-pad"
                placeholderTextColor={COLORS.textSecondary}
              />
              <TextInput 
                style={styles.bigInput} 
                placeholder="מספר טלפון לתיאום" 
                value={phone} 
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>
          )}

          {/* שלב 3: פרטי נהג (רק אם בחר נהג) */}
          {step === 3 && role === 'driver' && (
            <View>
              <Text style={styles.title}>פרטי הרכב שלך</Text>
              <Text style={styles.subtitle}>כך נדע איזה משלוחים מתאימים לך</Text>
              
              <View style={styles.vehicleGrid}>
                {VEHICLE_TYPES.map((v) => (
                  <TouchableOpacity 
                    key={v.key}
                    onPress={() => setVehicleType(v.key)}
                    style={[styles.vCard, vehicleType === v.key && styles.activeVCard]}
                  >
                    <Text style={{fontSize: 24}}>{v.icon}</Text>
                    <Text style={[styles.vLabel, vehicleType === v.key && styles.activeText]}>{v.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput 
                style={styles.bigInput} 
                placeholder="משקל מקסימלי להובלה (ק״ג)" 
                value={maxWeightKg} 
                onChangeText={setMaxWeightKg}
                keyboardType="numeric"
                placeholderTextColor={COLORS.textSecondary}
              />

              <TextInput 
                style={styles.bigInput} 
                placeholder="מספר רישוי רכב" 
                value={licensePlate} 
                onChangeText={setLicensePlate}
                placeholderTextColor={COLORS.textSecondary}

              />
              <TextInput 
                style={styles.bigInput} 
                placeholder="נפח קיבולת פנויה (למשל: 5 מ״ק או 3 משטחים)" 
                value={capacityVolume} 
                onChangeText={setCapacityVolume}
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>
          )}

          {/* סיום עבור שולח/מקבל */}
          {step === 3 && role !== 'driver' && (
            <View style={{alignItems: 'center', marginTop: 40}}>
              <Text style={{fontSize: 60}}>🚀</Text>
              <Text style={styles.title}>הכל מוכן!</Text>
              <Text style={styles.subtitle}>לחץ על הכפתור למטה כדי להתחיל</Text>
            </View>
          )}

        </ScrollView>
      </Animated.View>

      <View style={styles.footer}>
        {step < 3 ? (
          <TouchableOpacity onPress={nextStep} style={styles.mainBtn}>
            <Text style={styles.mainBtnText}>המשך לשלב הבא</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={handleSave} disabled={saving} style={[styles.mainBtn, styles.successBtn]}>
            <Text style={styles.mainBtnText}>{saving ? 'שומר פרטים...' : 'סיום והתחלה'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: { paddingTop: 60, paddingHorizontal: 25 },
  progressContainer: { height: 4, backgroundColor: COLORS.border, borderRadius: 2, overflow: 'hidden' },
  progressBar: { height: '100%', backgroundColor: COLORS.primary },
  backBtn: { marginTop: 20, alignSelf: 'flex-start' },
  backText: { color: COLORS.primary, fontWeight: '600' },
  content: { flex: 1, padding: 25 },
  title: { fontSize: 28, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right', marginBottom: 8 },
  subtitle: { fontSize: 16, color: COLORS.textSecondary, textAlign: 'right', marginBottom: 30 },
  
  // Role Cards
  roleGrid: { gap: 15 },
  roleCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    padding: 20,
    borderRadius: 20,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  activeCard: { borderColor: COLORS.primary, backgroundColor: '#F0F7FF' },
  roleIcon: { fontSize: 35, marginLeft: 20 },
  roleTitle: { fontSize: 18, fontWeight: '700', color: COLORS.textPrimary },
  activeText: { color: COLORS.primary },
  roleDesc: { fontSize: 13, color: COLORS.textSecondary },

  // Inputs & Account Type
  avatarSection: { alignItems: 'center', marginBottom: 20 },
  avatarPreview: { width: 92, height: 92, borderRadius: 46, marginBottom: 10 },
  avatarPlaceholder: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholderText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  avatarButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  avatarButtonText: { color: COLORS.textPrimary, fontWeight: '600' },
  accountTypeRow: { flexDirection: 'row-reverse', gap: 10, marginBottom: 25 },
  typePill: { flex: 1, padding: 12, borderRadius: 12, backgroundColor: COLORS.cardBackground, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  activePill: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  typePillText: { color: COLORS.textSecondary, fontWeight: '600' },
  activePillText: { color: 'white' },
  
  bigInput: {
    backgroundColor: COLORS.cardBackground,
    padding: 18,
    borderRadius: 15,
    fontSize: 16,
    marginBottom: 15,
    textAlign: 'right',
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border
  },

  // Vehicle Selection
  vehicleGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  vCard: { 
    width: (width - 70) / 2, 
    padding: 15, 
    borderRadius: 15, 
    backgroundColor: COLORS.cardBackground, 
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border
  },
  activeVCard: { borderColor: COLORS.primary, backgroundColor: '#F0F7FF' },
  vLabel: 
  {
     marginTop: 8, 
     fontSize: 14,
      fontWeight: '600'
      , color: COLORS.textPrimary},

  // Footer
  footer: { padding: 25, paddingBottom: 40 },
  mainBtn: { backgroundColor: COLORS.primary, padding: 20, borderRadius: 20, alignItems: 'center' },
  successBtn: { backgroundColor: '#28a745' },
  mainBtnText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
});