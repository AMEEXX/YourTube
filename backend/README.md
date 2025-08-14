# YourTube Backend

A productivity-focused YouTube clone backend built with Node.js, Express, and PostgreSQL. This backend handles all YouTube API interactions, data caching, and user management for the YourTube application.

## 🚀 Features

- **Channel Management**: Add/remove channels to whitelist, manage subscriptions
- **Video Caching**: Cache videos from whitelisted channels for fast access
- **Playlist Support**: Create and manage custom playlists
- **Search Functionality**: Search across whitelisted content
- **User Preferences**: Manage user settings and preferences
- **YouTube API Integration**: Seamless integration with YouTube Data API v3
- **PostgreSQL Database**: Robust data storage with proper relationships
- **RESTful API**: Clean, documented API endpoints

## 🛠️ Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: PostgreSQL
- **YouTube Integration**: YouTube Data API v3
- **Validation**: Joi
- **Security**: Helmet, CORS
- **Environment**: dotenv

## 📋 Prerequisites

- Node.js (v16 or higher)
- PostgreSQL (v12 or higher)
- YouTube Data API v3 key (optional, fallback to mock data)

## ⚙️ Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd yourtube-backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` file with your configuration:
   ```env
   # Server Configuration
   PORT=5000
   NODE_ENV=development
   
   # Database Configuration
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=yourtube_db
   DB_USER=your_db_user
   DB_PASSWORD=your_db_password
   
   # YouTube API Configuration
   YOUTUBE_API_KEY=your_youtube_api_key_here
   
   # CORS Configuration
   FRONTEND_URL=http://localhost:3000
   ```

4. **Set up PostgreSQL Database**
   
   Create a new PostgreSQL database:
   ```sql
   CREATE DATABASE yourtube_db;
   CREATE USER your_db_user WITH PASSWORD 'your_db_password';
   GRANT ALL PRIVILEGES ON DATABASE yourtube_db TO your_db_user;
   ```

5. **Run Database Migrations**
   ```bash
   npm run migrate
   ```
   
   This will create all tables and insert sample data.

6. **Start the server**
   ```bash
   # Development mode with auto-reload
   npm run dev
   
   # Production mode
   npm start
   ```

## 🔧 Available Scripts

- `npm start` - Start the production server
- `npm run dev` - Start development server with nodemon
- `npm run migrate` - Run database migrations
- `node scripts/migrate.js status` - Check database status
- `node scripts/migrate.js reset` - Reset database (⚠️ destructive)

## 📚 API Documentation

### Base URL
```
http://localhost:5000/api
```

### Health Check
```http
GET /health
```

### Channels API

#### Get All Channels
```http
GET /api/channels
```

#### Get Channel by ID
```http
GET /api/channels/:id
```

#### Add Channel to Whitelist
```http
POST /api/channels
Content-Type: application/json

{
  "channelUrl": "https://youtube.com/@channelname",
  "channelName": "Channel Name", 
  "youtubeChannelId": "UC..."
}
```

#### Update Channel Settings
```http
PUT /api/channels/:id
Content-Type: application/json

{
  "isSubscribed": true,
  "notificationsEnabled": false
}
```

#### Remove Channel
```http
DELETE /api/channels/:id
```

#### Get Channel Videos
```http
GET /api/channels/:id/videos?refresh=true&limit=25
```

#### Search Channels
```http
POST /api/channels/search
Content-Type: application/json

{
  "query": "programming tutorials",
  "maxResults": 10
}
```

### Videos API

#### Get All Videos
```http
GET /api/videos?limit=25&offset=0&search=react&channelId=1
```

#### Get Video Details
```http
GET /api/videos/:videoId
```

#### Get Related Videos
```http
GET /api/videos/:videoId/related?limit=10
```

#### Search Videos
```http
POST /api/videos/search
Content-Type: application/json

{
  "query": "javascript tutorial",
  "maxResults": 25,
  "channelId": 1
}
```

#### Refresh Video Cache
```http
POST /api/videos/refresh
Content-Type: application/json

{
  "channelId": 1,
  "maxVideos": 10
}
```

### Users API

#### Get User Profile
```http
GET /api/users/profile
```

#### Update Profile
```http
PUT /api/users/profile
Content-Type: application/json

{
  "name": "New Name",
  "email": "new@email.com",
  "avatar": "https://example.com/avatar.jpg"
}
```

#### Get User Preferences
```http
GET /api/users/preferences
```

#### Update Preferences
```http
PUT /api/users/preferences
Content-Type: application/json

{
  "autoplay": true,
  "notifications": false,
  "theme": "dark"
}
```

#### Get User Statistics
```http
GET /api/users/stats
```

