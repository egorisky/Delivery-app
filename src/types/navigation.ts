// src/types/navigation.ts
import { StackNavigationProp } from '@react-navigation/stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp } from '@react-navigation/native';

// Main Stack Navigator Parameters
export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  ProfileSetup: undefined;
  EditProfile: undefined;
  MainTabs: undefined;
  Account: undefined;
  Home: undefined;
  CreateDelivery: undefined;
  DeliveryDetails: { deliveryId: string };
  CreateTrip: undefined;
  ActiveDelivery: { deliveryId: string };
  UserProfile: { userId: string; deliveryId: string };
  MyDeliveries: undefined;
};

// Bottom Tab Navigator Parameters
export type TabParamList = {
  HomeTab: undefined;
  PostTab: undefined;
  Favorites: undefined;
  Notifications: undefined;
  Profile: undefined;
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
  BottomTabNavigationProp<TabParamList, 'Messages'>,
  StackNavigationProp<RootStackParamList>
>;



export type ProfileNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, 'Profile'>,
  StackNavigationProp<RootStackParamList>
>;