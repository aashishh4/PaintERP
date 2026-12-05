import express from 'express';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { requireCompanyAdmin } from '../middleware/rbacMiddleware.js';
import {
  getUsers,
  getUserStats,
  getUserRolesAndPermissions,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  deleteUser
} from '../controllers/userController.js';

const router = express.Router();

// All user management routes require valid authentication and Company Admin / Staff authority
router.use(verifyAuth);
router.use(requireCompanyAdmin);

// Collection routes
router.get('/', getUsers);
router.get('/stats', getUserStats);
router.get('/roles-permissions', getUserRolesAndPermissions);

// Single resource routes
router.get('/:id', getUserById);
router.post('/', createUser);
router.put('/:id', updateUser);
router.patch('/:id/status', updateUserStatus);
router.post('/:id/reset-password', resetUserPassword);
router.delete('/:id', deleteUser);

export default router;
