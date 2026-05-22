const db = require('../config/database');

class User {
  static async create(userData) {
    const { username, email, full_name, role = 'user', auth_id, password_hash } = userData;

    // db.query returns [header, fields] for INSERT, where header = { insertId, affectedRows }
    const [header] = await db.query(
      `INSERT INTO users (username, email, full_name, role, auth_id, password_hash) VALUES (?, ?, ?, ?, ?, ?)`,
      [username, email, full_name, role, auth_id || null, password_hash || null]
    );

    return header.insertId;
  }

  static async findByUsername(username) {
    const [rows] = await db.query(
      `SELECT id, username, email, full_name, profile_picture, bio, phone, gender, date_of_birth, location, website, role, is_super_admin, parent_admin_id, is_active, is_blocked, last_seen, online_status, created_at, auth_id, password_hash FROM users WHERE username = ?`,
      [username]
    );
    return rows[0];
  }

  static async findByEmail(email) {
    const [rows] = await db.query(
      `SELECT id, username, email, full_name, profile_picture, bio, phone, gender, date_of_birth, location, website, role, is_super_admin, parent_admin_id, is_active, is_blocked, last_seen, online_status, created_at, auth_id, password_hash FROM users WHERE email = ?`,
      [email]
    );
    return rows[0];
  }

  static async findByAuthId(authId) {
    const [rows] = await db.query(`SELECT * FROM users WHERE auth_id = ?`, [authId]);
    return rows[0];
  }

  static async findById(id) {
    const [rows] = await db.query(
      `SELECT id, username, email, full_name, profile_picture, bio, phone, gender, date_of_birth, location, website, role, is_super_admin, parent_admin_id, is_active, is_blocked, last_seen, online_status, created_at, auth_id FROM users WHERE id = ?`,
      [id]
    );
    return rows[0];
  }

  // Like findById but also returns password_hash for auth operations
  static async findByIdWithHash(id) {
    const [rows] = await db.query(
      `SELECT id, username, email, full_name, profile_picture, bio, phone, gender, date_of_birth, location, website, role, is_super_admin, parent_admin_id, is_active, is_blocked, last_seen, online_status, created_at, auth_id, password_hash FROM users WHERE id = ?`,
      [id]
    );
    return rows[0];
  }

  static async findAll(filters = {}) {
    let query = `SELECT id, username, email, full_name, profile_picture, bio, role, is_active, is_blocked, online_status, created_at FROM users WHERE 1=1`;
    const params = [];

    if (filters.search) {
      query += ` AND (username ILIKE ? OR full_name ILIKE ?)`;
      params.push(`%${filters.search}%`, `%${filters.search}%`);
    }

    if (filters.role) {
      query += ` AND role = ?`;
      params.push(filters.role);
    }

    if (filters.is_active !== undefined) {
      query += ` AND is_active = ?`;
      params.push(filters.is_active);
    }

    query += ` ORDER BY created_at DESC`;

    if (filters.limit) {
      query += ` LIMIT ?`;
      params.push(filters.limit);
    }

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async update(id, userData) {
    const allowed = [
      'username', 'email', 'full_name', 'profile_picture', 'bio', 'phone',
      'gender', 'date_of_birth', 'location', 'website', 'role', 'is_active',
      'is_blocked', 'online_status', 'parent_admin_id', 'is_super_admin',
      'password_hash',
    ];
    const updates = [];
    const params = [];

    Object.keys(userData).forEach((key) => {
      if (userData[key] !== undefined && allowed.includes(key)) {
        updates.push(`${key} = ?`);
        params.push(userData[key]);
      }
    });

    if (updates.length === 0) return false;

    updates.push(`updated_at = NOW()`);
    params.push(id);
    await db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    return true;
  }

  static async delete(id) {
    await db.query(`DELETE FROM users WHERE id = ?`, [id]);
    return true;
  }

  static async updateLastSeen(id) {
    await db.query(`UPDATE users SET last_seen = NOW() WHERE id = ?`, [id]);
  }

  static async updateOnlineStatus(id, status) {
    await db.query(`UPDATE users SET online_status = ? WHERE id = ?`, [status, id]);
  }

  static async getSuggestedUsers(userId, limit = 10) {
    const [rows] = await db.query(
      `SELECT id, username, full_name, profile_picture, bio FROM users 
       WHERE id != ? AND id NOT IN (
         SELECT user2_id FROM friends WHERE user1_id = ? AND status = 'accepted'
         UNION
         SELECT user1_id FROM friends WHERE user2_id = ? AND status = 'accepted'
       )
       ORDER BY created_at DESC 
       LIMIT ?`,
      [userId, userId, userId, limit]
    );
    return rows;
  }

  static async getOnlineUsers() {
    const [rows] = await db.query(
      `SELECT id, username, full_name, profile_picture, online_status FROM users 
       WHERE online_status = 'online' AND is_active = TRUE`
    );
    return rows;
  }
}

module.exports = User;
