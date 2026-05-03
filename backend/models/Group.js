const db = require('../config/database');

class Group {
  static async create(groupData) {
    const { name, description, group_picture, created_by, is_private = false, max_members = 500 } = groupData;
    
    const [result] = await db.query(
      `INSERT INTO groups (name, description, group_picture, created_by, is_private, max_members) 
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, description, group_picture, created_by, is_private, max_members]
    );
    
    // Add creator as admin
    await db.query(
      `INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'admin')`,
      [result.insertId, created_by]
    );
    
    return result.insertId;
  }

  static async findById(id) {
    const [rows] = await db.query(
      `SELECT g.*, u.username as creator_username, u.full_name as creator_name
       FROM groups g
       LEFT JOIN users u ON g.created_by = u.id
       WHERE g.id = ?`,
      [id]
    );
    return rows[0];
  }

  static async findAll(filters = {}) {
    let query = `SELECT g.*, u.username as creator_username, u.full_name as creator_name,
      (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count
     FROM groups g
     LEFT JOIN users u ON g.created_by = u.id
     WHERE 1=1`;
    const params = [];

    if (filters.user_id) {
      query += ` AND g.id IN (SELECT group_id FROM group_members WHERE user_id = ?)`;
      params.push(filters.user_id);
    }

    if (filters.is_private !== undefined) {
      query += ` AND g.is_private = ?`;
      params.push(filters.is_private);
    }

    query += ` ORDER BY g.created_at DESC`;

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async addMember(groupId, userId, role = 'member') {
    const [result] = await db.query(
      `INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)`,
      [groupId, userId, role]
    );
    return result.insertId;
  }

  static async removeMember(groupId, userId) {
    await db.query(
      `DELETE FROM group_members WHERE group_id = ? AND user_id = ?`,
      [groupId, userId]
    );
  }

  static async getMembers(groupId) {
    const [rows] = await db.query(
      `SELECT gm.*, u.username, u.full_name, u.profile_picture, u.online_status
       FROM group_members gm
       LEFT JOIN users u ON gm.user_id = u.id
       WHERE gm.group_id = ?
       ORDER BY gm.role DESC, gm.joined_at ASC`,
      [groupId]
    );
    return rows;
  }

  static async getUserGroups(userId) {
    const [rows] = await db.query(
      `SELECT g.*, gm.role, gm.is_muted,
        (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count
       FROM groups g
       INNER JOIN group_members gm ON g.id = gm.group_id
       WHERE gm.user_id = ?
       ORDER BY g.updated_at DESC`,
      [userId]
    );
    return rows;
  }

  static async update(id, updateData) {
    const updates = [];
    const params = [];

    Object.keys(updateData).forEach(key => {
      if (updateData[key] !== undefined && key !== 'id') {
        updates.push(`${key} = ?`);
        params.push(updateData[key]);
      }
    });

    if (updates.length === 0) return false;

    params.push(id);
    const query = `UPDATE groups SET ${updates.join(', ')} WHERE id = ?`;
    
    await db.query(query, params);
    return true;
  }

  static async delete(id) {
    await db.query(`DELETE FROM groups WHERE id = ?`, [id]);
  }
}

module.exports = Group;
