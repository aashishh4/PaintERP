import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { BackHandler, Image, Text, TextInput } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(key => Promise.resolve(store[key] || null)),
      setItem: jest.fn((key, val) => {
        store[key] = val;
        return Promise.resolve();
      }),
      removeItem: jest.fn(key => {
        delete store[key];
        return Promise.resolve();
      }),
      clear: jest.fn(() => {
        for (const k of Object.keys(store)) delete store[k];
        return Promise.resolve();
      }),
    },
  };
});

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    acceptSession: jest.fn(),
    startupError: '',
    signOut: jest.fn(),
    profile: {
      user: { name: 'Ramesh Sharma', role: 'DISTRIBUTOR', email: 'dist@test.com' },
      seller: { businessName: 'Sharma Paints', sellerType: 'DISTRIBUTOR' },
    },
  }),
}));

jest.mock('../src/services/authService', () => ({
  getRegistrationPolicy: jest.fn(() =>
    Promise.resolve({ gumastaRequired: true }),
  ),
  isMobileSellerProfile: jest.fn(() => true),
  login: jest.fn(),
  submitRegistrationRequest: jest.fn(),
}));

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: jest.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
    post: jest.fn(() => Promise.resolve({ data: { success: true, data: {} } })),
    defaults: { baseURL: 'http://10.0.2.2:5000/api/v1', headers: { common: {} } },
  },
  getActiveBaseUrl: jest.fn(() => 'http://10.0.2.2:5000/api/v1'),
  verifyBackendHealth: jest.fn(() =>
    Promise.resolve({ connected: true, message: 'OK' }),
  ),
}));

jest.mock('@react-native-documents/picker', () => ({
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: jest.fn(() => false),
  pick: jest.fn(),
  types: { images: 'image/*', pdf: 'application/pdf' },
}));

jest.mock('lucide-react-native', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') {
          return true;
        }
        return props => ReactModule.createElement(View, { ...props, testID: props.testID || `icon-${String(prop)}` });
      },
    },
  );
});

import SplashScreen from '../src/components/SplashScreen';
import AppHeader from '../src/components/AppHeader';
import LoginScreen from '../src/screens/auth/LoginScreen';
import RegisterScreen from '../src/screens/auth/RegisterScreen';
import ApplicationSubmittedScreen from '../src/screens/auth/ApplicationSubmittedScreen';
import ProfileScreen from '../src/screens/main/ProfileScreen';
import {
  INDIA_STATES_AND_UTS,
  SORTED_STATES_AND_UTS,
  getCitiesForState,
  getGstCodeForState,
} from '../src/data/indiaStatesCities';

function extractAllText(renderer) {
  return renderer.root
    .findAllByType(Text)
    .map(node => {
      const c = node.props.children;
      if (Array.isArray(c)) {
        return c.filter(x => typeof x === 'string' || typeof x === 'number').join('');
      }
      return typeof c === 'string' || typeof c === 'number' ? String(c) : '';
    });
}

