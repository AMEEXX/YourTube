const Joi = require('joi');

// Validation schemas
const schemas = {
  channel: Joi.object({
    channelUrl: Joi.string().uri().optional(),
    channelName: Joi.string().min(1).max(255).optional(),
    youtubeChannelId: Joi.string().pattern(/^UC[a-zA-Z0-9_-]{22}$/).optional()
  }).or('channelUrl', 'channelName', 'youtubeChannelId'),

  userUpdate: Joi.object({
    name: Joi.string().min(1).max(255).optional(),
    email: Joi.string().email().max(255).optional(),
    avatar: Joi.string().uri().optional()
  }),

  preferences: Joi.object({
    autoplay: Joi.boolean().optional(),
    notifications: Joi.boolean().optional(),
    theme: Joi.string().valid('light', 'dark', 'system').optional()
  }),

  playlist: Joi.object({
    youtubePlaylistId: Joi.string().required(),
    name: Joi.string().min(1).max(255).required(),
    description: Joi.string().max(1000).optional(),
    isPublic: Joi.boolean().default(false)
  }),

  searchQuery: Joi.object({
    query: Joi.string().min(1).max(255).required(),
    maxResults: Joi.number().integer().min(1).max(50).default(25),
    channelId: Joi.number().integer().optional()
  }),

  pagination: Joi.object({
    limit: Joi.number().integer().min(1).max(100).default(25),
    offset: Joi.number().integer().min(0).default(0),
    search: Joi.string().max(255).optional(),
    channelId: Joi.number().integer().optional()
  })
};

// Generic validation middleware factory
const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true
    });

    if (error) {
      const errorDetails = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));

      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: errorDetails
      });
    }

    req[property] = value;
    next();
  };
};

// Specific validation middleware
const validateChannel = validate(schemas.channel);
const validateUserUpdate = validate(schemas.userUpdate);
const validatePreferences = validate(schemas.preferences);
const validatePlaylist = validate(schemas.playlist);
const validateSearchQuery = validate(schemas.searchQuery);
const validatePagination = validate(schemas.pagination, 'query');

// Custom validation for YouTube URLs
const validateYouTubeUrl = (req, res, next) => {
  const { url } = req.body;
  
  if (!url) {
    return res.status(400).json({
      success: false,
      error: 'URL is required'
    });
  }

  // YouTube URL patterns
  const youtubePatterns = [
    /^https?:\/\/(www\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
    /^https?:\/\/(www\.)?youtube\.com\/channel\/([a-zA-Z0-9_-]+)/,
    /^https?:\/\/(www\.)?youtube\.com\/c\/([a-zA-Z0-9_-]+)/,
    /^https?:\/\/(www\.)?youtube\.com\/@([a-zA-Z0-9_-]+)/,
    /^https?:\/\/(www\.)?youtube\.com\/user\/([a-zA-Z0-9_-]+)/,
    /^https?:\/\/(www\.)?youtube\.com\/playlist\?list=([a-zA-Z0-9_-]+)/,
    /^https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{11})/
  ];

  const isValidYouTubeUrl = youtubePatterns.some(pattern => pattern.test(url));

  if (!isValidYouTubeUrl) {
    return res.status(400).json({
      success: false,
      error: 'Invalid YouTube URL format'
    });
  }

  next();
};

// Sanitization middleware
const sanitizeInput = (req, res, next) => {
  const sanitize = (obj) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        // Remove potential XSS characters
        obj[key] = obj[key]
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<[^>]+>/g, '')
          .trim();
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitize(obj[key]);
      }
    }
  };

  if (req.body) sanitize(req.body);
  if (req.query) sanitize(req.query);
  if (req.params) sanitize(req.params);

  next();
};

// Rate limiting validation (placeholder for future implementation)
const validateRateLimit = (maxRequests = 100, windowMs = 15 * 60 * 1000) => {
  return (req, res, next) => {
    // This is a placeholder - in production you'd implement proper rate limiting
    // using redis or in-memory store
    next();
  };
};

// Validation for video IDs
const validateVideoId = (req, res, next) => {
  const { id } = req.params;
  
  if (!id || typeof id !== 'string') {
    return res.status(400).json({
      success: false,
      error: 'Video ID is required'
    });
  }

  // YouTube video ID pattern (11 characters)
  const videoIdPattern = /^[a-zA-Z0-9_-]{11}$/;
  
  if (!videoIdPattern.test(id)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid video ID format'
    });
  }

  next();
};

// Validation for channel IDs
const validateChannelId = (req, res, next) => {
  const { id } = req.params;
  
  if (!id) {
    return res.status(400).json({
      success: false,
      error: 'Channel ID is required'
    });
  }

  // Check if it's a numeric database ID
  if (!isNaN(id)) {
    return next();
  }

  // Or a YouTube channel ID pattern
  const channelIdPattern = /^UC[a-zA-Z0-9_-]{22}$/;
  
  if (!channelIdPattern.test(id)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid channel ID format'
    });
  }

  next();
};

// Validation for playlist IDs
const validatePlaylistId = (req, res, next) => {
  const { id } = req.params;
  
  if (!id) {
    return res.status(400).json({
      success: false,
      error: 'Playlist ID is required'
    });
  }

  // YouTube playlist ID pattern
  const playlistIdPattern = /^[a-zA-Z0-9_-]+$/;
  
  if (!playlistIdPattern.test(id)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid playlist ID format'
    });
  }

  next();
};

// Error handling middleware for validation
const handleValidationError = (error, req, res, next) => {
  if (error.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: error.details || error.message
    });
  }
  next(error);
};

module.exports = {
  validate,
  validateChannel,
  validateUserUpdate,
  validatePreferences,
  validatePlaylist,
  validateSearchQuery,
  validatePagination,
  validateYouTubeUrl,
  validateVideoId,
  validateChannelId,
  validatePlaylistId,
  sanitizeInput,
  validateRateLimit,
  handleValidationError,
  schemas
};