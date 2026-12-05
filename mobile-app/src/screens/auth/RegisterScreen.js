import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  FileText,
  RefreshCw,
  Upload,
} from 'lucide-react-native';
import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import AppHeader from '../../components/AppHeader';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import SearchableSelectModal from '../../components/SearchableSelectModal';
import {
  SORTED_STATES_AND_UTS,
  getCitiesForState,
  getGstCodeForState,
} from '../../data/indiaStatesCities';
import {
  getRegistrationPolicy,
  submitRegistrationRequest,
} from '../../services/authService';
import { BRAND } from '../../config/branding';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const STEPS = [
  'Business type',
  'Owner details',
  'Business details',
  'Documents',
  'Review',
];

const initialForm = {
  sellerType: '',
  ownerName: '',
  mobile: '',
  email: '',
  businessName: '',
  address: '',
  state: '',
  city: '',
  pincode: '',
  gstin: '',
};

const initialDocuments = {
  gstCertificate: null,
  gumastaCertificate: null,
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  autoCapitalize = 'words',
  maxLength,
  multiline = false,
  helperText,
  error,
  onFocusScroll,
}) {
  const containerRef = useRef(null);

  const handleFocus = () => {
    if (typeof onFocusScroll === 'function') {
      onFocusScroll(containerRef);
    }
  };

  return (
    <View ref={containerRef} style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        numberOfLines={multiline ? 3 : 1}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={handleFocus}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          multiline ? styles.multilineInput : null,
          error ? styles.inputError : null,
        ]}
        value={value}
      />
      {helperText && !error ? (
        <Text style={styles.fieldHelper}>{helperText}</Text>
      ) : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

function ReviewLine({ label, value, onEdit, step }) {
  return (
    <View style={styles.reviewLine}>
      <View style={styles.reviewCopy}>
        <Text style={styles.reviewLabel}>{label}</Text>
        <Text style={styles.reviewValue}>{value || 'Not provided'}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => onEdit(step)}
        style={styles.editButton}>
        <Text style={styles.editText}>Edit</Text>
      </Pressable>
    </View>
  );
}

