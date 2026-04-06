// src/types/navigation.ts
import { StackNavigationProp } from '@react-navigation/stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp, NavigatorScreenParams } from '@react-navigation/native';

// Bottom Tab Navigator Parameters
export type TabParamList = {
  /** Deep link / notification: highlight this assigned delivery on the map dock */
  HomeTab: { focusDeliveryId?: string } | undefined;
  PostTab: undefined;
  Favorites: undefined;
  Notifications: undefined;
  Profile: { focusReviews?: boolean } | undefined;
};

// Main Stack Navigator Parameters
export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  ProfileSetup: undefined;
  EditProfile: undefined;
  MainTabs: NavigatorScreenParams<TabParamList> | undefined;
  Account: { focusReviews?: boolean } | undefined;
  Home: undefined;
  CreateDelivery: undefined;
  DeliveryDetails: { deliveryId: string };
  TripDetails: { tripId: string };
  CreateTrip: { editTripId?: string } | undefined;
  UserProfile: {
    userId: string;
    deliveryId?: string;
    notificationId?: string;
    tripId?: string;
  };
  DeliveryHistory: undefined;
  TripHistory: undefined;
  InfoHub: { initialSegment?: 'safety' | 'help' | 'about' } | undefined;
};

// Composite navigation type for screens inside tabs that need to navigate to stack screens
export type HomeScreenNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'HomeTab'>,
  StackNavigationProp<RootStackParamList>
>;

export type FavoritesNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'Favorites'>,
  StackNavigationProp<RootStackParamList>
>;

export type MessagesNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'Notifications'>,
  StackNavigationProp<RootStackParamList>
>;

export type ProfileNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'Profile'>,
  StackNavigationProp<RootStackParamList>
>;
