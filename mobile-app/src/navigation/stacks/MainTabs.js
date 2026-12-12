import React from 'react';
import { StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LayoutDashboard,
  PackageSearch,
  Boxes,
  ReceiptText,
  Menu,
} from 'lucide-react-native';
import DashboardScreen from '../../screens/main/DashboardScreen';
import CatalogScreen from '../../screens/main/CatalogScreen';
import InventoryScreen from '../../screens/inventory/InventoryScreen';
import BillingScreen from '../../screens/billing/BillingScreen';
import MoreMenuScreen from '../../screens/main/MoreMenuScreen';
import { colors } from '../../theme';

const Tab = createBottomTabNavigator();

function TabIcon({ Icon, focused, color }) {
  return (
    <View style={[styles.tabIconContainer, focused && styles.tabIconContainerFocused]}>
      <Icon
        color={color}
        size={21}
        strokeWidth={focused ? 2.4 : 1.8}
      />
    </View>
  );
}

export default function MainTabs() {
  const insets = useSafeAreaInsets();
  // Safe calculation for bottom padding on Android (handles both gesture nav and 3-button nav)
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;
  const tabHeight = 58 + bottomInset;

  return (
    <Tab.Navigator
      initialRouteName="Home"
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#7F1D1D',
        tabBarInactiveTintColor: '#6B7280',
        tabBarLabelPosition: 'below-icon',
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
          marginTop: 2,
          marginBottom: 3,
        },
        tabBarItemStyle: {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 2,
        },
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: '#EFECE6',
          borderTopWidth: 1,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          height: tabHeight,
          paddingBottom: bottomInset,
          paddingTop: 6,
          elevation: 12,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
      }}>
      <Tab.Screen
        name="Home"
        component={DashboardScreen}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon Icon={LayoutDashboard} focused={focused} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Products"
        component={CatalogScreen}
        options={{
          tabBarLabel: 'Products',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon Icon={PackageSearch} focused={focused} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Inventory"
        component={InventoryScreen}
        options={{
          tabBarLabel: 'Inventory',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon Icon={Boxes} focused={focused} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Billing"
        component={BillingScreen}
        options={{
          tabBarLabel: 'Billing',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon Icon={ReceiptText} focused={focused} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="More"
        component={MoreMenuScreen}
        options={{
          tabBarLabel: 'More',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon Icon={Menu} focused={focused} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabIconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 14,
  },
  tabIconContainerFocused: {
    backgroundColor: 'transparent',
  },
});
