const { WebSocketServer } = require('ws');
const { v4: uuidv4 } = require('uuid');
const { authenticateWsToken } = require('./auth');
const db = require('./db');

const onlineUsers = new Map();
const connections = new Map();

function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, meta] of connections) {
      if (!meta.alive) { ws.terminate(); continue; }
      meta.alive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token');

    if (!token) { ws.close(4001, 'Authentication required'); return; }

    const user = authenticateWsToken(token);
    if (!user) { ws.close(4003, 'Invalid token'); return; }

    const meta = { userId: user.id, username: user.username, alive: true };
    connections.set(ws, meta);

    if (!onlineUsers.has(user.id)) onlineUsers.set(user.id, new Set());
    onlineUsers.get(user.id).add(ws);

    broadcastPresence(user.id, true);
    send(ws, { type: 'online_users', users: Array.from(onlineUsers.keys()) });

    ws.on('pong', () => { const m = connections.get(ws); if (m) m.alive = true; });

    ws.on('message', async (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        await handleMessage(ws, user, data);
      } catch (err) {
        console.error('WS message error:', err);
        send(ws, { type: 'error', message: 'Invalid message format' });
      }
    });

    ws.on('close', () => {
      connections.delete(ws);
      const userSockets = onlineUsers.get(user.id);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          onlineUsers.delete(user.id);
          broadcastPresence(user.id, false);
          db.execute('UPDATE users SET last_seen = NOW() WHERE id = ?', [user.id]).catch(() => {});
        }
      }
    });

    ws.on('error', (err) => console.error('WS error:', err.message));
  });

  return wss;
}

async function handleMessage(ws, user, data) {
  switch (data.type) {
    case 'send_message': {
      const { receiverId, content, tempId } = data;
      if (!receiverId || !content || content.trim().length === 0) {
        send(ws, { type: 'error', message: 'Invalid message data' }); return;
      }
      if (content.length > 5000) {
        send(ws, { type: 'error', message: 'Message too long (max 5000 chars)' }); return;
      }

      const messageId = uuidv4();
      const now = new Date();

      try {
        await db.execute(
          'INSERT INTO messages (id, sender_id, receiver_id, content, created_at) VALUES (?, ?, ?, ?, ?)',
          [messageId, user.id, receiverId, content.trim(), now]
        );
      } catch (err) {
        console.error('DB insert error:', err);
        send(ws, { type: 'error', message: 'Failed to save message' }); return;
      }

      const message = {
        id: messageId, senderId: user.id, receiverId,
        content: content.trim(), isRead: false, createdAt: now.toISOString(),
      };

      send(ws, { type: 'message_ack', tempId, message });

      const receiverSockets = onlineUsers.get(receiverId);
      if (receiverSockets) {
        for (const rws of receiverSockets) send(rws, { type: 'new_message', message });
      }
      break;
    }

    case 'mark_read': {
      const { senderId } = data;
      if (!senderId) return;
      await db.execute(
        'UPDATE messages SET is_read = TRUE WHERE sender_id = ? AND receiver_id = ? AND is_read = FALSE',
        [senderId, user.id]
      );
      const senderSockets = onlineUsers.get(senderId);
      if (senderSockets) {
        for (const sws of senderSockets) send(sws, { type: 'messages_read', readBy: user.id });
      }
      break;
    }

    case 'typing': {
      const { receiverId } = data;
      if (!receiverId) return;
      const sockets = onlineUsers.get(receiverId);
      if (sockets) { for (const s of sockets) send(s, { type: 'typing', userId: user.id }); }
      break;
    }

    case 'stop_typing': {
      const { receiverId } = data;
      if (!receiverId) return;
      const sockets = onlineUsers.get(receiverId);
      if (sockets) { for (const s of sockets) send(s, { type: 'stop_typing', userId: user.id }); }
      break;
    }

    default:
      send(ws, { type: 'error', message: `Unknown message type: ${data.type}` });
  }
}

function broadcastPresence(userId, isOnline) {
  for (const [ws, meta] of connections) {
    if (meta.userId !== userId) send(ws, { type: 'presence', userId, isOnline });
  }
}

function send(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

module.exports = { setupWebSocket };
