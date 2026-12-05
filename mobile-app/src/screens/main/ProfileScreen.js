import React from 'react';
import { ScrollView, StyleSheet, Text, View, Alert } from 'react-native';
import { Building2, ShieldCheck, UserRound, LogOut } from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { BRAND } from '../../config/branding';
import { colors, spacing } from '../../theme';

const roleLabels = {
  SUPER_ADMIN: 'Super Admin',
  MANUFACTURER: 'Manufacturer',
  DISTRIBUTOR: 'Authorized Distributor',
  DEALER: 'Authorized Dealer',
  STAFF: 'Staff',
};

function Detail({ label, value }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || 'Not provided'}</Text>
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const { profile, signOut } = useAuth();
  const user = profile?.user;
  const seller = profile?.seller;

  const handleLogout = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
            } catch (err) {
              console.warn('Sign out error:', err);
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Account & Business Profile"
        subtitle={BRAND.legalEntity}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingTop: 14 }]}>
        <Text style={styles.brandTitle}>{BRAND.companyName}</Text>
        <Text style={styles.heading}>Account & Business Profile</Text>
        <Text style={styles.subheading}>
          Registered operator and tax billing identity.
        </Text>

      <View style={styles.card}>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <UserRound color={colors.blue} size={25} />
          </View>
          <View style={styles.identityText}>
            <Text style={styles.name}>{user?.name || 'Partner Account'}</Text>
            <Text style={styles.role}>
              {roleLabels[user?.role] || user?.role || 'Authorized Seller'}
            </Text>
          </View>
        </View>
        <Detail label="Email Address" value={user?.email} />
        <Detail label="Mobile Phone" value={user?.phone} />
      </View>

      <View style={styles.sectionHeading}>
        <Building2 color={colors.blue} size={18} />
        <Text style={styles.sectionTitle}>Registered Legal Identity</Text>
      </View>
      <View style={styles.card}>
        <Detail label="Firm / Business Legal Name" value={seller?.businessName} />
        <Detail label="Trade / Shop Name" value={seller?.tradeName} />
        <Detail label="Business Role" value={seller?.sellerType} />
        <Detail label="GSTIN" value={seller?.gstin || 'UNREGISTERED'} />
        <Detail label="Registered State" value={`${seller?.stateName || 'Madhya Pradesh'} (${seller?.stateCode || '23'})`} />
        <Detail label="Address" value={seller?.address?.street ? `${seller.address.street}, ${seller.address.city}` : seller?.address?.city} />
      </View>

      <View style={styles.securityNote}>
        <ShieldCheck color={colors.green} size={18} />
        <Text style={styles.securityText}>
          Authorized seller profile linked to {BRAND.companyName}. All tax invoices and accounting records legally belong to this registered business.
        </Text>
      </View>

      <PrimaryButton
        title="App Health & Network Diagnostics"
        onPress={() => navigation.navigate('AppHealth')}
        variant="secondary"
      />

      <View style={{ height: 12 }} />

      <PrimaryButton
        title="Sign Out"
        onPress={handleLogout}
        variant="danger"
      />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  content: { padding: spacing.md, paddingBottom: 110 },
  brandTitle: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 6,
  },
  heading: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 2 },
  subheading: { color: colors.muted, fontSize: 13, marginBottom: spacing.md, marginTop: 4 },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
  },
  identity: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingVertical: spacing.md,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    marginRight: spacing.sm,
    width: 44,
  },
  identityText: { flex: 1 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  role: { color: colors.blue, fontSize: 12, fontWeight: '700', marginTop: 2 },
  detail: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
  },
  detailLabel: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  detailValue: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: 2 },
  sectionHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: spacing.xs,
    marginTop: spacing.xs,
  },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', marginLeft: 6 },
  securityNote: {
    alignItems: 'center',
    backgroundColor: colors.greenSoft,
    borderColor: '#bbf7d0',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: spacing.md,
    padding: spacing.sm,
  },
  securityText: { color: colors.green, flex: 1, fontSize: 11, fontWeight: '600', marginLeft: 8 },
});
