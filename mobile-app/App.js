import React from 'react';
import { StatusBar } from 'react-native';
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import { AuthProvider } from './src/auth/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <StatusBar
          backgroundColor="#FFFFFF"
          barStyle="dark-content"
          animated
          translucent={false}
        />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
