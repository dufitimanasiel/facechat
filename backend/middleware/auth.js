const jwt = require('jsonwebtoken');
const User = require('../models/User');
require('dotenv').config({ path: './.env' });

exports.protect = async (req, res, next) => {
  try {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies?.token) {
      token = req.cookies.token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized to access this route',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback_jwt_secret_change_me');
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized to access this route',
      });
    }

    const profile = await User.findById(decoded.id);

    if (!profile) {
      return res.status(401).json({
        success: false,
        message: 'User profile not found',
      });
    }

    if (profile.is_blocked) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been blocked',
      });
    }

    if (!profile.is_active) {
      return res.status(403).json({
        success: false,
        message: 'Your account is not active',
      });
    }

    req.user = {
      id: profile.id,
      role: profile.role,
      is_super_admin: profile.is_super_admin || false,
      username: profile.username,
    };

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route',
    });
  }
};

exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user.role} is not authorized to access this route`,
      });
    }
    next();
  };
};

exports.isSuperAdmin = (req, res, next) => {
  if (!req.user.is_super_admin) {
    return res.status(403).json({
      success: false,
      message: 'Only super admin can access this route',
    });
  }
  next();
};
