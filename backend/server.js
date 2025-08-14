const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
require('dotenv').config();

// Import database and test connection
const { testConnection } = require('./config/database');

// Import middleware
const { sanitizeInput, handleValidationError } = require('./middleware/validation');

// Import routes
const channelRoutes = require('./routes/channels');
const videoRoutes = require('./routes/videos');
const userRoutes = require('./routes/users');
const playlistRoutes = require('./routes/playlists');

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 5000;

// Trust proxy (for deployment behind reverse proxy)
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false // Disable for API server
}));

// CORS configuration
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, etc.)
    if (!origin) return callback(null, true);
    
    const allowedOrigins = [
      process.env.FRONTEND_URL || 'http://localhost:3000',
      'http://localhost:3000',
      'http://localhost:3001',
      'https://localhost:3000'
    ];
    
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 86400 // 24 hours
};

app.use(cors(corsOptions));

// Compression middleware
app.use(compression());

// Logging middleware
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Input sanitization
app.use(sanitizeInput);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'YourTube API Server is running',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0'
  });
});

// API routes
app.use('/api/channels', channelRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/users', userRoutes);
app.use('/api/playlists', playlistRoutes);

// API documentation endpoint
app.get('/api', (req, res) => {
  res.json({
    success: true,
    message: 'YourTube API v1.0.0',
    documentation: {
      endpoints: {
        channels: {
          'GET /api/channels': 'Get all whitelisted channels',
          'GET /api/channels/:id': 'Get specific channel',
          'POST /api/channels': 'Add channel to whitelist',
          'PUT /api/channels/:id': 'Update channel settings',
          'DELETE /api/channels/:id': 'Remove channel from whitelist',
          'GET /api/channels/:id/videos': 'Get videos from channel',
          'POST /api/channels/search': 'Search for channels'
        },
        videos: {
          'GET /api/videos': 'Get all videos from subscribed channels',
          'GET /api/videos/:id': 'Get specific video details',
          'GET /api/videos/:id/related': 'Get related videos',
          'POST /api/videos/search': 'Search videos',
          'POST /api/videos/refresh': 'Refresh video cache'
        },
        users: {
          'GET /api/users/profile': 'Get user profile',
          'PUT /api/users/profile': 'Update user profile',
          'GET /api/users/preferences': 'Get user preferences',
          'PUT /api/users/preferences': 'Update preferences',
          'GET /api/users/stats': 'Get user statistics',
          'GET /api/users/subscriptions': 'Get user subscriptions',
          'POST /api/users/export': 'Export user data'
        },
        playlists: {
          'GET /api/playlists': 'Get user playlists',
          'POST /api/playlists': 'Create playlist',
          'GET /api/playlists/:id': 'Get playlist details',
          'PUT /api/playlists/:id': 'Update playlist',
          'DELETE /api/playlists/:id': 'Delete playlist'
        }
      }
    },
    author: 'YourTube Team',
    repository: 'https://github.com/yourusername/yourtube-backend'
  });
});

// 404 handler for undefined routes
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route not found',
    message: `Cannot ${req.method} ${req.originalUrl}`,
    availableEndpoints: [
      'GET /api',
      'GET /health',
      'GET /api/channels',
      'GET /api/videos',
      'GET /api/users/profile',
      'GET /api/playlists'
    ]
  });
});

// Validation error handler
app.use(handleValidationError);

// Global error handler
app.use((error, req, res, next) => {
  console.error('Global Error Handler:', {
    message: error.message,
    stack: error.stack,
    url: req.url,
    method: req.method,
    timestamp: new Date().toISOString()
  });

  // Don't expose error details in production
  const isDevelopment = process.env.NODE_ENV === 'development';

  res.status(error.status || 500).json({
    success: false,
    error: isDevelopment ? error.message : 'Internal server error',
    ...(isDevelopment && { stack: error.stack }),
    timestamp: new Date().toISOString(),
    requestId: req.headers['x-request-id'] || 'unknown'
  });
});

// Graceful shutdown handler
const gracefulShutdown = (signal) => {
  console.log(`\n📡 Received ${signal}, shutting down gracefully...`);
  
  const server = app.listen(PORT, () => {
    console.log('Server reference created for shutdown');
  });
  
  server.close(() => {
    console.log('✅ HTTP server closed');
    process.exit(0);
  });
  
  // Force close after 10 seconds
  setTimeout(() => {
    console.error('⚠️ Forcing server shutdown');
    process.exit(1);
  }, 10000);
};

// Handle process termination
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Start server
const startServer = async () => {
  try {
    // Test database connection
    await testConnection();
    
    // Start HTTP server
    app.listen(PORT, () => {
      console.log('🚀 YourTube API Server Started');
      console.log(`📡 Server running on port ${PORT}`);
      console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Health check: http://localhost:${PORT}/health`);
      console.log(`📚 API docs: http://localhost:${PORT}/api`);
      console.log(`🎥 YouTube API: ${process.env.YOUTUBE_API_KEY ? '✅ Configured' : '⚠️ Not configured (using mock data)'}`);
      console.log('==========================================');
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// Start the server
startServer();