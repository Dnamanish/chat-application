# 📍 Halo — Real-Time Location-Based Anonymous Chat

Halo is a real-time anonymous chat application that lets users discover and join conversations happening near their geographic location.

Users can create or join nearby chat rooms, communicate instantly using WebSockets, and catch up on ongoing conversations with an AI-generated briefing. Messages automatically expire to keep conversations temporary.

Built as a full-stack project to demonstrate real-time communication, geolocation-based discovery, database integration, and AI-powered features.

## 🚀 Live Demo

- **Frontend:** https://chat-application-seven-sepia.vercel.app/
- **Backend API:** https://chat-application-pxm1.onrender.com

## ✨ Features

### 🌍 Location-Based Room Discovery
- Uses the browser Geolocation API to access the user's location.
- Displays chat rooms within a 5 km radius.
- Calculates distances using the Haversine formula.

### 💬 Real-Time Messaging
- Instant messaging powered by Socket.IO.
- Messages are delivered to users in the same chat room.
- Automatically scrolls to the latest message.

### 👤 Anonymous Users
- No registration or login required.
- Each user receives an automatically generated anonymous identity.

### 🤖 AI-Powered Room Briefing
- Uses Google's Gemini API to generate a short conversation briefing.
- When the third or a later participant joins, they receive a quick catch-up.
- Uses recent messages to generate a concise 1–2 sentence summary.
- Briefings are sent privately to the joining user, not broadcast to the room.

### ⌨️ Typing Indicators
- Shows when another participant is typing.
- Implemented using debounced Socket.IO events.

### 👥 Live User Count
- Displays the number of participants currently in a room.
- Updates in real time as users join or leave.

### ⏳ Auto-Expiring Messages
- Messages automatically expire after 2 hours.
- Expired messages are excluded from conversation history.

### 🗑️ Automatic Room Cleanup
- Empty rooms are scheduled for deletion after 1 hour.
- If someone rejoins before the timer expires, the cleanup can be cancelled.

### 📜 Message Persistence
- Previous messages are loaded when a user joins a room.
- Messages and room data are stored in Supabase PostgreSQL.

## 🏗️ Tech Stack

### Frontend
- React.js
- Vite
- Socket.IO Client
- Supabase Client
- CSS

### Backend
- Node.js
- Express.js
- Socket.IO
- Supabase (PostgreSQL)
- Google Gemini API

### Deployment
- **Vercel** — Frontend hosting
- **Render** — Backend hosting
- **Supabase** — Database

## 🧠 Architecture

```text
                  User
                    |
                    v
             React Frontend
                    |
             Socket.IO Client
                    |
                    v
           Node.js + Express
                    |
          +---------+---------+
          |                   |
          v                   v
    Socket.IO Server     Gemini API
          |
          v
    Supabase Database
       (PostgreSQL)
```

## 🔄 Application Flow

1. User opens the application.
2. Browser requests the user's location.
3. Frontend sends location coordinates to the backend.
4. Backend filters nearby rooms using the Haversine formula.
5. User selects and joins a room through Socket.IO.
6. Previous messages are fetched from Supabase.
7. Participants exchange messages in real time.
8. When a third or later participant joins, Gemini generates a private conversation briefing.
9. Messages automatically expire after 2 hours.

## 🔐 Environment Variables

Create environment files for the frontend and backend.

**Frontend (`Client/vite-project/.env`)**

```env
VITE_BACKEND_URL=http://localhost:3001
```

**Backend (`Server/.env`)**

```env
PORT=3001
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_key
GEMINI_API_KEY=your_gemini_api_key
```

Use your deployed backend URL for `VITE_BACKEND_URL` in the production frontend environment.

**Note:** Never commit `.env` files or expose API keys in frontend code.

## 💻 Running Locally

**1. Clone the repository**

```bash
git clone YOUR_REPOSITORY_URL
cd ChatApplication
```

**2. Install backend dependencies**

```bash
cd Server
npm install
```

Configure the backend environment variables and start the server:

```bash
npm start
```

**3. Install frontend dependencies**

Open another terminal:

```bash
cd Client/vite-project
npm install
```

Configure the frontend environment variables and start Vite:

```bash
npm run dev
```

Open the local URL displayed by Vite in your browser.

## 📌 Future Improvements

- Improve room lifecycle management and cleanup reliability.
- Enhance AI-generated conversation context.
- Add more room discovery and filtering options.
- Further improve mobile responsiveness.

---

**Built with React, Node.js, Socket.IO, Supabase, and Google Gemini.**
