const db = require('../config/database');

class Notification {
  static async create(notificationData) {
    const { user_id, type, title, content, data } = notificationData;
    
    const [result] = await db.query(
      `INSERT INTO notifications (user_id, type, title, content, data) VALUES (?, ?, ?, ?, ?)`,
      [user_id, type, title, content, JSON.stringify(data || {})]
    );
    
    return result.insertId;
  }

  static async findByUserId(userId, limit = 50) {
    const [rows] = await db.query(
      `SELECT * FROM notifications 
       WHERE user_id = ? 
       ORDER BY created_at DESC 
       LIMIT ?`,
      [userId, limit]
    );
    
    rows.forEach(row => {
      row.data = JSON.parse(row.data || '{}');
    });
    
    return rows;
  }

  static async getUnreadCount(userId) {
    const [rows] = await db.query(
      `SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = FALSE`,
      [userId]
    );
    return rows[0].count;
  }

  static async markAsRead(id) {
    await db.query(
      `UPDATE notifications SET is_read = TRUE WHERE id = ?`,
      [id]
    );
  }

  static async markAllAsRead(userId) {
    await db.query(
      `UPDATE notifications SET is_read = TRUE WHERE user_id = ?`,
      [userId]
    );
  }

  static async delete(id) {
    await db.query(`DELETE FROM notifications WHERE id = ?`, [id]);
  }

  static async deleteAll(userId) {
    await db.query(`DELETE FROM notifications WHERE user_id = ?`, [userId]);
  }
}

module.exports = Notification;
