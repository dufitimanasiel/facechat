const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { validateRegister, validateLogin, validateSignup } = require('../middleware/validator');
const {
  signup,
  register,
  login,
  getMe,
  logout,
  updatePassword,
} = require('../controllers/authController');

router.post('/signup', validateSignup, signup);
router.post('/login', validateLogin, login);
router.post('/register', protect, authorize('admin', 'sub-admin'), validateRegister, register);
router.get('/me', protect, getMe);
router.post('/logout', protect, logout);
router.put('/update-password', protect, updatePassword);

module.exports = router;
