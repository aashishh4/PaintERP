import React from 'react';
import { Platform, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/auth/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar
          backgroundColor="#FFFFFF"
          barStyle="dark-content"
          animated
          translucent={Platform.OS === 'android'}
        />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
