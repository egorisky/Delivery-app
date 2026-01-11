// src/screens/LoginScreen.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert, ActivityIndicator, Modal } from 'react-native';

import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS } from '../constants/Colors';


import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import firestore from '@react-native-firebase/firestore';

import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

type LoginScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'Login'>;
};

function LoginScreen({ navigation }: LoginScreenProps): React.JSX.Element {
  const [isLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  
  const [initializing, setInitializing] = useState(true);
  const [_user, setUser] = useState<FirebaseAuthTypes.User | null>(null);
  const [showEmailPopup, setShowEmailPopup] = useState(false);

  // Configure Google Sign-In
  useEffect(() => {
    GoogleSignin.configure({
      webClientId: '142545342897-i9p1isl1vul0okkp1hpn408aplie4bgg.apps.googleusercontent.com',
      offlineAccess: true,
    });
  }, []);

  


  // Handle auth state changes
const onAuthStateChanged = React.useCallback(async (user: FirebaseAuthTypes.User | null) => {
  console.log('🟡 [AuthStateChanged] הופעל עם user:', user?.uid || 'null');
  
  setUser(user);
  if (initializing) {
    console.log('🟡 [AuthStateChanged] סיום initializing');
    setInitializing(false);
  }

  if (user) {
    console.log('🟡 [AuthStateChanged] יש user, בודק פרופיל');
    try {
      const snap = await firestore()
        .collection('profiles')
        .doc(user.uid)
        .get();

      const profile: any = snap.exists() ? snap.data() : null;
      console.log('🟡 [AuthStateChanged] פרופיל:', JSON.stringify(profile, null, 2));

      const isProfileComplete = (p: any) => {
        if (!p) {
          console.log('🟡 [AuthStateChanged] אין פרופיל');
          return false;
        }
        if (!p.role || !p.accountType || !p.fullNameOrCompany || !p.phone) {
          console.log('🟡 [AuthStateChanged] פרופיל לא שלם - חסרים שדות בסיסיים');
          return false;
        }
        if (p.role === 'driver') {
          const d = p.driver || {};
          if (!d.vehicleType || !d.maxWeightKg) return false;
        }
        return true;
      };

      if (!isProfileComplete(profile)) {
        console.log('🟡 [AuthStateChanged] עובר לProfileSetup');
        navigation.replace('ProfileSetup');
      } else {
        console.log('🟡 [AuthStateChanged] עובר לHome');
        navigation.replace('MainTabs');
      }
    } catch (error) {
      console.log('🔴 [AuthStateChanged] שגיאה בקריאת פרופיל:', error);
      navigation.replace('ProfileSetup');
    }
  } else {
    console.log('🟡 [AuthStateChanged] אין user');
  }
}, [initializing, navigation]);


  useEffect(() => {
    const subscriber = auth().onAuthStateChanged(onAuthStateChanged);
    return subscriber;
  }, [onAuthStateChanged]);

  // Handle email/password login
  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('שגיאה', 'אנא מלא את כל השדות');
      return;
    }

    setLoading(true);
    try {
      await auth().signInWithEmailAndPassword(email, password);
    } catch (error: any) {
      let errorMessage = 'שגיאה בהתחברות';
      
      switch (error.code) {
        case 'auth/user-not-found':
          errorMessage = 'משתמש לא נמצא';
          break;
        case 'auth/wrong-password':
          errorMessage = 'סיסמה שגויה';
          break;
        case 'auth/invalid-email':
          errorMessage = 'כתובת אימייל לא תקינה';
          break;
      }
      
      Alert.alert('שגיאה', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // Handle registration
  const handleRegister = async () => {
    if (!name || !email || !password || !phone) {
      Alert.alert('שגיאה', 'אנא מלא את כל השדות');
      return;
    }

    if (password.length < 6) {
      Alert.alert('שגיאה', 'הסיסמה חייבת להיות באורך 6 תווים לפחות');
      return;
    }

    setLoading(true);
    try {
      const userCredential = await auth().createUserWithEmailAndPassword(email, password);
      
      await userCredential.user.updateProfile({
        displayName: name,
      });

      Alert.alert('הצלחה', 'נרשמת בהצלחה!');
    } catch (error: any) {
      let errorMessage = 'שגיאה בהרשמה';
      
      switch (error.code) {
        case 'auth/email-already-in-use':
          errorMessage = 'כתובת האימייל כבר בשימוש';
          break;
        case 'auth/invalid-email':
          errorMessage = 'כתובת אימייל לא תקינה';
          break;
        case 'auth/weak-password':
          errorMessage = 'הסיסמה חלשה מדי';
          break;
      }
      
      Alert.alert('שגיאה', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // Handle Google Sign-In
const handleGoogleSignIn = async () => {
  console.log('🔵 [GoogleSignIn] התחלה');
  setLoading(true);
  try {
    console.log('🔵 [GoogleSignIn] בודק Play Services');
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

    console.log('🔵 [GoogleSignIn] מתחיל sign in');
    const res: any = await GoogleSignin.signIn();
    console.log('🔵 [GoogleSignIn] תגובה מGoogleSignin:', res ? 'קיבלתי תגובה' : 'אין תגובה');
    
    let idToken = res?.idToken;
    console.log('🔵 [GoogleSignIn] idToken ישיר:', idToken ? 'קיים' : 'לא קיים');
    
    if (!idToken) {
      console.log('🔵 [GoogleSignIn] לא קיבל idToken, מנסה getTokens');
      const tokens = await GoogleSignin.getTokens();
      idToken = tokens?.idToken;
      console.log('🔵 [GoogleSignIn] idToken מgetTokens:', idToken ? 'קיים' : 'לא קיים');
    }
    
    if (!idToken) {
      throw new Error('Google sign-in did not return an idToken');
    }

    console.log('🔵 [GoogleSignIn] יוצר credential');
    const googleCredential = auth.GoogleAuthProvider.credential(idToken);
    
    // הוסף timeout כדי לראות אם הקוד מגיע עד כאן
    setTimeout(() => {
      console.log('🔵 [GoogleSignIn] TIMEOUT - בדיקה שהקוד עדיין פועל');
    }, 100);
    
    console.log('🔵 [GoogleSignIn] מתחיל signInWithCredential...');
    
    // נוסיף Promise.race כדי לראות אם זה תקוע
    const userCredential = await Promise.race([
      auth().signInWithCredential(googleCredential),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Timeout after 10 seconds')), 10000)
      )
    ]) as any;
    
    console.log('🔵 [GoogleSignIn] signInWithCredential הסתיים!');
    console.log('🔵 [GoogleSignIn] הצלחה! UID:', userCredential.user?.uid);
    
  } catch (error: any) {
    console.log('🔴 [GoogleSignIn] שגיאה בפונקציה:', error?.message);
    console.log('🔴 [GoogleSignIn] שגיאה מלאה:', JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
    
    const code = error?.code ?? 'NO_CODE';
    const msg  = error?.message ?? 'NO_MESSAGE';
    Alert.alert('שגיאה בכניסה דרך Google', `${code}: ${msg}`);
  } finally {
    console.log('🔵 [GoogleSignIn] סיום');
    setLoading(false);
  }
};


    
  const handleEmailSignIn = () => {
    setShowEmailPopup(true);
  };

  if (initializing) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>טוען...</Text>
      </View>
    );
  }

return (
  <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
    <View style={styles.header}>
      <Text style={styles.title}>
        {isLogin ? 'Sign In' : 'Sign Up'}
      </Text>
      <Text style={styles.subtitle}>
        {isLogin ? 'Hi, welcome back!' : 'Create a new account'}
      </Text>
    </View>

    <View style={styles.formContainer}>
  {/* כפתור גוגל */}
  <TouchableOpacity
    style={styles.googleButton}
    onPress={handleGoogleSignIn}
    disabled={loading}
  >
    <View style={styles.googleButtonContent}>
<Icon name="google" size={22} color="#4285F4" style={styles.googleIcon} />      <Text style={styles.googleButtonText}>Continue With Google</Text>
    </View>
</TouchableOpacity>

      {/* כפתור אימייל - יפתח את ה־Modal */}
      <TouchableOpacity
        style={styles.emailButton}
        onPress={handleEmailSignIn}
        disabled={loading}
      >
        <Text style={styles.emailButtonText}>Continue With email</Text>
      </TouchableOpacity>
    </View>

    {/* כאן ה־Modal לטופס אימייל */}
    <Modal
      visible={showEmailPopup}
      animationType="slide"
      transparent
      onRequestClose={() => setShowEmailPopup(false)}
    >
      <View style={modalStyles.backdrop}>
        <View style={modalStyles.card}>
          <Text style={styles.title}>{isLogin ? 'Sign In' : 'Sign Up'}</Text>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>באמצעות אימייל</Text>
            <View style={styles.dividerLine} />
          </View>

          {!isLogin && (
            <View style={styles.inputContainer}>
              <Text style={styles.label}>שם מלא</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="הכניסו את השם המלא שלכם"
                textAlign="right"
                editable={!loading}
              />
            </View>
          )}

          <View style={styles.inputContainer}>
            <Text style={styles.label}>אימייל</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="example@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              textAlign="right"
              editable={!loading}
            />
          </View>

          {!isLogin && (
            <View style={styles.inputContainer}>
              <Text style={styles.label}>טלפון</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="050-1234567"
                keyboardType="phone-pad"
                textAlign="right"
                editable={!loading}
              />
            </View>
          )}

          <View style={styles.inputContainer}>
            <Text style={styles.label}>סיסמה</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="הכניסו סיסמה (לפחות 6 תווים)"
              secureTextEntry
              textAlign="right"
              editable={!loading}
            />
          </View>

          <TouchableOpacity
            style={[styles.mainButton, loading && styles.disabledButton]}
            onPress={isLogin ? handleLogin : handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.mainButtonText}>
                {isLogin ? 'התחברות' : 'הרשמה'}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setShowEmailPopup(false)}
            style={{ marginTop: 16, alignItems: 'center' }}
          >
            <Text style={{ color: COLORS.textSecondary }}>סגירה</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  </ScrollView>
);


}








const modalStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    elevation: 6,
  },
});









const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  contentContainer: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'center',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  formContainer: {
    marginBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },

  googleButton: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 50,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
googleButtonContent: {
    flexDirection: 'row-reverse', // כדי שהאייקון יהיה בצד הנכון ביחס לטקסט
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleIcon: {
    marginLeft: 10, // רווח בין האייקון לטקסט
  },
  googleButtonText: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },

  emailButton: {
    backgroundColor: '#252525ff',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 50,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  emailButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'right',
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: COLORS.background,
    textAlign: 'right',
  },
  mainButton: {
    backgroundColor: '#4A90E2',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
    marginTop: 20,
  },
  disabledButton: {
    opacity: 0.6,
  },
  mainButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  switchButton: {
    marginTop: 20,
    alignItems: 'center',
  },
  switchButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    textAlign: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.textSecondary,
  },
});

export default LoginScreen;