// src/screens/SplashScreen.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/Colors';
function SplashScreen(): React.JSX.Element {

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