import { apiClient } from './apiClient';

export async function login(credentials) {
  const response = await apiClient.post('/auth/login', credentials);
  return response.data.data;
}

export async function loginWithGoogleMall(googleIdToken) {
  const response = await apiClient.post('/auth/google-mall', {
    googleIdToken,
    clientType: 'mobile',
  });
  return response.data.data;
}

export async function registerSeller(details) {
  const response = await apiClient.post('/auth/register-seller', details);
  return response.data.data;
}

export async function getRegistrationPolicy() {
  const response = await apiClient.get('/auth/registration-policy');
  return response.data.data;
}

export async function submitRegistrationRequest(details, documents, onUploadProgress) {
  const body = new FormData();
  Object.entries(details).forEach(([key, value]) => {
    body.append(key, String(value));
  });
  Object.entries(documents).forEach(([fieldName, file]) => {
    if (file) {
      let fileName = file.name || `${fieldName}.jpg`;
      if (!fileName.includes('.')) {
        const ext =
          file.type === 'application/pdf'
            ? '.pdf'
            : file.type === 'image/png'
              ? '.png'
              : '.jpg';
        fileName = `${fileName}${ext}`;
      }
      body.append(fieldName, {
        uri: file.uri,
        name: fileName,
        type: file.type || 'image/jpeg',
      });
    }
  });

  const response = await apiClient.post(
    '/auth/registration-requests',
    body,
    {
      headers: {
        Accept: 'application/json',
      },
      transformRequest: data => data,
      timeout: 120000,
      onUploadProgress,
    },
  );
  return response.data.data;
}

export async function getCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data.data;
}

export async function checkRegistrationStatus(reference, contact) {
  const response = await apiClient.post('/auth/registration-requests/status-check', {
    reference,
    contact,
  });
  return response.data.data;
}

export async function forgotPassword(email) {
  const response = await apiClient.post('/auth/forgot-password', { email });
  return response.data;
}

export async function resetPassword(email, resetCode, newPassword) {
  const response = await apiClient.post('/auth/reset-password', {
    email,
    resetCode,
    newPassword,
  });
  return response.data;
}

export async function setupPassword({ email, token, newPassword }) {
  const response = await apiClient.post('/auth/setup-password', {
    email,
    token,
    newPassword,
  });
  return response.data;
}

export async function forceChangePassword(newPassword) {
  const response = await apiClient.post('/auth/force-change-password', {
    newPassword,
  });
  return response.data.data;
}

export function isMobileSellerProfile(profile) {
  const allowedRoles = ['DISTRIBUTOR', 'DEALER', 'STAFF'];
  const allowedSellerTypes = ['DISTRIBUTOR', 'DEALER'];
  return (
    allowedRoles.includes(profile?.user?.role) &&
    allowedSellerTypes.includes(profile?.seller?.sellerType)
  );
}
