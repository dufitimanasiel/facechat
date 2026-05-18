const { supabaseAdmin } = require('../config/supabase');
const User = require('../models/User');
const db = require('../config/database');
require('dotenv').config({ path: './.env' });

const profileResponse = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  full_name: user.full_name,
  profile_picture: user.profile_picture,
  role: user.role,
  is_super_admin: user.is_super_admin || false,
});

// @desc    Public signup (Supabase Auth)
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

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name: full_name || username },
    });

    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    // Wait briefly for trigger to create profile, then set username if needed
    let profile = await User.findByAuthId(data.user.id);
    if (!profile) {
      await new Promise((r) => setTimeout(r, 500));
      profile = await User.findByAuthId(data.user.id);
    }

    if (profile && profile.username !== username) {
      await User.update(profile.id, { username, full_name: full_name || username });
      profile = await User.findById(profile.id);
    }

    const { data: sessionData, error: signInError } =
      await supabaseAdmin.auth.signInWithPassword({ email, password });

    if (signInError) {
      return res.status(201).json({
        success: true,
        message: 'Account created. Please sign in.',
        user: profile ? profileResponse(profile) : null,
      });
    }

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token: sessionData.session.access_token,
      user: profile ? profileResponse(profile) : profileResponse(await User.findByAuthId(data.user.id)),
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// @desc    Login (email or username + password via Supabase)
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res) => {
  try {
    const { username, password, email, rememberMe } = req.body;

    let loginEmail = email;
    if (!loginEmail && username) {
      const byUsername = await User.findByUsername(username);
      if (!byUsername?.email) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
      loginEmail = byUsername.email;
    }

    if (!loginEmail) {
      return res.status(400).json({ success: false, message: 'Email or username is required' });
    }

    const { data, error } = await supabaseAdmin.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

    if (error) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const user = await User.findByAuthId(data.user.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Profile not found' });
    }

    if (user.is_blocked) {
      return res.status(403).json({ success: false, message: 'Your account has been blocked' });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'Your account is not active' });
    }

    await User.updateLastSeen(user.id);
    await User.updateOnlineStatus(user.id, 'online');

    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, details) VALUES (?, ?, ?, ?)`,
      [user.id, 'login', 'auth', JSON.stringify({ rememberMe: !!rememberMe })]
    );

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token: data.session.access_token,
      user: profileResponse(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// @desc    Register user (Admin only — creates auth + profile)
// @route   POST /api/auth/register
// @access  Private/Admin
exports.register = async (req, res) => {
  try {
    const { username, email, password, full_name, role } = req.body;

    const existingUser = await User.findByUsername(username);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Username already exists' });
    }

    let userRole = role || 'user';
    if (role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only main admin can create admin users' });
    }
    if (role === 'admin' && req.user.role === 'admin' && !req.user.is_super_admin) {
      userRole = 'sub-admin';
    }

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name, role: userRole },
    });

    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    let profile = await User.findByAuthId(data.user.id);
    if (profile) {
      await User.update(profile.id, { username, full_name, role: userRole });
    }

    await new Promise((r) => setTimeout(r, 300));
    profile = await User.findByAuthId(data.user.id);

    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)`,
      [req.user.id, 'create_user', 'user', profile?.id, JSON.stringify({ username, email, role: userRole })]
    );

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: { id: profile?.id, username, email, full_name, role: userRole },
    });
  } catch (error) {
    console.error(error);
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

    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type) VALUES (?, ?, ?)`,
      [req.user.id, 'logout', 'auth']
    );

    res.status(200).json({ success: true, message: 'Logout successful' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.updatePassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    const user = await User.findById(req.user.id);

    if (!user?.auth_id) {
      return res.status(400).json({ success: false, message: 'Cannot update password for this account' });
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(user.auth_id, {
      password: newPassword,
    });

    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type) VALUES (?, ?, ?)`,
      [req.user.id, 'update_password', 'auth']
    );

    res.status(200).json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
