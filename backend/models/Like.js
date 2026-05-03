const db = require('../config/database');

class Like {
  static async create(likeData) {
    const { user_id, post_id, comment_id, like_type = 'like' } = likeData;
    
    const [result] = await db.query(
      `INSERT INTO likes (user_id, post_id, comment_id, like_type) VALUES (?, ?, ?, ?)`,
      [user_id, post_id, comment_id, like_type]
    );
    
    // Update counts
    if (post_id) {
      await db.query(`UPDATE posts SET like_count = like_count + 1 WHERE id = ?`, [post_id]);
    }
    if (comment_id) {
      await db.query(`UPDATE comments SET like_count = like_count + 1 WHERE id = ?`, [comment_id]);
    }
    
    return result.insertId;
  }

  static async delete(userId, postId = null, commentId = null) {
    await db.query(
      `DELETE FROM likes WHERE user_id = ? AND (post_id = ? OR comment_id = ?)`,
      [userId, postId, commentId]
    );
    
    // Update counts
    if (postId) {
      await db.query(`UPDATE posts SET like_count = like_count - 1 WHERE id = ?`, [postId]);
    }
    if (commentId) {
      await db.query(`UPDATE comments SET like_count = like_count - 1 WHERE id = ?`, [commentId]);
    }
  }

  static async getPostLikes(postId) {
    const [rows] = await db.query(
      `SELECT l.*, u.username, u.full_name, u.profile_picture
       FROM likes l
       LEFT JOIN users u ON l.user_id = u.id
       WHERE l.post_id = ?
       ORDER BY l.created_at DESC`,
      [postId]
    );
    return rows;
  }

  static async getCommentLikes(commentId) {
    const [rows] = await db.query(
      `SELECT l.*, u.username, u.full_name, u.profile_picture
       FROM likes l
       LEFT JOIN users u ON l.user_id = u.id
       WHERE l.comment_id = ?
       ORDER BY l.created_at DESC`,
      [commentId]
    );
    return rows;
  }

  static async checkLike(userId, postId = null, commentId = null) {
    const [rows] = await db.query(
      `SELECT * FROM likes WHERE user_id = ? AND (post_id = ? OR comment_id = ?)`,
      [userId, postId, commentId]
    );
    return rows[0];
  }
}

module.exports = Like;
