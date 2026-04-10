const express = require('express');
const { authenticateToken } = require('../auth');
const db = require('../db');

const router = express.Router();

// GET /api/users/search?q=query
router.get('/users/search', authenticateToken, async (req, res) => {
  try {
    const q = req.query.q;
    if (!q || q.length < 1) return res.json([]);

    const [rows] = await db.execute(
      `SELECT id, username, display_name, avatar_color 
       FROM users 
       WHERE (username LIKE ? OR display_name LIKE ?) AND id != ?
       LIMIT 20`,
      [`%${q}%`, `%${q}%`, req.user.id]
    );

    res.json(rows.map(u => ({
      id: u.id, username: u.username,
      displayName: u.display_name, avatarColor: u.avatar_color,
    })));
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/conversations
router.get('/conversations', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;

    const [rows] = await db.execute(
      `SELECT 
        u.id, u.username, u.display_name, u.avatar_color, u.last_seen,
        m.content AS last_message,
        m.created_at AS last_message_at,
        m.sender_id AS last_sender_id,
        (SELECT COUNT(*) FROM messages 
         WHERE sender_id = u.id AND receiver_id = ? AND is_read = FALSE
        ) AS unread_count
      FROM users u
      INNER JOIN (
        SELECT 
          CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS partner_id,
          MAX(created_at) AS max_time
        FROM messages
        WHERE sender_id = ? OR receiver_id = ?
        GROUP BY partner_id
      ) conv ON u.id = conv.partner_id
      INNER JOIN messages m ON (
        ((m.sender_id = ? AND m.receiver_id = u.id) OR (m.sender_id = u.id AND m.receiver_id = ?))
        AND m.created_at = conv.max_time
      )
      ORDER BY conv.max_time DESC
      LIMIT 50`,
      [userId, userId, userId, userId, userId, userId]
    );

    res.json(rows.map(r => ({
      user: {
        id: r.id, username: r.username,
        displayName: r.display_name, avatarColor: r.avatar_color, lastSeen: r.last_seen,
      },
      lastMessage: r.last_message, lastMessageAt: r.last_message_at,
      lastSenderId: r.last_sender_id, unreadCount: r.unread_count,
    })));
  } catch (err) {
    console.error('Conversations error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/messages/:userId
router.get('/messages/:userId', authenticateToken, async (req, res) => {
  try {
    const myId = req.user.id;
    const otherId = req.params.userId;
    const before = req.query.before;
    const limit = Math.min(parseInt(req.query.limit) || 50, 100);

    let query = `
      SELECT id, sender_id, receiver_id, content, is_read, created_at
      FROM messages
      WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
    `;
    const params = [myId, otherId, otherId, myId];

    if (before) {
      query += ' AND created_at < ?';
      params.push(before);
    }

    query += ` ORDER BY created_at DESC LIMIT ${parseInt(limit)}`;

    const [rows] = await db.execute(query, params);

    // Mark messages as read
    await db.execute(
      'UPDATE messages SET is_read = TRUE WHERE sender_id = ? AND receiver_id = ? AND is_read = FALSE',
      [otherId, myId]
    );

    res.json(rows.reverse().map(m => ({
      id: m.id, senderId: m.sender_id, receiverId: m.receiver_id,
      content: m.content, isRead: !!m.is_read, createdAt: m.created_at,
    })));
  } catch (err) {
    console.error('Messages error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
