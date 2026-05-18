const db = require('../config/database');
const parseJson = require('../utils/parseJson');

const normalizePost = (row) => {
  if (!row) return row;
  row.media_urls = parseJson(row.media_urls, []);
  return row;
};

class Post {
  static async create(postData) {
    const { user_id, content, post_type = 'text', media_urls, privacy = 'public', location, feeling, original_post_id } = postData;
    
    const [result] = await db.query(
      `INSERT INTO posts (user_id, content, post_type, media_urls, privacy, location, feeling, original_post_id) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [user_id, content, post_type, JSON.stringify(media_urls || []), privacy, location, feeling, original_post_id]
    );
    
    return result.insertId;
  }

  static async findById(id) {
    const [rows] = await db.query(
      `SELECT p.*, u.username, u.full_name, u.profile_picture 
       FROM posts p
       LEFT JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [id]
    );
    return normalizePost(rows[0]);
  }

  static async findAll(filters = {}, userId = null) {
    let query = `SELECT p.*, u.username, u.full_name, u.profile_picture,
      (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as like_count,
      (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count,
      (SELECT COUNT(*) FROM likes WHERE post_id = p.id AND user_id = ?) as user_liked
     FROM posts p
     LEFT JOIN users u ON p.user_id = u.id
     WHERE 1=1`;
    const params = [userId || 0];

    if (filters.user_id) {
      query += ` AND p.user_id = ?`;
      params.push(filters.user_id);
    }

    if (filters.privacy) {
      query += ` AND p.privacy = ?`;
      params.push(filters.privacy);
    } else if (userId) {
      query += ` AND (p.privacy = 'public' OR p.user_id = ? OR p.user_id IN (
        SELECT user2_id FROM friends WHERE user1_id = ? AND status = 'accepted'
        UNION
        SELECT user1_id FROM friends WHERE user2_id = ? AND status = 'accepted'
      ))`;
      params.push(userId, userId, userId);
    }

    query += ` ORDER BY p.created_at DESC`;

    if (filters.limit) {
      query += ` LIMIT ?`;
      params.push(filters.limit);
    }

    if (filters.offset) {
      query += ` OFFSET ?`;
      params.push(filters.offset);
    }

    const [rows] = await db.query(query, params);
    return rows.map(normalizePost);
  }

  static async update(id, updateData) {
    const updates = [];
    const params = [];

    Object.keys(updateData).forEach(key => {
      if (updateData[key] !== undefined && key !== 'id') {
        if (key === 'media_urls') {
          updates.push(`${key} = ?`);
          params.push(JSON.stringify(updateData[key]));
        } else {
          updates.push(`${key} = ?`);
          params.push(updateData[key]);
        }
      }
    });

    if (updates.length === 0) return false;

    params.push(id);
    const query = `UPDATE posts SET ${updates.join(', ')} WHERE id = ?`;
    
    await db.query(query, params);
    return true;
  }

  static async delete(id) {
    await db.query(`DELETE FROM posts WHERE id = ?`, [id]);
    return true;
  }

  static async incrementLikeCount(id) {
    await db.query(`UPDATE posts SET like_count = like_count + 1 WHERE id = ?`, [id]);
  }

  static async decrementLikeCount(id) {
    await db.query(`UPDATE posts SET like_count = like_count - 1 WHERE id = ?`, [id]);
  }

  static async incrementCommentCount(id) {
    await db.query(`UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?`, [id]);
  }

  static async decrementCommentCount(id) {
    await db.query(`UPDATE posts SET comment_count = comment_count - 1 WHERE id = ?`, [id]);
  }
}

module.exports = Post;
