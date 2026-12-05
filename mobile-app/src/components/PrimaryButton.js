import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../theme';

export default function PrimaryButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  testID,
}) {
  const secondary = variant === 'secondary';
  const danger = variant === 'danger';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.secondary : danger ? styles.danger : styles.primary,
        pressed && !disabled && !loading ? styles.pressed : null,
        disabled || loading ? styles.disabled : null,
      ]}>
      {loading ? (
        <ActivityIndicator
          color={secondary ? colors.blue : danger ? colors.red : colors.white}
        />
      ) : (
        <Text
          style={[
            styles.title,
            secondary ? styles.secondaryTitle : danger ? styles.dangerTitle : null,
          ]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 13,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 18,
  },
  primary: {
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.blueSoft,
    borderColor: '#D5E2FF',
    borderWidth: 1,
  },
  danger: {
    backgroundColor: colors.redSoft,
    borderColor: '#FECACA',
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.88,
  },
  disabled: {
    opacity: 0.65,
  },
  title: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryTitle: {
    color: colors.blueDark,
  },
  dangerTitle: {
    color: colors.red,
  },
});
