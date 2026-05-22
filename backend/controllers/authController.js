const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const db = require('../config/database');
require('dotenv').config({ path: './.env' });

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_jwt_secret_change_me';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

const signToken = (user) =>
  jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

const profileResponse = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  full_name: user.full_name,
  profile_picture: user.profile_picture,
  role: user.role,
  is_super_admin: user.is_super_admin || false,
});

// @desc    Public signup
// @route   POST /api/auth/signup
// @access  Public
exports.signup = async (req, res) => {
  try {
    const { email, password, username, full_name } = req.body;

    const existing = await User.findByUsername(username);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Username already taken' });
    }

    const existingEmail = await User.findByEmail(email);
    if (existingEmail) {
      return res.status(400).json({ success: false, message: 'Email already registered' });
    }

    const password_hash = await bcrypt.hash(password, 12);

    const userId = await User.create({
      username,
      email,
      full_name: full_name || username,
      password_hash,
      role: 'user',
    });

    const user = await User.findById(userId);

    const token = signToken(user);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: profileResponse(user),
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// @desc    Login (email or username + password)
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res) => {
  try {
    const { username, password, email, rememberMe } = req.body;

    let user;
    if (email) {
      user = await User.findByEmail(email);
    } else if (username) {
      user = await User.findByUsername(username);
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    if (!user.password_hash) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    if (user.is_blocked) {
      return res.status(403).json({ success: false, message: 'Your account has been blocked' });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'Your account is not active' });
    }

    await User.updateLastSeen(user.id);
    await User.updateOnlineStatus(user.id, 'online');

    try {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, details) VALUES (?, ?, ?, ?)`,
        [user.id, 'login', 'auth', JSON.stringify({ rememberMe: !!rememberMe })]
      );
    } catch (_) {
      // audit_logs table may not exist yet — non-fatal
    }

    const token = signToken(user);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: profileResponse(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// @desc    Register user (public — creates profile directly in PostgreSQL)
// @route   POST /api/auth/register
// @access  Public
exports.register = async (req, res) => {
  try {
    const { username, email, password, full_name, role } = req.body;

    const existingUser = await User.findByUsername(username);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Username already exists' });
    }

    const existingEmail = await User.findByEmail(email);
    if (existingEmail) {
      return res.status(400).json({ success: false, message: 'Email already registered' });
    }

    // Only allow admin role assignment if the requester is an authenticated admin
    let userRole = role || 'user';
    if (req.user) {
      if (role === 'admin' && req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Only main admin can create admin users' });
      }
      if (role === 'admin' && req.user.role === 'admin' && !req.user.is_super_admin) {
        userRole = 'sub-admin';
      }
    } else {
      // Unauthenticated registrations are always plain users
      userRole = 'user';
    }

    const password_hash = await bcrypt.hash(password, 12);

    const userId = await User.create({
      username,
      email,
      full_name: full_name || username,
      password_hash,
      role: userRole,
    });

    const profile = await User.findById(userId);

    try {
      const actorId = req.user?.id || userId;
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)`,
        [actorId, 'create_user', 'user', userId, JSON.stringify({ username, email, role: userRole })]
      );
    } catch (_) {
      // audit_logs table may not exist yet — non-fatal
    }

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: { id: profile?.id, username, email, full_name: full_name || username, role: userRole },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    res.status(200).json({ success: true, data: user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.logout = async (req, res) => {
  try {
    await User.updateOnlineStatus(req.user.id, 'offline');
    await User.updateLastSeen(req.user.id);

    try {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type) VALUES (?, ?, ?)`,
        [req.user.id, 'logout', 'auth']
      );
    } catch (_) {
      // audit_logs table may not exist yet — non-fatal
    }

    res.status(200).json({ success: true, message: 'Logout successful' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await User.findByIdWithHash(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (currentPassword && user.password_hash) {
      const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect' });
      }
    }

    const password_hash = await bcrypt.hash(newPassword, 12);
    await User.update(req.user.id, { password_hash });

    try {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type) VALUES (?, ?, ?)`,
        [req.user.id, 'update_password', 'auth']
      );
    } catch (_) {
      // audit_logs table may not exist yet — non-fatal
    }

    res.status(200).json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
