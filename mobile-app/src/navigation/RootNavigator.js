import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import SplashScreen from '../components/SplashScreen';
import { withRoleGuard } from '../components/RoleGuard';
import { resolveWorkspaceRole } from '../utils/roleUtils';
import { colors } from '../theme';
import AuthStack from './stacks/AuthStack';
import MainTabs from './stacks/MainTabs';

// Sub-screens
import CreateInvoiceScreen from '../screens/billing/CreateInvoiceScreen';
import InvoiceDetailScreen from '../screens/billing/InvoiceDetailScreen';
import CustomerListScreen from '../screens/parties/CustomerListScreen';
import CustomerDetailScreen from '../screens/parties/CustomerDetailScreen';
import MyDealersScreen from '../screens/parties/MyDealersScreen';
import PurchaseEntryScreen from '../screens/purchases/PurchaseEntryScreen';
import MallOrdersScreen from '../screens/purchases/MallOrdersScreen';
import PaymentReceiptScreen from '../screens/payments/PaymentReceiptScreen';
import LedgerScreen from '../screens/ledger/LedgerScreen';
import PartyLedgerDetailScreen from '../screens/ledger/PartyLedgerDetailScreen';
import ExpensesScreen from '../screens/expenses/ExpensesScreen';
import AddExpenseScreen from '../screens/expenses/AddExpenseScreen';
import ExpenseDetailScreen from '../screens/expenses/ExpenseDetailScreen';
import SalesReturnsScreen from '../screens/returns/SalesReturnsScreen';
import CreateSalesReturnScreen from '../screens/returns/CreateSalesReturnScreen';
import SalesReturnDetailScreen from '../screens/returns/SalesReturnDetailScreen';
import PurchaseReturnsScreen from '../screens/returns/PurchaseReturnsScreen';
import CreatePurchaseReturnScreen from '../screens/returns/CreatePurchaseReturnScreen';
import PurchaseReturnDetailScreen from '../screens/returns/PurchaseReturnDetailScreen';
import StockMovementHistoryScreen from '../screens/inventory/StockMovementHistoryScreen';
import ReportsScreen from '../screens/reports/ReportsScreen';
import GstComplianceHubScreen from '../screens/gst/GstComplianceHubScreen';
import NotificationsScreen from '../screens/main/NotificationsScreen';
import AppHealthScreen from '../screens/main/AppHealthScreen';
import ProfileScreen from '../screens/main/ProfileScreen';
import ForceChangePasswordScreen from '../screens/auth/ForceChangePasswordScreen';

const GuardedMyDealers = withRoleGuard(MyDealersScreen, 'MyDealers', 'My Dealers');
const GuardedCreateInvoice = withRoleGuard(CreateInvoiceScreen, 'CreateInvoice', 'New Sales Invoice');
const GuardedInvoiceDetail = withRoleGuard(InvoiceDetailScreen, 'InvoiceDetail', 'Invoice Details');
const GuardedCustomerList = withRoleGuard(CustomerListScreen, 'CustomerList', 'Customers & Parties');
const GuardedCustomerDetail = withRoleGuard(CustomerDetailScreen, 'CustomerDetail', 'Party Details');
const GuardedMallOrders = withRoleGuard(MallOrdersScreen, 'MallOrders', 'NTP Partner Orders');
const GuardedPurchaseEntry = withRoleGuard(PurchaseEntryScreen, 'PurchaseEntry', 'Purchase / Inward Stock');
const GuardedPaymentReceipt = withRoleGuard(PaymentReceiptScreen, 'PaymentReceipt', 'Payment Receipts');
const GuardedLedger = withRoleGuard(LedgerScreen, 'Ledger', 'Party Ledger');
const GuardedPartyLedgerDetail = withRoleGuard(PartyLedgerDetailScreen, 'PartyLedgerDetail', 'Ledger Statement');
const GuardedExpenses = withRoleGuard(ExpensesScreen, 'Expenses', 'Expenses');
const GuardedAddExpense = withRoleGuard(AddExpenseScreen, 'AddExpense', 'Add Expense');
const GuardedExpenseDetail = withRoleGuard(ExpenseDetailScreen, 'ExpenseDetail', 'Expense Details');
const GuardedSalesReturns = withRoleGuard(SalesReturnsScreen, 'SalesReturns', 'Sales Returns');
const GuardedCreateSalesReturn = withRoleGuard(CreateSalesReturnScreen, 'CreateSalesReturn', 'New Sales Return');
const GuardedSalesReturnDetail = withRoleGuard(SalesReturnDetailScreen, 'SalesReturnDetail', 'Sales Return Details');
const GuardedPurchaseReturns = withRoleGuard(PurchaseReturnsScreen, 'PurchaseReturns', 'Purchase Returns');
const GuardedCreatePurchaseReturn = withRoleGuard(CreatePurchaseReturnScreen, 'CreatePurchaseReturn', 'New Purchase Return');
const GuardedPurchaseReturnDetail = withRoleGuard(PurchaseReturnDetailScreen, 'PurchaseReturnDetail', 'Purchase Return Details');
const GuardedStockMovementHistory = withRoleGuard(StockMovementHistoryScreen, 'StockMovementHistory', 'Stock Movement History');
const GuardedReports = withRoleGuard(ReportsScreen, 'Reports', 'Financial & GST Reports');
const GuardedGstComplianceHub = withRoleGuard(
  GstComplianceHubScreen,
  'GstComplianceHub',
  'GST Compliance Hub',
);

