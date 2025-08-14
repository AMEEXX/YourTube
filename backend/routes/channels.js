const express = require('express');
const router = express.Router();
const { query, transaction } = require('../config/database');
const youtubeService = require('../services/youtubeService');
const { validateChannel } = require('../middleware/validation');

// GET /api/channels - Get all user's whitelisted channels
router.get('/', async (req, res) => {
  try {
    // For now, get all channels (will be filtered by user_id when auth is added)
    const result = await query(`
      SELECT 
        c.*,
        COUNT(v.id) as cached_video_count,
        COALESCE(uc.is_subscribed, true) as is_subscribed,
        COALESCE(uc.notifications_enabled, true) as notifications_enabled
      FROM channels c
      LEFT JOIN videos v ON c.id = v.channel_id
      LEFT JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      GROUP BY c.id, uc.is_subscribed, uc.notifications_enabled
      ORDER BY c.created_at DESC
    `);

    const channels = result.rows.map(row => ({
      id: row.id,
      youtubeChannelId: row.youtube_channel_id,
      name: row.name,
      description: row.description,
      thumbnail: row.thumbnail_url,
      subscribers: row.subscriber_count,
      videoCount: parseInt(row.video_count || 0),
      cachedVideoCount: parseInt(row.cached_video_count || 0),
      isSubscribed: row.is_subscribed,
      notificationsEnabled: row.notifications_enabled,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));

    res.json({
      success: true,
      data: channels,
      count: channels.length
    });
  } catch (error) {
    console.error('Error fetching channels:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch channels'
    });
  }
});

