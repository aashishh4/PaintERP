import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertCircle,
  Building2,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { apiClient } from '../../services/apiClient';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

/**
 * Distributor-only Assigned Dealer Network Screen.
 * Backed by GET /api/v1/distributor/dealers (enforced by backend requireDistributor + parentDistributorId).
 */
export default function MyDealersScreen({ navigation }) {
  const [dealers, setDealers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const fetchAssignedDealers = useCallback(async () => {
    setError('');
    try {
      const res = await apiClient.get('/distributor/dealers');
      if (!res.data?.success || !Array.isArray(res.data.data)) {
        throw new Error('Invalid response received from dealer network API.');
      }
      setDealers(res.data.data);
    } catch (err) {
      setDealers([]);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Unable to load assigned dealers.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useScreenFocusRefresh(fetchAssignedDealers, { navigation });

  const onRefresh = () => {
    setRefreshing(true);
    fetchAssignedDealers();
  };

  const filtered = dealers.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return true;
    }
    return (
      d.businessName?.toLowerCase().includes(q) ||
      d.tradeName?.toLowerCase().includes(q) ||
      d.gstin?.toLowerCase().includes(q) ||
      d.address?.city?.toLowerCase().includes(q) ||
      d.stateName?.toLowerCase().includes(q) ||
      d.contact?.phone?.includes(q)
    );
  });

  const renderDealerCard = ({ item }) => {
    const location = [item.address?.city, item.stateName || item.address?.state]
      .filter(Boolean)
      .join(', ');

    return (
      <View style={styles.card} testID={`assigned-dealer-card-${item._id}`}>
        <View style={styles.cardHeader}>
          <View style={styles.iconBox}>
            <Store size={18} color={colors.emerald} />
          </View>
          <View style={styles.titleBlock}>
            <Text style={styles.businessName} numberOfLines={1}>
              {item.businessName}
            </Text>
            {item.tradeName && item.tradeName !== item.businessName ? (
              <Text style={styles.tradeName} numberOfLines={1}>
                {item.tradeName}
              </Text>
            ) : null}
          </View>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{item.status || 'ACTIVE'}</Text>
          </View>
        </View>

        <View style={styles.metaList}>
          {location ? (
            <View style={styles.metaRow}>
              <MapPin size={13} color={colors.muted} />
              <Text style={styles.metaText}>{location}</Text>
            </View>
          ) : null}
          {item.contact?.phone ? (
            <View style={styles.metaRow}>
              <Phone size={13} color={colors.muted} />
              <Text style={styles.metaText}>{item.contact.phone}</Text>
            </View>
          ) : null}
          {item.contact?.email ? (
            <View style={styles.metaRow}>
              <Mail size={13} color={colors.muted} />
              <Text style={styles.metaText}>{item.contact.email}</Text>
            </View>
          ) : null}
          <View style={styles.metaRow}>
            <ShieldCheck size={13} color={colors.blue} />
            <Text style={styles.gstText}>
              GSTIN: {item.gstin || 'Not provided'}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container} testID="my-dealers-screen">
      <AppHeader
        title="My Dealers"
        subtitle={`${dealers.length} assigned ${dealers.length === 1 ? 'dealer' : 'dealers'}`}
        onBack={() => navigation.goBack()}
      />

      <View style={styles.searchBox}>
        <Search size={16} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search assigned dealer, city, GSTIN..."
          placeholderTextColor={colors.muted}
          autoCorrect={false}
        />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={styles.stateText}>Loading assigned dealers...</Text>
        </View>
      ) : error ? (
        <View style={styles.center} testID="my-dealers-error">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Dealers</Text>
          <Text style={styles.stateText}>{error}</Text>
          <View style={styles.retryWrap}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                fetchAssignedDealers();
              }}
            />
          </View>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item._id)}
          renderItem={renderDealerCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Building2 size={38} color={colors.mutedLight} />
              <Text style={styles.emptyTitle}>No Assigned Dealers Found</Text>
              <Text style={styles.stateText}>
                {search.trim()
                  ? 'No assigned dealers match your search filter.'
                  : 'Dealers assigned to your distributorship by Nature Tree Paints will appear here.'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 44,
    fontSize: 14,
    color: colors.ink,
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.emeraldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  businessName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.navy,
  },
  tradeName: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  statusBadge: {
    backgroundColor: colors.emeraldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.forestGreen,
  },
  metaList: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    gap: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  metaText: {
    fontSize: 12,
    color: colors.ink,
  },
  gstText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.blueDark,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: spacing.lg,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 12,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 12,
  },
  stateText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
  },
  retryWrap: {
    width: '60%',
    marginTop: 18,
  },
});
