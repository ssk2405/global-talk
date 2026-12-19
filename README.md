 GlobalTalk 🌍
### Break Language Barriers. Connect Without Limits.

GlobalTalk is a multilingual real-time messaging application that enables people speaking different languages to communicate seamlessly. It uses automatic language detection and message translation to help users chat in their preferred languages without interrupting the natural flow of conversation.

The application combines real-time communication, translation services, and persistent message storage in one platform.

✨ Features

- **Real-Time Messaging:** Instant message delivery using Socket.IO.
- **Automatic Language Detection:** Detects the language of incoming messages.
- **Multilingual Translation:** Translates messages into each user's preferred language.
- **Original Message Toggle:** Switch between translated and original messages.
- **Typing Indicators:** See when another user is typing.
- **Message History:** Retrieves the latest 200 messages from MongoDB.
- **Persistent Storage:** Stores chat messages using MongoDB Atlas.
- **Emoji Reactions:** React to messages with emojis, with reactions persisted in MongoDB.
- **Unique Message Identification:** Uses MongoDB ObjectIds to identify messages reliably.
- **Translation Fallback:** Includes fallback handling for translation failures and unavailable services.

🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React.js, JavaScript, CSS |
| Backend | Node.js, Express.js |
| Real-Time Communication | Socket.IO |
| Database | MongoDB Atlas, Mongoose |
| AI / Language Services | Language Detection, Translation API |
| Development Tools | Git, GitHub, Postman, VS Code |

## 🏗️ Project Architecture

GlobalTalk follows a client-server architecture.

```text
                 GLOBALTALK
                      |
          +-----------+-----------+
          |                       |
       Frontend                 Backend
       React.js              Node.js / Express
          |                       |
          |                   Socket.IO
          |                       |
          +-------- Real-Time ----+
                                  |
                         Translation Service
                                  |
                            MongoDB Atlas
                                  |
                         Message Persistence
```

### How It Works

1. Users join a chat room and select their preferred language.
2. Messages are sent through Socket.IO.
3. The backend processes incoming messages and detects their language.
4. The translation service translates messages into the recipient's preferred language.
5. Messages are delivered in real time.
6. Messages and emoji reactions are stored in MongoDB for persistence.
7. Users can view the original message whenever they need it.

## 📁 Project Structure

```text
global-talk/
│
├── backend/
│   ├── models/
│   ├── services/
│   ├── index.js
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── App.jsx
│   │   ├── ChatWindow.jsx
│   │   └── MessageBubble.jsx
│   └── package.json
│
└── README.md
```

*The structure above is a simplified overview; actual supporting files and folders may vary.*

## 🚀 Getting Started

### Prerequisites

- Node.js and npm
- MongoDB Atlas account
- Git
- Translation service API credentials, if required by your configuration

### 1. Clone the Repository

```bash
git clone https://github.com/ssk2405/global-talk.git
cd global-talk
```

### 2. Set Up the Backend

```bash
cd backend
npm install
```

Configure your environment variables in a `.env` file using the variable names required by the backend configuration.

Example:

```env
MONGO_URI=your_mongodb_connection_string
```

Add any required translation API credentials using the names expected by your application.

Start the backend:

```bash
npm run dev
```

### 3. Set Up the Frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

### 4. Open the Application

Open the local frontend URL displayed by Vite in your terminal.

## 🔒 Reliability and Error Handling

GlobalTalk includes handling for practical application scenarios:

- Empty translation responses.
- Null translation segments.
- Translation API rate limits.
- Translation failures and fallback responses.
- MongoDB persistence and message identification.
- Reaction updates across connected clients.

## 🎯 Project Goals

GlobalTalk aims to make digital communication more accessible by reducing language barriers. The project explores the integration of real-time communication systems with language detection and translation technologies.

## 🔮 Future Improvements

- Message search with historical database queries.
- Improved translation quality and language coverage.
- Enhanced chat interface and user experience.
- Additional messaging and personalization features.

## 👩‍💻 Developer

**Shweta Kidile**

B.Tech Computer Engineering

- GitHub: [@ssk2405](https://github.com/ssk2405)
- Project Repository: [GlobalTalk](https://github.com/ssk2405/global-talk)

---

*Built to make communication easier, regardless of the language you speak.* 🌍
