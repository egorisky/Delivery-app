import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS } from '../constants/Colors'; 

type Props = { navigation: StackNavigationProp<RootStackParamList, 'MainTabs'> };

export default function AccountScreen({ navigation }: Props) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);

  useEffect(() => {
    const fetchProfile = async () => {
      const uid = auth().currentUser?.uid;
      if (uid) {
        const doc = await firestore().collection('profiles').doc(uid).get();
        if (doc.exists) {
          setProfile(doc.data());
        }
      }
      setLoading(false);
    };
    fetchProfile();
  }, []);

  const handleLogout = () => {
    Alert.alert('התנתקות', 'האם אתה בטוח שברצונך לצאת?', [
      { text: 'ביטול', style: 'cancel' },
      { 
        text: 'התנתק', 
        style: 'destructive', 
        onPress: async () => {
          await auth().signOut();
          navigation.replace('Login');
        } 
      },
    ]);
  };

  const averageRating =
    profile?.ratingCount != null && profile.ratingCount > 0
      ? (profile.ratingSum / profile.ratingCount).toFixed(1)
      : 'חדש';

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} bounces={false}>
      {/* Header / Profile Card */}
      <View style={styles.header}>
        <View style={styles.profileInfo}>
          <View>
            <Text style={styles.userName}>{profile?.fullNameOrCompany || 'משתמש'}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {profile?.accountType === 'business' ? 'חשבון עסקי' : 'חשבון פרטי'}
              </Text>
            </View>
          </View>
          <View style={styles.avatarContainer}>
            <Icon name="account-circle" size={80} color={COLORS.textSecondary} />
          </View>
        </View>

        {/* Quick Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{averageRating} ★</Text>
            <Text style={styles.statLabel}>דירוג</Text>
          </View>
          <View style={[styles.statItem, styles.statBorder]}>
            <Text style={styles.statValue}>{profile?.role === 'driver' ? '128' : '12'}</Text>
            <Text style={styles.statLabel}>משלוחים</Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>₪0</Text>
            <Text style={styles.statLabel}>ארנק</Text>
          </View>
        </View>
      </View>

      {/* Action List */}
      <View style={styles.menuSection}>
        <Text style={styles.menuTitle}>הגדרות חשבון</Text>
        
        <MenuButton 
          icon="account-edit-outline" 
          label="עריכת פרופיל" 
          onPress={() => navigation.navigate('EditProfile')} 
        />
        <MenuButton 
          icon="credit-card-outline" 
          label="אמצעי תשלום" 
          onPress={() => Alert.alert('בקרוב', 'ניהול תשלומים יהיה זמין בגרסה הבאה')} 
        />
        <MenuButton 
          icon="package-variant" 
          label="המשלוחים שלי" 
          onPress={() => navigation.navigate('MyDeliveries')} 
        />
        <MenuButton 
          icon="history" 
          label="היסטוריית משלוחים" 
          onPress={() => Alert.alert('בקרוב', 'היסטוריית משלוחים תהיה זמינה בגרסה הבאה')} 
        />
      </View>

      <View style={styles.menuSection}>
        <Text style={styles.menuTitle}>תמיכה ומידע</Text>
        <MenuButton icon="shield-check-outline" label="בטיחות" onPress={() => {}} />
        <MenuButton icon="help-circle-outline" label="עזרה" onPress={() => {}} />
        <MenuButton icon="information-outline" label="אודות" onPress={() => {}} />
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Icon name="logout" size={20} color={COLORS.error} />
        <Text style={styles.logoutText}>התנתק מהחשבון</Text>
      </TouchableOpacity>

      <Text style={styles.versionText}>גרסה 1.0.0 (Beta)</Text>
    </ScrollView>
  );
}

const MenuButton = ({ icon, label, onPress }: { icon: string, label: string, onPress: () => void }) => (
  <TouchableOpacity style={styles.menuItem} onPress={onPress}>
    <Icon name="chevron-left" size={20} color={COLORS.textSecondary} />
    <View style={styles.menuItemContent}>
      <Text style={styles.menuItemLabel}>{label}</Text>
      <Icon name={icon} size={24} color={COLORS.textPrimary} style={styles.menuItemIcon} />
    </View>
  </TouchableOpacity>
);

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
  },
  profileInfo: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 30,
  },
  userName: { fontSize: 26, fontWeight: 'bold', color: COLORS.textPrimary, textAlign: 'right' },
  badge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-end',
    marginTop: 5,
  },
  badgeText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '600' },
  avatarContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    backgroundColor: COLORS.border,
    borderRadius: 16,
    paddingVertical: 15,
  },
  statItem: { alignItems: 'center', flex: 1 },
  statBorder: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: COLORS.cardBackground },
  statValue: { fontSize: 18, fontWeight: 'bold', color: COLORS.textPrimary },
  statLabel: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },

  menuSection: { marginTop: 25, paddingHorizontal: 20 },
  menuTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 10, textAlign: 'right', textTransform: 'uppercase' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBackground,
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  menuItemContent: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  menuItemLabel: { fontSize: 16, color: COLORS.textPrimary, marginRight: 15, fontWeight: '500' },
  menuItemIcon: { width: 25 },

  logoutBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 40,
    marginBottom: 10,
  },
  logoutText: { color: COLORS.error, fontSize: 16, fontWeight: '600', marginLeft: 8 },
  versionText: { textAlign: 'center', color: COLORS.textSecondary, fontSize: 12, marginBottom: 40 },
});