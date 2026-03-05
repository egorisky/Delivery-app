// src/navigation/AppNavigator.tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { StatusBar, View, StyleSheet, Platform } from 'react-native';
import { COLORS } from '../constants/Colors';

// Screens
import SplashScreen from '../screens/SplashScreen';
import LoginScreen from '../screens/LoginScreen';
import ProfileSetupScreen from '../screens/ProfileSetupScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import AccountScreen from '../screens/AccountScreen';
import CreateDeliveryScreen from '../screens/CreateDeliveryScreen';
import DeliveryDetailsScreen from '../screens/DeliveryDetailsScreen';
import CreateTripScreen from '../screens/CreateTripScreen';
import TabNavigator from './TabNavigator';
import ActiveDeliveryScreen from '../screens/ActiveDeliveryScreen';
import MyDeliveriesScreen from '../screens/MyDeliveriesScreen';

export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  ProfileSetup: undefined;
  EditProfile: undefined;
  MainTabs: undefined;
  Account: undefined;
  ActiveDelivery: undefined;
  CreateDelivery: undefined;
  DeliveryDetails: { deliveryId: string };
  CreateTrip: undefined;
  MyDeliveries: undefined;
};

const Stack = createStackNavigator<RootStackParamList>();

function AppNavigator(): React.JSX.Element {
  return (
    <View style={styles.root}>
      <StatusBar
        barStyle="light-content"
        backgroundColor={COLORS.background}
        translucent={false}
        hidden={false}
      />

      <NavigationContainer>
        <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Splash" component={SplashScreen} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
          <Stack.Screen name="EditProfile" component={EditProfileScreen} />
          <Stack.Screen name="MainTabs" component={TabNavigator} />
          <Stack.Screen name="Account" component={AccountScreen} />
          <Stack.Screen name="ActiveDelivery" component={ActiveDeliveryScreen} />

          <Stack.Screen
            name="CreateDelivery"
            component={CreateDeliveryScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen name="DeliveryDetails" component={DeliveryDetailsScreen} />
          <Stack.Screen name="MyDeliveries" component={MyDeliveriesScreen} />
          <Stack.Screen
            name="CreateTrip"
            component={CreateTripScreen}
            options={{ presentation: 'modal' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </View>
  );
}

export default AppNavigator;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
});