const Stack = createNativeStackNavigator();
const MIN_SPLASH_MS = 900;

export default function RootNavigator() {
  const { status, profile } = useAuth();
  const [minSplashElapsed, setMinSplashElapsed] = useState(
    process.env.NODE_ENV === 'test',
  );

  useEffect(() => {
    if (minSplashElapsed) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setMinSplashElapsed(true);
    }, MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [minSplashElapsed]);

  if (status === 'loading' || !minSplashElapsed) {
    return <SplashScreen message="Preparing your secure workspace..." />;
  }

  const mustChangePassword = profile?.user?.mustChangePassword === true;
  const roleInfo = resolveWorkspaceRole(profile);

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}>
        {status === 'authenticated' ? (
          mustChangePassword ? (
            <Stack.Screen
              name="ForceChangePassword"
              component={ForceChangePasswordScreen}
            />
          ) : (
            <>
              <Stack.Screen name="Workspace" component={MainTabs} />
              {roleInfo.isDistributor ? (
                <Stack.Screen name="MyDealers" component={GuardedMyDealers} />
              ) : null}
              <Stack.Screen name="CreateInvoice" component={GuardedCreateInvoice} />
              <Stack.Screen name="InvoiceDetail" component={GuardedInvoiceDetail} />
              <Stack.Screen name="CustomerList" component={GuardedCustomerList} />
              <Stack.Screen name="CustomerDetail" component={GuardedCustomerDetail} />
              <Stack.Screen name="MallOrders" component={GuardedMallOrders} />
              <Stack.Screen name="PurchaseEntry" component={GuardedPurchaseEntry} />
              <Stack.Screen name="PaymentReceipt" component={GuardedPaymentReceipt} />
              <Stack.Screen name="Ledger" component={GuardedLedger} />
              <Stack.Screen name="PartyLedgerDetail" component={GuardedPartyLedgerDetail} />
              <Stack.Screen name="Expenses" component={GuardedExpenses} />
              <Stack.Screen name="AddExpense" component={GuardedAddExpense} />
              <Stack.Screen name="ExpenseDetail" component={GuardedExpenseDetail} />
              <Stack.Screen name="SalesReturns" component={GuardedSalesReturns} />
              <Stack.Screen name="CreateSalesReturn" component={GuardedCreateSalesReturn} />
              <Stack.Screen name="SalesReturnDetail" component={GuardedSalesReturnDetail} />
              <Stack.Screen name="PurchaseReturns" component={GuardedPurchaseReturns} />
              <Stack.Screen name="CreatePurchaseReturn" component={GuardedCreatePurchaseReturn} />
              <Stack.Screen name="PurchaseReturnDetail" component={GuardedPurchaseReturnDetail} />
              <Stack.Screen name="StockMovementHistory" component={GuardedStockMovementHistory} />
              <Stack.Screen name="Reports" component={GuardedReports} />
              <Stack.Screen name="GstComplianceHub" component={GuardedGstComplianceHub} />
              <Stack.Screen name="Notifications" component={NotificationsScreen} />
              <Stack.Screen name="AppHealth" component={AppHealthScreen} />
              <Stack.Screen name="Profile" component={ProfileScreen} />
            </>
          )
        ) : (
          <Stack.Screen name="Auth" component={AuthStack} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