#### Get User Subscriptions
```http
GET /api/users/subscriptions?includeVideos=true&limit=25
```

#### Export User Data
```http
POST /api/users/export
```

### Playlists API

#### Get All Playlists
```http
GET /api/playlists?includeVideos=false&limit=25
```

#### Get Playlist Details
```http
GET /api/playlists/:id
```

#### Create Playlist
```http
POST /api/playlists
Content-Type: application/json

{
  "youtubePlaylistId": "PLxxx...",
  "name": "My Learning Playlist",
  "description": "Videos for learning web development",
  "isPublic": false
}
```

#### Update Playlist
```http
PUT /api/playlists/:id
Content-Type: application/json

{
  "name": "Updated Playlist Name",
  "description": "Updated description",
  "isPublic": true
}
```

#### Delete Playlist
```http
DELETE /api/playlists/:id
```

#### Refresh Playlist
```http
POST /api/playlists/:id/refresh
```

## 🗃️ Database Schema

### Tables

- **users** - User accounts and profiles
- **user_preferences** - User settings and preferences  
- **channels** - Whitelisted YouTube channels
- **user_channels** - Many-to-many relationship between users and channels
- **videos** - Cached video data from YouTube API
- **playlists** - User-created playlists
- **playlist_videos** - Many-to-many relationship between playlists and videos

### Key Relationships

```sql
users 1:1 user_preferences
users 1:N user_channels N:1 channels
channels 1:N videos
users 1:N playlists
playlists 1:N playlist_videos N:1 videos
```

## 🔒 Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `PORT` | Server port | No | 5000 |
| `NODE_ENV` | Environment mode | No | development |
| `DB_HOST` | PostgreSQL host | Yes | localhost |
| `DB_PORT` | PostgreSQL port | No | 5432 |
| `DB_NAME` | Database name | Yes | - |
| `DB_USER` | Database user | Yes | - |
| `DB_PASSWORD` | Database password | Yes | - |
| `YOUTUBE_API_KEY` | YouTube Data API key | No* | - |
| `FRONTEND_URL` | Frontend URL for CORS | No | http://localhost:3000 |

*If not provided, the system will use mock data

## 🎯 Getting YouTube API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable YouTube Data API v3
4. Create API credentials (API Key)
5. Restrict the key to YouTube Data API v3
6. Add the key to your `.env` file

## 🐛 Debugging

### Common Issues

#### Database Connection Failed
```bash
# Check if PostgreSQL is running
sudo systemctl status postgresql

# Check connection details in .env file
# Make sure database exists and user has permissions
```

#### YouTube API Quota Exceeded
```bash
# The system will automatically fallback to mock data
# Check API usage in Google Cloud Console
# Consider implementing caching strategies
```

#### CORS Errors
```bash
# Make sure FRONTEND_URL in .env matches your frontend URL
# Check that frontend is running on specified port
```

### Logging

The server provides different logging levels:
- **Development**: Detailed logs with query execution times
- **Production**: Standard HTTP logs only

## 📈 Performance Considerations

### Database Optimization
- Proper indexing on frequently queried columns
- Connection pooling with configurable limits  
- Query optimization with prepared statements

### API Optimization
- Video data caching to reduce YouTube API calls
- Pagination for large datasets
- Compression middleware for responses

### Caching Strategy
- Videos cached locally in PostgreSQL
- Automatic refresh functionality
- Stale data detection and updates

## 🚀 Deployment

### Using PM2 (Recommended)
```bash
npm install -g pm2

# Start application
pm2 start server.js --name yourtube-backend

# Monitor
pm2 status
pm2 logs yourtube-backend

# Auto-restart on reboot
pm2 startup
pm2 save
```

### Using Docker
```dockerfile
FROM node:16-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
EXPOSE 5000

CMD ["npm", "start"]
```

### Environment Setup for Production
```env
NODE_ENV=production
PORT=5000
DB_HOST=your-production-db-host
DB_PASSWORD=secure-password
YOUTUBE_API_KEY=production-api-key
```

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

If you encounter any issues:

1. Check the [troubleshooting section](#-debugging)
2. Review server logs for error details
3. Verify environment configuration
4. Check database connectivity
5. Open an issue with detailed information

## 🔮 Future Features

- [ ] Authentication and authorization system
- [ ] Video watch history tracking
- [ ] Advanced search with filters
- [ ] Video recommendations engine
- [ ] Real-time notifications
- [ ] Video transcription and search
- [ ] Multi-user support with roles
- [ ] API rate limiting and throttling
- [ ] Advanced analytics and reporting

---

Made with ❤️ for productivity-focused learning