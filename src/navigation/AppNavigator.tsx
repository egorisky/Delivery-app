// src/navigation/AppNavigator.tsx
import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { FirebaseAuthTypes } from '@react-native-firebase/auth';

// Screens
import LoginScreen from '../screens/LoginScreen';
import ProfileSetupScreen from '../screens/ProfileSetupScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import AccountScreen from '../screens/AccountScreen';
import CreateDeliveryScreen from '../screens/CreateDeliveryScreen';
import DeliveryDetailsScreen from '../screens/DeliveryDetailsScreen';
import CreateTripScreen from '../screens/CreateTripScreen';
import TabNavigator from './TabNavigator';
import UserProfileScreen from '../screens/UserProfileScreen';
import DeliveryHistoryScreen from '../screens/DeliveryHistoryScreen';
import TripHistoryScreen from '../screens/TripHistoryScreen';
import TripDetailsScreen from '../screens/TripDetailsScreen';
import InfoHubScreen from '../screens/InfoHubScreen';

const Stack = createStackNavigator<RootStackParamList>();

type AppNavigatorProps = {
  user: FirebaseAuthTypes.User | null;
  isProfileComplete: boolean;
};

const AppNavigator = ({ user, isProfileComplete }: AppNavigatorProps): React.JSX.Element => {
  return (
    <Stack.Navigator id={undefined} screenOptions={{ headerShown: false }}>
      {!user ? (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
        </>
      ) : !isProfileComplete ? (
        <>
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        </>
      ) : (
        <>
          <Stack.Screen name="MainTabs" component={TabNavigator} />
          <Stack.Screen name="Account" component={AccountScreen} />
          <Stack.Screen name="UserProfile" component={UserProfileScreen} />
          <Stack.Screen
            name="CreateDelivery"
            component={CreateDeliveryScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen name="DeliveryDetails" component={DeliveryDetailsScreen} />
          <Stack.Screen name="DeliveryHistory" component={DeliveryHistoryScreen} />
          <Stack.Screen name="TripHistory" component={TripHistoryScreen} />
          <Stack.Screen name="TripDetails" component={TripDetailsScreen} />
          <Stack.Screen
            name="CreateTrip"
            component={CreateTripScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen name="EditProfile" component={EditProfileScreen} />
          <Stack.Screen name="InfoHub" component={InfoHubScreen} />
        </>
      )}
    </Stack.Navigator>
  );
};

export default AppNavigator;