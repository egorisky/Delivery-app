// src/screens/SplashScreen.tsx
import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { StackNavigationProp } from '@react-navigation/stack';
import { COLORS } from '../constants/Colors';

type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
};

type SplashScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'Splash'>;
};

function SplashScreen({ navigation }: SplashScreenProps): React.JSX.Element {
  
  useEffect(() => {
    const timer = setTimeout(() => {
      navigation.navigate('Login');
    }, 1500);
    
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>DeliveryApp</Text>
      <Text style={styles.tagline}>מחברים בין אנשים, מקרבים מרחקים</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    fontSize: 32,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 20,
  },
  tagline: {
    fontSize: 16,
    color: 'white',
    textAlign: 'center',
  }
});

export default SplashScreen;