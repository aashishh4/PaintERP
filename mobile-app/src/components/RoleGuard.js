import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import AppHeader from './AppHeader';
import PrimaryButton from './PrimaryButton';
import { useAuth } from '../auth/AuthContext';
import { canAccessRoute, resolveWorkspaceRole } from '../utils/roleUtils';
import { colors, spacing } from '../theme';

/**
 * Navigation-level role and permission guard protecting restricted screens
 * against direct/programmatic navigation by unauthorized roles or staff.
 */
export function RoleGuard({ routeName, title = 'Access Restricted', navigation, children }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);

  if (!canAccessRoute(roleInfo, routeName)) {
    const handleGoBack = () => {
      if (navigation?.canGoBack?.()) {
        navigation.goBack();
      } else {
        navigation?.navigate?.('Workspace', { screen: 'Home' });
      }
    };

    return (
      <View style={styles.container} testID={`access-denied-${routeName}`}>
        <AppHeader title={title} onBack={handleGoBack} />
        <View style={styles.body}>
          <View style={styles.iconBox}>
            <ShieldAlert size={36} color={colors.red} />
          </View>
          <Text style={styles.heading}>Access Restricted</Text>
          <Text style={styles.message}>
            Your current role ({roleInfo.roleBadgeText}) does not have permission
            to view this module.
          </Text>
          <View style={styles.btnWrap}>
            <PrimaryButton title="Go Back" variant="secondary" onPress={handleGoBack} />
          </View>
        </View>
      </View>
    );
  }

  return children;
}

/**
 * Higher-order screen wrapper for Stack.Screen components.
 */
export function withRoleGuard(Component, routeName, restrictedTitle) {
  return function GuardedScreen(props) {
    return (
      <RoleGuard
        routeName={routeName}
        title={restrictedTitle}
        navigation={props.navigation}>
        <Component {...props} />
      </RoleGuard>
    );
  };
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  iconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.navy,
    textAlign: 'center',
  },
  message: {
    fontSize: 13.5,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  btnWrap: {
    width: '60%',
    marginTop: 20,
  },
});

export default RoleGuard;
