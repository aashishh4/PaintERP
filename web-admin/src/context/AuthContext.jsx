import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

const COMPANY_ADMIN_ROLES = ['SUPER_ADMIN', 'MANUFACTURER', 'COMPANY_ADMIN'];
const COMPANY_STAFF_ROLES = [
  'STAFF',
  'ACCOUNTS_STAFF',
  'SALES_STAFF',
  'OPERATIONS_STAFF',
  'SUPPORT_STAFF',
  'HR_STAFF'
];

export const checkIsCompanyAdminOrStaff = (u, s) => {
  if (!u) return false;
  if (COMPANY_ADMIN_ROLES.includes(u.role)) return true;
  if (COMPANY_STAFF_ROLES.includes(u.role) && (!s || s.sellerType === 'MANUFACTURER')) return true;
  return false;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [seller, setSeller] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('painterp_token'));
  const [isLoading, setIsLoading] = useState(true);

  // Load user profile on initial mount if token exists
  useEffect(() => {
    const fetchCurrentUser = async () => {
      const storedToken = localStorage.getItem('painterp_token');
      if (!storedToken) {
        setIsLoading(false);
        return;
      }

      try {
        const response = await api.get('/auth/me');
        if (response.success && response.data) {
          const profileUser = response.data.user;
          const profileSeller = response.data.seller;

          const isCompanyAdminOrStaff = checkIsCompanyAdminOrStaff(profileUser, profileSeller);

          if (!isCompanyAdminOrStaff) {
            logout();
          } else {
            setUser(profileUser);
            setSeller(profileSeller);
          }
        } else {
          logout();
        }
      } catch (err) {
        console.error('Failed to load authenticated user profile:', err);
        logout();
      } finally {
        setIsLoading(false);
      }
    };

    fetchCurrentUser();
  }, [token]);

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', {
        email,
        password,
        clientType: 'web-admin'
      });
      if (response.success && response.data) {
        const { user: loggedInUser, seller: loggedInSeller, token: authToken } = response.data;

        // Ensure user is authorized Company Admin or Company Staff
        const isCompanyAdminOrStaff = checkIsCompanyAdminOrStaff(loggedInUser, loggedInSeller);

        if (!isCompanyAdminOrStaff) {
          logout();
          return {
            success: false,
            message:
              'Access denied. The Web Admin Portal is restricted exclusively to Nature Tree Paints Company Administrators and Staff. Distributors and Dealers must access their accounts using the PaintERP Mobile App.'
          };
        }

        localStorage.setItem('painterp_token', authToken);
        localStorage.setItem('painterp_user', JSON.stringify(loggedInUser));
        setToken(authToken);
        setUser(loggedInUser);
        setSeller(loggedInSeller);
        return { success: true };
      }
      return { success: false, message: response.message || 'Login failed' };
    } catch (error) {
      return { success: false, message: error.message };
    }
  };

  const registerSeller = async (payload) => {
    try {
      const response = await api.post('/auth/register-seller', payload);
      if (response.success && response.data) {
        const { user: newUser, seller: newSeller, token: authToken } = response.data;
        localStorage.setItem('painterp_token', authToken);
        localStorage.setItem('painterp_user', JSON.stringify(newUser));
        setToken(authToken);
        setUser(newUser);
        setSeller(newSeller);
        return { success: true };
      }
      return { success: false, message: response.message || 'Registration failed' };
    } catch (error) {
      return { success: false, message: error.message };
    }
  };

  const logout = () => {
    localStorage.removeItem('painterp_token');
    localStorage.removeItem('painterp_user');
    setToken(null);
    setUser(null);
    setSeller(null);
  };

  const value = {
    user,
    seller,
    token,
    isAuthenticated: !!token && !!user,
    isLoading,
    login,
    registerSeller,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