// GET /api/channels/:id - Get specific channel details
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await query(`
      SELECT 
        c.*,
        COUNT(v.id) as cached_video_count,
        COALESCE(uc.is_subscribed, true) as is_subscribed,
        COALESCE(uc.notifications_enabled, true) as notifications_enabled
      FROM channels c
      LEFT JOIN videos v ON c.id = v.channel_id
      LEFT JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      WHERE c.id = $1
      GROUP BY c.id, uc.is_subscribed, uc.notifications_enabled
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Channel not found'
      });
    }

    const row = result.rows[0];
    const channel = {
      id: row.id,
      youtubeChannelId: row.youtube_channel_id,
      name: row.name,
      description: row.description,
      thumbnail: row.thumbnail_url,
      subscribers: row.subscriber_count,
      videoCount: parseInt(row.video_count || 0),
      cachedVideoCount: parseInt(row.cached_video_count || 0),
      isSubscribed: row.is_subscribed,
      notificationsEnabled: row.notifications_enabled,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };

    res.json({
      success: true,
      data: channel
    });
  } catch (error) {
    console.error('Error fetching channel:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch channel'
    });
  }
});

// POST /api/channels - Add new channel to whitelist
router.post('/', validateChannel, async (req, res) => {
  try {
    const { channelUrl, channelName, youtubeChannelId } = req.body;
    let channelId = youtubeChannelId;

    // Extract channel ID from URL if provided
    if (channelUrl && !channelId) {
      const urlPatterns = [
        /youtube\.com\/channel\/([a-zA-Z0-9_-]+)/,
        /youtube\.com\/c\/([a-zA-Z0-9_-]+)/,
        /youtube\.com\/@([a-zA-Z0-9_-]+)/,
        /youtube\.com\/user\/([a-zA-Z0-9_-]+)/
      ];

      for (const pattern of urlPatterns) {
        const match = channelUrl.match(pattern);
        if (match) {
          channelId = match[1];
          break;
        }
      }
    }

    // Search for channel if we have a name but no ID
    if (!channelId && channelName) {
      const searchResults = await youtubeService.searchChannels(channelName, 1);
      if (searchResults.length > 0) {
        channelId = searchResults[0].id;
      }
    }

    if (!channelId) {
      return res.status(400).json({
        success: false,
        error: 'Could not determine YouTube channel ID'
      });
    }

    // Check if channel already exists
    const existingChannel = await query(`
      SELECT id FROM channels WHERE youtube_channel_id = $1
    `, [channelId]);

    if (existingChannel.rows.length > 0) {
      return res.status(409).json({
        success: false,
        error: 'Channel already exists in whitelist'
      });
    }

    // Fetch channel details from YouTube API
    const channelDetails = await youtubeService.getChannelDetails([channelId]);
    
    if (channelDetails.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Channel not found on YouTube'
      });
    }

    const channelData = channelDetails[0];

    // Add channel to database using transaction
    const result = await transaction(async (client) => {
      // Insert channel
      const channelResult = await client.query(`
        INSERT INTO channels (youtube_channel_id, name, description, thumbnail_url, subscriber_count, video_count)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `, [
        channelId,
        channelData.name,
        channelData.description,
        channelData.thumbnail,
        channelData.subscribers,
        channelData.videoCount
      ]);

      // Add to user's channel list (using default user for now)
      await client.query(`
        INSERT INTO user_channels (user_id, channel_id, is_subscribed, notifications_enabled)
        VALUES ($1, $2, $3, $4)
      `, [1, channelResult.rows[0].id, true, true]);

      return channelResult.rows[0];
    });

    // Fetch and cache recent videos from the channel
    try {
      const videos = await youtubeService.getChannelVideos(channelId, 10);
      if (videos.length > 0) {
        await this.cacheChannelVideos(result.id, videos);
      }
    } catch (error) {
      console.warn('Warning: Could not cache videos for new channel:', error.message);
    }

    res.status(201).json({
      success: true,
      data: {
        id: result.id,
        youtubeChannelId: result.youtube_channel_id,
        name: result.name,
        description: result.description,
        thumbnail: result.thumbnail_url,
        subscribers: result.subscriber_count,
        videoCount: result.video_count,
        isSubscribed: true,
        notificationsEnabled: true,
        createdAt: result.created_at,
        updatedAt: result.updated_at
      },
      message: 'Channel added successfully'
    });
  } catch (error) {
    console.error('Error adding channel:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to add channel'
    });
  }
});

// PUT /api/channels/:id - Update channel subscription settings
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { isSubscribed, notificationsEnabled } = req.body;

    // Update user_channels relationship
    const result = await query(`
      UPDATE user_channels 
      SET 
        is_subscribed = COALESCE($1, is_subscribed),
        notifications_enabled = COALESCE($2, notifications_enabled),
        updated_at = CURRENT_TIMESTAMP
      WHERE channel_id = $3 AND user_id = 1
      RETURNING *
    `, [isSubscribed, notificationsEnabled, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Channel subscription not found'
      });
    }

    res.json({
      success: true,
      data: {
        isSubscribed: result.rows[0].is_subscribed,
        notificationsEnabled: result.rows[0].notifications_enabled,
        updatedAt: result.rows[0].updated_at
      },
      message: 'Channel settings updated successfully'
    });
  } catch (error) {
    console.error('Error updating channel:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update channel'
    });
  }
});

// DELETE /api/channels/:id - Remove channel from whitelist
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await transaction(async (client) => {
      // First remove from user_channels
      await client.query(`
        DELETE FROM user_channels WHERE channel_id = $1 AND user_id = 1
      `, [id]);

      // Then remove the channel (this will cascade delete videos)
      const deleteResult = await client.query(`
        DELETE FROM channels WHERE id = $1 RETURNING *
      `, [id]);

      return deleteResult;
    });

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Channel not found'
      });
    }

    res.json({
      success: true,
      message: 'Channel removed successfully'
    });
  } catch (error) {
    console.error('Error removing channel:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to remove channel'
    });
  }
});

// GET /api/channels/:id/videos - Get videos from a specific channel
router.get('/:id/videos', async (req, res) => {
  try {
    const { id } = req.params;
    const { refresh = 'false', limit = '25' } = req.query;

    // Get channel details first
    const channelResult = await query(`
      SELECT youtube_channel_id FROM channels WHERE id = $1
    `, [id]);

    if (channelResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Channel not found'
      });
    }

    const youtubeChannelId = channelResult.rows[0].youtube_channel_id;

    // If refresh is requested, fetch fresh data from YouTube API
    if (refresh === 'true') {
      try {
        const freshVideos = await youtubeService.getChannelVideos(youtubeChannelId, parseInt(limit));
        await cacheChannelVideos(id, freshVideos);
      } catch (error) {
        console.warn('Warning: Could not refresh videos from YouTube API:', error.message);
      }
    }

    // Get cached videos from database
    const videosResult = await query(`
      SELECT 
        v.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      WHERE v.channel_id = $1
      ORDER BY v.published_at DESC
      LIMIT $2
    `, [id, parseInt(limit)]);

    const videos = videosResult.rows.map(row => ({
      id: row.youtube_video_id,
      title: row.title,
      description: row.description,
      thumbnail: row.thumbnail_url,
      channel: row.channel_name,
      channelThumbnail: row.channel_thumbnail,
      duration: row.duration,
      views: row.view_count,
      timestamp: formatTimeAgo(row.published_at),
      publishedAt: row.published_at,
      likes: row.like_count,
      comments: row.comment_count
    }));

    res.json({
      success: true,
      data: videos,
      count: videos.length
    });
  } catch (error) {
    console.error('Error fetching channel videos:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch channel videos'
    });
  }
});

// POST /api/channels/search - Search for channels to add
router.post('/search', async (req, res) => {
  try {
    const { query: searchQuery, maxResults = 10 } = req.body;

    if (!searchQuery) {
      return res.status(400).json({
        success: false,
        error: 'Search query is required'
      });
    }

    const channels = await youtubeService.searchChannels(searchQuery, maxResults);

    res.json({
      success: true,
      data: channels,
      count: channels.length
    });
  } catch (error) {
    console.error('Error searching channels:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to search channels'
    });
  }
});

// Helper function to cache videos
async function cacheChannelVideos(channelId, videos) {
  for (const video of videos) {
    try {
      await query(`
        INSERT INTO videos (
          youtube_video_id, channel_id, title, description, thumbnail_url,
          duration, view_count, like_count, comment_count, published_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (youtube_video_id) 
        DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          thumbnail_url = EXCLUDED.thumbnail_url,
          duration = EXCLUDED.duration,
          view_count = EXCLUDED.view_count,
          like_count = EXCLUDED.like_count,
          comment_count = EXCLUDED.comment_count,
          updated_at = CURRENT_TIMESTAMP
      `, [
        video.id,
        channelId,
        video.title,
        video.description,
        video.thumbnail,
        video.duration,
        video.viewCount,
        video.likeCount,
        video.commentCount,
        video.publishedAt
      ]);
    } catch (error) {
      console.error(`Error caching video ${video.id}:`, error);
    }
  }
}

// Helper function to format time ago (duplicate from service for consistency)
function formatTimeAgo(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return 'Just now';
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minutes ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} hours ago`;
  if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)} days ago`;
  if (diffInSeconds < 2419200) return `${Math.floor(diffInSeconds / 604800)} weeks ago`;
  return `${Math.floor(diffInSeconds / 2419200)} months ago`;
}

module.exports = router;