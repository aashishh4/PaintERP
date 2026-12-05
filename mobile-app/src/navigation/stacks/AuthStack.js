import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ForgotPasswordScreen from '../../screens/auth/ForgotPasswordScreen';
import LoginScreen from '../../screens/auth/LoginScreen';
import RegisterScreen from '../../screens/auth/RegisterScreen';
import CheckStatusScreen from '../../screens/auth/CheckStatusScreen';
import ApplicationSubmittedScreen from '../../screens/auth/ApplicationSubmittedScreen';
import PasswordSetupScreen from '../../screens/auth/PasswordSetupScreen';
import { colors } from '../../theme';

const Stack = createNativeStackNavigator();

export default function AuthStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.canvas },
        animation: 'slide_from_right',
      }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="ApplicationSubmitted" component={ApplicationSubmittedScreen} />
      <Stack.Screen name="PasswordSetup" component={PasswordSetupScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="CheckStatus" component={CheckStatusScreen} />
    </Stack.Navigator>
  );
}
