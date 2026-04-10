# ChitChat — Real-Time Chat Application
<img width="1919" height="869" alt="image" src="https://github.com/user-attachments/assets/d38ea6f0-eddb-4327-884f-656fbd49cdfe" />


A minimalist, light-themed real-time chat app built with React, Node.js, WebSocket, and MySQL.

## Folder Structure

```
mesh-chat/
├── README.md
├── client/                     React frontend (Vite)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx            Entry point
│       └── App.jsx             Full chat application
│
└── server/                     Node.js backend
    ├── .env                    Config (edit this!)
    ├── package.json
    ├── schema.sql              Database tables
    ├── index.js                Express + HTTP server
    ├── db.js                   MySQL pool (SSL-ready for Aiven)
    ├── auth.js                 JWT helpers + middleware
    ├── websocket.js            WebSocket handler
    └── routes/
        ├── auth.js             Register, login, refresh, logout
        └── api.js              Users, conversations, messages
```

## Quick Start

### 1. Database

For Aiven (cloud MySQL):
  - Open schema.sql — it defaults to USE defaultdb (Aiven's default)
  - Run from PowerShell:
    $env:PATH += ";C:\Program Files\MySQL\MySQL Server 8.0\bin"
    Get-Content server/schema.sql | mysql -u avnadmin -p -h YOUR_HOST -P YOUR_PORT --ssl-mode=REQUIRED

For local MySQL:
  - Edit schema.sql: comment out "USE defaultdb;" and uncomment the two local lines
  - Run: Get-Content server/schema.sql | mysql -u root -p

### 2. Configure

Edit server/.env with your database credentials:

    DB_HOST=your-host.aiven.io
    DB_USER=avnadmin
    DB_PASSWORD=your_password
    DB_NAME=defaultdb
    DB_PORT=12345
    DB_SSL=true
    JWT_SECRET=change_this
    JWT_REFRESH_SECRET=change_this_too

### 3. Start Server

    cd server
    npm install
    node index.js

You should see: MySQL connected and Server running on http://localhost:3001

### 4. Start Client

    cd client
    npm install
    npm run dev

Opens at http://localhost:5173

### 5. Test

Open localhost:5173 in two browser tabs. Register a different account in each.
Search for the other user and start chatting.

## Features

- JWT auth with 15m access + 7d rotating refresh tokens
- Real-time WebSocket messaging with ACKs and auto-reconnect
- Online/offline presence (green dot) — in-memory, zero DB polling
- Message persistence with cursor-based pagination
- Typing indicators and read receipts
- Mobile responsive
