// App.tsx - Main entry point of the application
import React from 'react'; // Import React library for creating components
import { SafeAreaProvider } from 'react-native-safe-area-context'; // Provides safe area context for different device screens
import AppNavigator from './src/navigation/AppNavigator'; // Import our main navigation component

function App(): React.JSX.Element { // Main app component with TypeScript return type
  return (
    <SafeAreaProvider> {/* Wrap entire app to handle safe area insets (notches, status bars) */}
      <AppNavigator /> {/* Load the main navigation structure */}
    </SafeAreaProvider>
  );
}

export default App; // Export App component as default export for React Native to load