describe('PaintERP Mobile App UI/UX Fixes (Part 1)', () => {
  test('1. Splash screen displays Nature Tree Paints logo and exact branding text', async () => {
    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<SplashScreen />);
    });

    const logo = renderer.root.findByProps({ testID: 'splash-logo' });
    expect(logo.type).toBe(Image);
    expect(logo.props.source).toBeTruthy();
    expect(logo.props.resizeMode).toBe('contain');

    const texts = extractAllText(renderer);
    expect(texts).toContain('NATURE TREE PAINTS PVT. LTD.');
    expect(texts).toContain('For a Beautiful Tomorrow');
    expect(texts).toContain('PaintERP');
  });

  test('2. Sign In screen keeps login inputs & Create a Business Account flow while removing "New to PaintERP?" and technical footer', async () => {
    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LoginScreen navigation={{ navigate }} />,
      );
      await Promise.resolve();
    });

    const fields = renderer.root.findAllByType(TextInput);
    expect(fields).toHaveLength(2);
    expect(fields.map(field => field.props.accessibilityLabel)).toEqual([
      'Email or Mobile Number',
      'Password',
    ]);

    const joinedText = extractAllText(renderer).join(' ');
    expect(joinedText).not.toContain('New to PaintERP?');
    expect(joinedText).not.toContain('Protected with Nature Tree Enterprise');
    expect(joinedText).not.toContain('multi-tenant security');

    // Create a Business Account button must exist and navigate to Register
    const createAccountBtn = renderer.root
      .findAllByProps({ testID: 'login-create-account' })
      .find(node => typeof node.props.onPress === 'function');
    expect(createAccountBtn).toBeTruthy();
    await ReactTestRenderer.act(() => createAccountBtn.props.onPress());
    expect(navigate).toHaveBeenCalledWith('Register');

    // No unnecessary back arrow on Sign In screen
    expect(
      renderer.root.findAllByProps({ testID: 'header-back-button' }),
    ).toHaveLength(0);
  });

  test('3. All 28 Indian States and 8 Union Territories (36 total) with state-specific cities exist', () => {
    expect(INDIA_STATES_AND_UTS).toHaveLength(36);
    expect(SORTED_STATES_AND_UTS).toHaveLength(36);

    const states = INDIA_STATES_AND_UTS.filter(s => s.type === 'State');
    const uts = INDIA_STATES_AND_UTS.filter(s => s.type === 'Union Territory');
    expect(states).toHaveLength(28);
    expect(uts).toHaveLength(8);

    const mpCities = getCitiesForState('Madhya Pradesh');
    expect(mpCities.length).toBeGreaterThan(50);
    expect(mpCities).toEqual(
      expect.arrayContaining(['Indore', 'Bhopal', 'Gwalior', 'Jabalpur', 'Ujjain']),
    );
    expect(mpCities).not.toContain('Mumbai');
    expect(mpCities).not.toContain('Bengaluru');

    const mhCities = getCitiesForState('Maharashtra');
    expect(mhCities).toEqual(
      expect.arrayContaining(['Mumbai', 'Pune', 'Nagpur', 'Nashik']),
    );
    expect(mhCities).not.toContain('Indore');

    expect(getGstCodeForState('Madhya Pradesh')).toBe('23');
    expect(getGstCodeForState('Maharashtra')).toBe('27');
    expect(getGstCodeForState('Ladakh')).toBe('38');
    expect(getGstCodeForState('Jammu and Kashmir')).toBe('01');
  });

  test('4. Register screen: removes GST Yes/No, enforces State -> City dropdowns, clears City on State change, preserves data on back', async () => {
    const goBack = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <RegisterScreen navigation={{ goBack, canGoBack: () => true, popToTop: jest.fn(), replace: jest.fn() }} />,
      );
      await Promise.resolve();
    });

    // Step 0: Distributor / Dealer selection
    const step0Texts = extractAllText(renderer);
    expect(step0Texts).toContain('Distributor');
    expect(step0Texts).toContain('Dealer');
    expect(step0Texts).not.toContain('Manufacturer');

    const distributorChoice = renderer.root.findByProps({
      testID: 'business-type-distributor',
    });
    await ReactTestRenderer.act(() => distributorChoice.props.onPress());

    const continueButton = renderer.root.findByProps({
      testID: 'registration-continue',
    });
    await ReactTestRenderer.act(() => continueButton.props.onPress());

    // Step 1: Owner details
    const ownerInputs = renderer.root.findAllByType(TextInput);
    expect(ownerInputs.map(field => field.props.accessibilityLabel)).toEqual([
      'Owner full name *',
      'Mobile number *',
      'Email address *',
    ]);
    await ReactTestRenderer.act(() => {
      ownerInputs[0].props.onChangeText('Ashish Patel');
      ownerInputs[1].props.onChangeText('9876543210');
      ownerInputs[2].props.onChangeText('ashish@paintshop.in');
    });

    await ReactTestRenderer.act(() => continueButton.props.onPress());

    // Step 2: Business details
    const step2Text = extractAllText(renderer).join(' ');
    // GST Registered? Yes/No must NOT exist
    expect(step2Text).not.toContain('GST registered?');
    expect(step2Text).toContain('GSTIN (Optional)');

    // State & City dropdowns exist; City is initially disabled before State is selected
    const findSelectButton = testID =>
      renderer.root
        .findAllByProps({ testID })
        .find(node => typeof node.props.onPress === 'function');

    const stateSelect = findSelectButton('register-state-select');
    const citySelectBefore = findSelectButton('register-city-select');
    expect(citySelectBefore.props.accessibilityState.disabled).toBe(true);

    // Select State: Madhya Pradesh -> open modal and pick Madhya Pradesh
    await ReactTestRenderer.act(() => stateSelect.props.onPress());
    const mpOption = renderer.root
      .findAllByProps({ accessibilityRole: 'menuitem' })
      .find(item =>
        item.findAllByType(Text).some(t => t.props.children === 'Madhya Pradesh'),
      );
    expect(mpOption).toBeTruthy();
    await ReactTestRenderer.act(() => mpOption.props.onPress());

    // City select should now be enabled
    const citySelectAfter = findSelectButton('register-city-select');
    expect(citySelectAfter.props.accessibilityState.disabled).toBe(false);

    // Select City: search "Indore" and select it
    await ReactTestRenderer.act(() => citySelectAfter.props.onPress());
    const citySearchInput = renderer.root.findByProps({
      testID: 'register-city-select-search',
    });
    await ReactTestRenderer.act(() => citySearchInput.props.onChangeText('Indore'));
    const indoreOption = renderer.root
      .findAllByProps({ accessibilityRole: 'menuitem' })
      .find(item =>
        item.findAllByType(Text).some(t => t.props.children === 'Indore'),
      );
    expect(indoreOption).toBeTruthy();
    await ReactTestRenderer.act(() => indoreOption.props.onPress());
    expect(extractAllText(renderer)).toContain('Indore');

    // Change State to Maharashtra -> City MUST clear
    const stateSelect2 = findSelectButton('register-state-select');
    await ReactTestRenderer.act(() => stateSelect2.props.onPress());
    const stateSearchInput = renderer.root.findByProps({
      testID: 'register-state-select-search',
    });
    await ReactTestRenderer.act(() => stateSearchInput.props.onChangeText('Maharashtra'));
    const mhOption = renderer.root
      .findAllByProps({ accessibilityRole: 'menuitem' })
      .find(item =>
        item.findAllByType(Text).some(t => t.props.children === 'Maharashtra'),
      );
    expect(mhOption).toBeTruthy();
    await ReactTestRenderer.act(() => mhOption.props.onPress());
    expect(extractAllText(renderer)).not.toContain('Indore');

    // Select Pune in Maharashtra via search and fill required fields, leave GSTIN blank
    const citySelectMh = findSelectButton('register-city-select');
    await ReactTestRenderer.act(() => citySelectMh.props.onPress());
    const citySearchMh = renderer.root.findByProps({
      testID: 'register-city-select-search',
    });
    await ReactTestRenderer.act(() => citySearchMh.props.onChangeText('Pune'));
    const puneOption = renderer.root
      .findAllByProps({ accessibilityRole: 'menuitem' })
      .find(item =>
        item.findAllByType(Text).some(t => t.props.children === 'Pune'),
      );
    expect(puneOption).toBeTruthy();
    await ReactTestRenderer.act(() => puneOption.props.onPress());

    const step2Inputs = renderer.root.findAllByType(TextInput);
    const businessNameInput = step2Inputs.find(
      i => i.props.accessibilityLabel === 'Firm / business name *',
    );
    const addressInput = step2Inputs.find(
      i => i.props.accessibilityLabel === 'Business address *',
    );
    const pinInput = step2Inputs.find(
      i => i.props.accessibilityLabel === 'PIN code *',
    );
    const gstinInput = step2Inputs.find(
      i => i.props.accessibilityLabel === 'GSTIN (Optional)',
    );

    await ReactTestRenderer.act(() => {
      businessNameInput.props.onChangeText('Patel Paints & Hardware');
      addressInput.props.onChangeText('12 MG Road, Camp');
      pinInput.props.onChangeText('411001');
    });

    // Invalid GSTIN should show validation error
    await ReactTestRenderer.act(() => {
      gstinInput.props.onChangeText('INVALID123');
    });
    await ReactTestRenderer.act(() => continueButton.props.onPress());
    expect(extractAllText(renderer).join(' ')).toContain('valid 15-character GSTIN');

    // Clear GSTIN (blank) -> should advance cleanly to Step 3 (Documents)
    await ReactTestRenderer.act(() => {
      gstinInput.props.onChangeText('');
    });
    await ReactTestRenderer.act(() => continueButton.props.onPress());
    expect(extractAllText(renderer).join(' ')).toContain('Business documents');

    // Press header back button -> returns to Step 2 and preserves business data!
    const backBtn = findSelectButton('register-back-button');
    await ReactTestRenderer.act(() => backBtn.props.onPress());
    const preservedInputs = renderer.root.findAllByType(TextInput);
    const preservedBusiness = preservedInputs.find(
      i => i.props.accessibilityLabel === 'Firm / business name *',
    );
    expect(preservedBusiness.props.value).toBe('Patel Paints & Hardware');
    expect(goBack).not.toHaveBeenCalled();

    // Valid Maharashtra GSTIN -> should also advance cleanly to Step 3
    const preservedGstin = preservedInputs.find(
      i => i.props.accessibilityLabel === 'GSTIN (Optional)',
    );
    await ReactTestRenderer.act(() => {
      preservedGstin.props.onChangeText('27AAACT2727Q1ZW');
    });
    await ReactTestRenderer.act(() => continueButton.props.onPress());
    expect(extractAllText(renderer).join(' ')).toContain('Business documents');
  });

  test('5. ApplicationSubmittedScreen displays logo, actual reference ID, business name, PENDING APPROVAL, and Back to Login', async () => {
    const popToTop = jest.fn();
    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ApplicationSubmittedScreen
          navigation={{ popToTop, navigate }}
          route={{
            params: {
              reference: 'PER-20261118-9A8B7C6D',
              status: 'PENDING',
              businessName: 'Patel Paints & Hardware',
              ownerName: 'Ashish Patel',
              sellerType: 'DISTRIBUTOR',
              city: 'Indore',
              state: 'Madhya Pradesh',
              submittedAt: '2026-11-18T10:30:00.000Z',
              documents: ['gumastaCertificate'],
              contact: 'ashish@paintshop.in',
            },
          }}
        />,
      );
    });

    const logo = renderer.root.findByProps({ testID: 'submitted-screen-logo' });
    expect(logo.type).toBe(Image);
    expect(logo.props.source).toBeTruthy();

    const refNode = renderer.root.findByProps({ testID: 'submitted-reference-id' });
    expect(refNode.props.children).toBe('PER-20261118-9A8B7C6D');

    const bizNode = renderer.root.findByProps({ testID: 'submitted-business-name' });
    expect(bizNode.props.children).toBe('Patel Paints & Hardware');

    const texts = extractAllText(renderer).join(' ');
    expect(texts).toContain('Application Submitted Successfully');
    expect(texts).toContain('Your business registration application has been received by Nature Tree Paints.');
    expect(texts).toContain('PENDING APPROVAL');
    expect(texts).toContain('Indore, Madhya Pradesh');
    // Must not falsely show GST Certificate when only gumastaCertificate was uploaded
    expect(texts).not.toContain('GST Certificate');

    const backToLogin = renderer.root.findByProps({
      testID: 'submitted-back-to-login',
    });
    await ReactTestRenderer.act(() => backToLogin.props.onPress());
    expect(popToTop).toHaveBeenCalledTimes(1);
  });

  test('6. Nested screens render AppHeader back button and navigate back properly', async () => {
    const goBack = jest.fn();
    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ProfileScreen navigation={{ goBack, navigate: jest.fn() }} />,
      );
    });

    const backBtn = renderer.root.findByProps({ testID: 'header-back-button' });
    await ReactTestRenderer.act(() => backBtn.props.onPress());
    expect(goBack).toHaveBeenCalledTimes(1);
  });
});