export default function RegisterScreen({ navigation }) {
  const scrollRef = useRef(null);
  const [form, setForm] = useState(initialForm);
  const [documents, setDocuments] = useState(initialDocuments);
  const [step, setStep] = useState(0);
  const [policy, setPolicy] = useState(null);
  const [policyError, setPolicyError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  const stateOptions = useMemo(
    () =>
      SORTED_STATES_AND_UTS.map(item => ({
        label: item.name,
        value: item.name,
        meta: item.type,
      })),
    [],
  );

  const cityOptions = useMemo(
    () => getCitiesForState(form.state),
    [form.state],
  );

  useEffect(() => {
    let active = true;
    getRegistrationPolicy()
      .then(result => {
        if (active) {
          setPolicy(result);
          setPolicyError('');
        }
      })
      .catch(policyLoadError => {
        if (active) {
          setPolicy({ gumastaRequired: true, maxDocumentSizeBytes: MAX_FILE_SIZE });
          setPolicyError(policyLoadError.message);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleBackNavigation = useCallback(() => {
    if (step > 0) {
      setError('');
      setStep(current => Math.max(0, current - 1));
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
      return true;
    }
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
      return true;
    }
    navigation?.navigate?.('Login');
    return true;
  }, [step, navigation]);

  // Ensure Android hardware back button steps backward through registration steps
  // preserving entered form data instead of prematurely exiting.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBackNavigation,
    );
    return () => subscription.remove();
  }, [handleBackNavigation]);

  const scrollFocusedFieldIntoView = useCallback(fieldRef => {
    if (!fieldRef?.current || !scrollRef?.current) {
      return;
    }
    setTimeout(() => {
      if (fieldRef.current && scrollRef.current) {
        fieldRef.current.measureLayout(
          scrollRef.current,
          (_x, y) => {
            scrollRef.current?.scrollTo?.({
              y: Math.max(0, y - 90),
              animated: true,
            });
          },
          () => {},
        );
      }
    }, 150);
  }, []);

  function updateField(key, value) {
    setForm(current => ({ ...current, [key]: value }));
    setError('');
  }

  function handleSelectState(nextState) {
    setForm(current => ({
      ...current,
      state: nextState,
      // Always clear previously selected city when state changes
      city: current.state === nextState ? current.city : '',
    }));
    setError('');
  }

  function handleSelectCity(nextCity) {
    setForm(current => ({ ...current, city: nextCity }));
    setError('');
  }

  async function retryPolicy() {
    setPolicyError('');
    try {
      setPolicy(await getRegistrationPolicy());
    } catch (policyLoadError) {
      setPolicyError(policyLoadError.message);
    }
  }

  async function chooseDocument(fieldName) {
    setError('');
    try {
      const [file] = await pick({
        type: [types.images, types.pdf],
        allowMultiSelection: false,
        mode: 'import',
      });
      if (!file) {
        return;
      }

      let mimeType = file.type;
      const extension = file.name?.split('.').pop()?.toLowerCase();

      if (!mimeType || mimeType === 'application/octet-stream') {
        if (extension === 'jpg' || extension === 'jpeg') {
          mimeType = 'image/jpeg';
        } else if (extension === 'png') {
          mimeType = 'image/png';
        } else if (extension === 'pdf') {
          mimeType = 'application/pdf';
        }
      }

      if (mimeType === 'image/jpg') {
        mimeType = 'image/jpeg';
      }

      const validMimes = ['image/jpeg', 'image/png', 'application/pdf'];
      if (!validMimes.includes(mimeType)) {
        if (mimeType?.startsWith('image/')) {
          mimeType = 'image/jpeg';
        } else {
          setError('Please select an image (JPG, PNG) or PDF document.');
          return;
        }
      }

      if (file.size != null && file.size > MAX_FILE_SIZE) {
        setError('Each document must be 5 MB or smaller.');
        return;
      }

      let cleanName = file.name || `doc_${Date.now()}`;
      if (
        !cleanName.toLowerCase().endsWith('.jpg') &&
        !cleanName.toLowerCase().endsWith('.jpeg') &&
        !cleanName.toLowerCase().endsWith('.png') &&
        !cleanName.toLowerCase().endsWith('.pdf')
      ) {
        const ext =
          mimeType === 'application/pdf'
            ? '.pdf'
            : mimeType === 'image/png'
              ? '.png'
              : '.jpg';
        cleanName = `${cleanName}${ext}`;
      }

      setDocuments(current => ({
        ...current,
        [fieldName]: {
          uri: file.uri,
          name: cleanName,
          type: mimeType,
          size: file.size ?? 1024 * 100,
        },
      }));
    } catch (pickerError) {
      if (
        isErrorWithCode(pickerError) &&
        pickerError.code === errorCodes.OPERATION_CANCELED
      ) {
        return;
      }
      setError(pickerError.message || 'Unable to select this document.');
    }
  }

  function validateCurrentStep() {
    if (step === 0 && !form.sellerType) {
      return 'Select Distributor or Dealer to continue.';
    }
    if (step === 1) {
      if (!form.ownerName.trim() || !form.mobile.trim() || !form.email.trim()) {
        return 'Complete your name, mobile number, and email address.';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        return 'Enter a valid email address.';
      }
      const phoneDigits = form.mobile.replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 13) {
        return 'Enter a valid mobile number.';
      }
    }
    if (step === 2) {
      if (
        !form.businessName.trim() ||
        !form.address.trim() ||
        !form.state.trim() ||
        !form.city.trim() ||
        !form.pincode.trim()
      ) {
        return 'Complete all required business address details (including State and City).';
      }
      if (!/^\d{6}$/.test(form.pincode.trim())) {
        return 'Enter a valid 6-digit PIN code.';
      }
      // GSTIN is completely optional — validate format & state code only if entered
      const cleanGstin = form.gstin.trim().toUpperCase();
      if (cleanGstin.length > 0) {
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
          return 'Enter a valid 15-character GSTIN (e.g. 23AAACT2727Q1ZW) or leave blank.';
        }
        const expectedStateCode = getGstCodeForState(form.state);
        if (expectedStateCode && cleanGstin.slice(0, 2) !== expectedStateCode) {
          return `GSTIN state code (${cleanGstin.slice(0, 2)}) does not match ${form.state} (code ${expectedStateCode}).`;
        }
      }
    }
    if (step === 3) {
      if (!policy) {
        return 'Document requirements could not be loaded. Please try again.';
      }
      if (policy.gumastaRequired && !documents.gumastaCertificate) {
        return 'Upload your Gumasta or alternate business proof to continue.';
      }
    }
    return '';
  }

  function continueToNextStep() {
    const validationError = validateCurrentStep();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setStep(current => Math.min(current + 1, STEPS.length - 1));
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  }

  function editStep(nextStep) {
    setError('');
    setStep(nextStep);
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  }

  async function submitRequest() {
    setError('');
    if (!declarationAccepted) {
      setError('Please accept the declaration before submitting.');
      return;
    }

    setLoading(true);
    setUploadProgress(0);
    try {
      const cleanGstin = form.gstin.trim().toUpperCase();
      const result = await submitRegistrationRequest(
        {
          sellerType: form.sellerType,
          ownerName: form.ownerName.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim().toLowerCase(),
          businessName: form.businessName.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pincode: form.pincode.trim(),
          gstin: cleanGstin,
          declarationAccepted: true,
        },
        documents,
        progressEvent => {
          if (progressEvent.total > 0) {
            setUploadProgress(
              Math.min(
                100,
                Math.round((progressEvent.loaded / progressEvent.total) * 100),
              ),
            );
          }
        },
      );
      navigation.replace('ApplicationSubmitted', {
        reference: result.reference,
        status: result.status || 'PENDING',
        ownerName: form.ownerName.trim(),
        businessName: form.businessName.trim(),
        sellerType: form.sellerType,
        city: form.city.trim(),
        state: form.state.trim(),
        submittedAt: result.submittedAt || new Date().toISOString(),
        documents: Object.keys(documents).filter(k => !!documents[k]),
        contact: form.email.trim(),
      });
    } catch (submitError) {
      setError(
        submitError?.response?.data?.message ||
          submitError.message ||
          'Failed to submit registration request.',
      );
    } finally {
      setLoading(false);
    }
  }

  const gumastaRequired = policy?.gumastaRequired === true;
  const cleanGstinDisplay = form.gstin.trim().toUpperCase();

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Register Your Business"
        subtitle={`Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
        onBack={handleBackNavigation}
        backTestID="register-back-button"
      />

      <KeyboardAwareContainer
        scrollRef={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.content}
        extraBottomPadding={40}>
        {/* Nature Tree Paints Brand Identity */}
        <View style={styles.brandRow}>
          <View style={styles.brandLogoBadge}>
            <Image
              source={LOGO_SOURCE}
              style={styles.brandLogoImage}
              resizeMode="contain"
              accessibilityLabel="Nature Tree Paints Logo"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandName}>{BRAND.legalEntity}</Text>
            <Text style={styles.brandTagline}>{BRAND.tagline}</Text>
            <Text style={styles.brandCaption}>DISTRIBUTOR & DEALER ONBOARDING</Text>
          </View>
        </View>

        {/* Progress Indicator */}
        <View style={styles.progressCard}>
          <View style={styles.progressTop}>
            <Text style={styles.progressLabel}>
              STEP {step + 1} OF {STEPS.length}
            </Text>
            <Text style={styles.progressTitle}>{STEPS[step]}</Text>
          </View>
          <View style={styles.progressTrack}>
            {STEPS.map((item, index) => (
              <View
                key={item}
                style={[
                  styles.progressSegment,
                  index <= step ? styles.progressSegmentActive : null,
                ]}
              />
            ))}
          </View>
        </View>

        <View style={styles.card}>
          {step === 0 ? (
            <View>
              <Text style={styles.sectionTitle}>Choose your business type</Text>
              <Text style={styles.sectionDescription}>
                Select how your business participates in the Nature Tree Paints supply chain.
              </Text>
              {[
                {
                  value: 'DISTRIBUTOR',
                  title: 'Distributor',
                  description: 'Supply products to authorized dealers.',
                },
                {
                  value: 'DEALER',
                  title: 'Dealer',
                  description: 'Manage your paint retail business.',
                },
              ].map(option => {
                const selected = form.sellerType === option.value;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    key={option.value}
                    onPress={() => updateField('sellerType', option.value)}
                    testID={`business-type-${option.value.toLowerCase()}`}
                    style={[
                      styles.choiceCard,
                      selected ? styles.choiceCardSelected : null,
                    ]}>
                    <View
                      style={[
                        styles.choiceRadio,
                        selected ? styles.choiceRadioSelected : null,
                      ]}>
                      {selected ? <Check color={colors.white} size={15} /> : null}
                    </View>
                    <View style={styles.choiceCopy}>
                      <Text style={styles.choiceTitle}>{option.title}</Text>
                      <Text style={styles.choiceDescription}>
                        {option.description}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {step === 1 ? (
            <View>
              <Text style={styles.sectionTitle}>Owner information</Text>
              <Text style={styles.sectionDescription}>
                We will use these details to contact you about your application.
              </Text>
              <Field
                label="Owner full name *"
                value={form.ownerName}
                onChangeText={value => updateField('ownerName', value)}
                placeholder="Enter your full name"
                onFocusScroll={scrollFocusedFieldIntoView}
              />
              <Field
                label="Mobile number *"
                value={form.mobile}
                onChangeText={value => updateField('mobile', value)}
                placeholder="10-digit mobile number"
                keyboardType="phone-pad"
                autoCapitalize="none"
                maxLength={16}
                onFocusScroll={scrollFocusedFieldIntoView}
              />
              <Field
                label="Email address *"
                value={form.email}
                onChangeText={value => updateField('email', value)}
                placeholder="you@business.com"
                keyboardType="email-address"
                autoCapitalize="none"
                onFocusScroll={scrollFocusedFieldIntoView}
              />
            </View>
          ) : null}

          {step === 2 ? (
            <View>
              <Text style={styles.sectionTitle}>Business information</Text>
              <Text style={styles.sectionDescription}>
                Enter the legal business identity and location for verification.
              </Text>
              <Field
                label="Firm / business name *"
                value={form.businessName}
                onChangeText={value => updateField('businessName', value)}
                placeholder="Registered business name"
                onFocusScroll={scrollFocusedFieldIntoView}
              />
              <Field
                label="Business address *"
                value={form.address}
                onChangeText={value => updateField('address', value)}
                placeholder="Street, building, area"
                multiline
                onFocusScroll={scrollFocusedFieldIntoView}
              />

              {/* State / Union Territory Dropdown */}
              <SearchableSelectModal
                label="State / Union Territory *"
                value={form.state}
                placeholder="Select State or Union Territory"
                modalTitle="Select State / Union Territory"
                searchPlaceholder="Search Indian states & UTs..."
                emptyText="No matching state or union territory found."
                options={stateOptions}
                onSelect={handleSelectState}
                testID="register-state-select"
              />

              {/* City Dropdown (Dependent on Selected State) */}
              <SearchableSelectModal
                label="City *"
                value={form.city}
                placeholder={
                  form.state ? `Select city in ${form.state}` : 'Select City'
                }
                disabledPlaceholder="Select a state first"
                modalTitle={
                  form.state ? `Select City (${form.state})` : 'Select City'
                }
                searchPlaceholder="Search city..."
                emptyText={
                  form.state
                    ? `No matching cities found in ${form.state}.`
                    : 'Please select a state first.'
                }
                options={cityOptions}
                onSelect={handleSelectCity}
                disabled={!form.state}
                helperText={
                  !form.state
                    ? 'Please choose your State / Union Territory first.'
                    : ''
                }
                testID="register-city-select"
              />

              <Field
                label="PIN code *"
                value={form.pincode}
                onChangeText={value => updateField('pincode', value)}
                placeholder="6-digit PIN code"
                keyboardType="number-pad"
                autoCapitalize="none"
                maxLength={6}
                onFocusScroll={scrollFocusedFieldIntoView}
              />

              {/* Optional GSTIN input (GST Yes/No toggle removed) */}
              <Field
                label="GSTIN (Optional)"
                value={form.gstin}
                onChangeText={value => updateField('gstin', value.toUpperCase())}
                placeholder="15-character GSTIN (if applicable)"
                autoCapitalize="characters"
                maxLength={15}
                helperText="Leave blank if your business does not have a GSTIN."
                onFocusScroll={scrollFocusedFieldIntoView}
              />
            </View>
          ) : null}

          {step === 3 ? (
            <View>
              <Text style={styles.sectionTitle}>Business documents</Text>
              <Text style={styles.sectionDescription}>
                Upload clear photo / image (JPG, PNG) or PDF document up to 5 MB each.
              </Text>
              {policyError ? (
                <View style={styles.policyError}>
                  <Text style={styles.errorText}>{policyError}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={retryPolicy}
                    style={styles.retryButton}>
                    <RefreshCw color={colors.blue} size={15} />
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}
              {!policy && !policyError ? (
                <View style={styles.policyLoading}>
                  <ActivityIndicator color={colors.blue} />
                  <Text style={styles.policyLoadingText}>
                    Loading document requirements…
                  </Text>
                </View>
              ) : null}
              <DocumentCard
                title="Gumasta / Business License Proof"
                description={
                  gumastaRequired
                    ? 'Required by the current company verification policy.'
                    : 'Optional. Applications may be reviewed manually if no proof is provided.'
                }
                required={gumastaRequired}
                file={documents.gumastaCertificate}
                onPress={() => chooseDocument('gumastaCertificate')}
              />
              <DocumentCard
                title="GST Certificate"
                description="Optional. Attach if your business is GST registered."
                required={false}
                file={documents.gstCertificate}
                onPress={() => chooseDocument('gstCertificate')}
              />
              <Text style={styles.documentSecurityNote}>
                Documents are submitted securely for Nature Tree Paints verification and are not shared publicly.
              </Text>
            </View>
          ) : null}

          {step === 4 ? (
            <View>
              <Text style={styles.sectionTitle}>Review your application</Text>
              <Text style={styles.sectionDescription}>
                Check your details before sending them for company approval.
              </Text>
              <View style={styles.reviewSection}>
                <Text style={styles.reviewSectionTitle}>Business type</Text>
                <ReviewLine
                  label="Account type"
                  value={
                    form.sellerType === 'DISTRIBUTOR' ? 'Distributor' : 'Dealer'
                  }
                  onEdit={editStep}
                  step={0}
                />
              </View>
              <View style={styles.reviewSection}>
                <Text style={styles.reviewSectionTitle}>Owner information</Text>
                <ReviewLine
                  label="Owner"
                  value={form.ownerName}
                  onEdit={editStep}
                  step={1}
                />
                <ReviewLine
                  label="Mobile"
                  value={form.mobile}
                  onEdit={editStep}
                  step={1}
                />
                <ReviewLine
                  label="Email"
                  value={form.email}
                  onEdit={editStep}
                  step={1}
                />
              </View>
              <View style={styles.reviewSection}>
                <Text style={styles.reviewSectionTitle}>Business details</Text>
                <ReviewLine
                  label="Business name"
                  value={form.businessName}
                  onEdit={editStep}
                  step={2}
                />
                <ReviewLine
                  label="Address"
                  value={`${form.address}, ${form.city}, ${form.state} ${form.pincode}`}
                  onEdit={editStep}
                  step={2}
                />
                <ReviewLine
                  label="GSTIN"
                  value={cleanGstinDisplay || 'Not provided'}
                  onEdit={editStep}
                  step={2}
                />
              </View>
              <View style={styles.reviewSection}>
                <Text style={styles.reviewSectionTitle}>Documents</Text>
                <ReviewLine
                  label="Gumasta / business proof"
                  value={documents.gumastaCertificate?.name || 'Not provided'}
                  onEdit={editStep}
                  step={3}
                />
                {documents.gstCertificate ? (
                  <ReviewLine
                    label="GST certificate"
                    value={documents.gstCertificate.name}
                    onEdit={editStep}
                    step={3}
                  />
                ) : null}
              </View>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: declarationAccepted }}
                onPress={() => setDeclarationAccepted(current => !current)}
                style={styles.declaration}>
                <View
                  style={[
                    styles.checkbox,
                    declarationAccepted ? styles.checkboxSelected : null,
                  ]}>
                  {declarationAccepted ? (
                    <Check color={colors.white} size={14} />
                  ) : null}
                </View>
                <Text style={styles.declarationText}>
                  I confirm that the information and documents provided are
                  accurate, and I consent to verification by Nature Tree Paints.
                </Text>
              </Pressable>
            </View>
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" style={styles.errorBanner}>
              {error}
            </Text>
          ) : null}

          {loading ? (
            <View style={styles.uploadProgress}>
              <View style={styles.uploadProgressCopy}>
                <Text style={styles.uploadProgressLabel}>
                  Submitting application
                </Text>
                <Text style={styles.uploadProgressValue}>{uploadProgress}%</Text>
              </View>
              <View style={styles.uploadTrack}>
                <View
                  style={[styles.uploadFill, { width: `${uploadProgress}%` }]}
                />
              </View>
              <Text style={styles.uploadHint}>
                Keep the app open while your documents are uploading.
              </Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            {step > 0 ? (
              <PrimaryButton
                title="Previous"
                onPress={() => editStep(step - 1)}
                variant="secondary"
                disabled={loading}
              />
            ) : null}
            <View style={styles.actionPrimary}>
              <PrimaryButton
                title={
                  step === STEPS.length - 1 ? 'Submit Application' : 'Continue'
                }
                onPress={
                  step === STEPS.length - 1
                    ? submitRequest
                    : continueToNextStep
                }
                loading={loading}
                disabled={step === 3 && !policy}
                testID="registration-continue"
              />
            </View>
          </View>
        </View>
      </KeyboardAwareContainer>
    </View>
  );
}

function DocumentCard({ title, description, required, file, onPress }) {
  const isImage =
    file?.type?.startsWith('image/') ||
    /\.(jpg|jpeg|png)$/i.test(file?.name || '');
  return (
    <View style={styles.documentCard}>
      <View style={styles.documentHeading}>
        <Text style={styles.documentTitle}>
          {title}
          {required ? ' *' : ' (Optional)'}
        </Text>
        <Text style={styles.documentDescription}>{description}</Text>
      </View>
      {file ? (
        <View style={styles.filePreview}>
          {isImage ? (
            <Image
              source={{ uri: file.uri }}
              style={styles.imagePreview}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.pdfPreview}>
              <FileText color={colors.blue} size={24} />
              <Text style={styles.pdfPreviewText}>PDF DOCUMENT</Text>
            </View>
          )}
          <View style={styles.fileInfo}>
            <Text numberOfLines={1} style={styles.fileName}>
              {file.name}
            </Text>
            <Text style={styles.fileSize}>
              {file.size
                ? `${(file.size / (1024 * 1024)).toFixed(2)} MB · `
                : ''}
              Ready to upload
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={onPress}
              style={styles.replaceButton}>
              <RefreshCw color={colors.blue} size={14} />
              <Text style={styles.replaceText}>Replace document</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={styles.uploadButton}>
          <View style={styles.uploadIcon}>
            <Upload color={colors.blue} size={19} />
          </View>
          <View style={styles.uploadCopy}>
            <Text style={styles.uploadTitle}>Upload Image or PDF</Text>
            <Text style={styles.uploadFormats}>
              Photo (JPG, PNG) or PDF document · Max 5 MB
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: spacing.md,
    gap: 12,
  },
  brandLogoBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.gold,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: colors.goldDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  brandLogoImage: {
    width: 48,
    height: 48,
  },
  brandName: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  brandTagline: {
    color: colors.goldDark,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  brandCaption: {
    color: colors.muted,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginTop: 2,
  },
  progressCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    padding: spacing.md,
  },
  progressTop: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  progressLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  progressTitle: { color: colors.navy, fontSize: 13, fontWeight: '700' },
  progressTrack: { flexDirection: 'row', gap: 5 },
  progressSegment: {
    backgroundColor: '#E8EDF5',
    borderRadius: 4,
    flex: 1,
    height: 5,
  },
  progressSegmentActive: { backgroundColor: colors.blue },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  sectionTitle: { color: colors.navy, fontSize: 18, fontWeight: '800' },
  sectionDescription: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.lg,
    marginTop: 6,
  },
  choiceCard: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: spacing.sm,
    minHeight: 88,
    padding: spacing.md,
  },
  choiceCardSelected: { backgroundColor: colors.blueSoft, borderColor: colors.blue },
  choiceRadio: {
    alignItems: 'center',
    borderColor: '#A8B4C7',
    borderRadius: 12,
    borderWidth: 1.5,
    height: 23,
    justifyContent: 'center',
    marginRight: 12,
    width: 23,
  },
  choiceRadioSelected: { backgroundColor: colors.blue, borderColor: colors.blue },
  choiceCopy: { flex: 1 },
  choiceTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  choiceDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  fieldGroup: { marginBottom: spacing.md },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  multilineInput: {
    minHeight: 84,
    paddingTop: 12,
    paddingBottom: 12,
  },
  inputError: { borderColor: colors.red },
  fieldHelper: { color: colors.muted, fontSize: 11.5, marginTop: 5 },
  fieldError: { color: colors.red, fontSize: 12, marginTop: 5 },
  documentCard: {
    backgroundColor: '#FBFCFE',
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: spacing.md,
    padding: 13,
  },
  documentHeading: { marginBottom: 10 },
  documentTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  documentDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  uploadButton: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#C9D8F4',
    borderRadius: 11,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 68,
    padding: 10,
  },
  uploadIcon: {
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderRadius: 10,
    height: 40,
    justifyContent: 'center',
    marginRight: 11,
    width: 40,
  },
  uploadCopy: { flex: 1 },
  uploadTitle: { color: colors.blueDark, fontSize: 13, fontWeight: '800' },
  uploadFormats: { color: colors.muted, fontSize: 11, marginTop: 4 },
  filePreview: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 76,
    overflow: 'hidden',
    padding: 8,
  },
  imagePreview: {
    backgroundColor: '#EEF2F7',
    borderRadius: 7,
    height: 60,
    width: 68,
  },
  pdfPreview: {
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderRadius: 7,
    height: 60,
    justifyContent: 'center',
    width: 68,
  },
  pdfPreviewText: {
    color: colors.blueDark,
    fontSize: 7,
    fontWeight: '800',
    marginTop: 3,
  },
  fileInfo: { flex: 1, marginLeft: 10 },
  fileName: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  fileSize: { color: colors.muted, fontSize: 10, marginTop: 4 },
  replaceButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    marginTop: 6,
  },
  replaceText: { color: colors.blue, fontSize: 11, fontWeight: '700', marginLeft: 5 },
  documentSecurityNote: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  policyError: {
    alignItems: 'center',
    backgroundColor: colors.redSoft,
    borderRadius: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    padding: 12,
  },
  errorText: {
    color: colors.red,
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    marginRight: 8,
  },
  retryButton: { alignItems: 'center', flexDirection: 'row' },
  retryText: { color: colors.blue, fontSize: 12, fontWeight: '700', marginLeft: 4 },
  policyLoading: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  policyLoadingText: { color: colors.muted, fontSize: 12, marginLeft: 9 },
  reviewSection: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    marginBottom: 13,
    paddingBottom: 9,
  },
  reviewSectionTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 5,
  },
  reviewLine: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  reviewCopy: { flex: 1, marginRight: 12 },
  reviewLabel: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  reviewValue: { color: colors.ink, fontSize: 12, lineHeight: 17, marginTop: 2 },
  editButton: { padding: 6 },
  editText: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  declaration: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    marginVertical: 7,
  },
  checkbox: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#A8B4C7',
    borderRadius: 5,
    borderWidth: 1.5,
    height: 21,
    justifyContent: 'center',
    marginRight: 9,
    marginTop: 1,
    width: 21,
  },
  checkboxSelected: { backgroundColor: colors.blue, borderColor: colors.blue },
  declarationText: { color: colors.ink, flex: 1, fontSize: 12, lineHeight: 18 },
  errorBanner: {
    backgroundColor: colors.redSoft,
    borderRadius: 10,
    color: colors.red,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: spacing.md,
    padding: 11,
  },
  uploadProgress: { marginBottom: spacing.md },
  uploadProgressCopy: { flexDirection: 'row', justifyContent: 'space-between' },
  uploadProgressLabel: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  uploadProgressValue: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  uploadTrack: {
    backgroundColor: '#E8EDF5',
    borderRadius: 5,
    height: 7,
    marginTop: 8,
    overflow: 'hidden',
  },
  uploadFill: { backgroundColor: colors.blue, borderRadius: 5, height: 7 },
  uploadHint: { color: colors.muted, fontSize: 10, marginTop: 6 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  actionPrimary: { flex: 1 },
});
