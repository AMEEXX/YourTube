const express = require('express');
const router = express.Router();
const { query, transaction } = require('../config/database');
const youtubeService = require('../services/youtubeService');

// GET /api/videos - Get all videos from whitelisted channels
router.get('/', async (req, res) => {
  try {
    const { limit = '25', offset = '0', search, channelId } = req.query;

    let sqlQuery = `
      SELECT 
        v.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail,
        c.youtube_channel_id
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      WHERE uc.is_subscribed = true
    `;

    const params = [];
    let paramCount = 0;

    // Add search filter
    if (search) {
      paramCount++;
      sqlQuery += ` AND (v.title ILIKE $${paramCount} OR v.description ILIKE $${paramCount})`;
      params.push(`%${search}%`);
    }

    // Add channel filter
    if (channelId) {
      paramCount++;
      sqlQuery += ` AND v.channel_id = $${paramCount}`;
      params.push(channelId);
    }

    sqlQuery += ` ORDER BY v.published_at DESC LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await query(sqlQuery, params);

    const videos = result.rows.map(row => ({
      id: row.youtube_video_id,
      title: row.title,
      description: row.description,
      thumbnail: row.thumbnail_url,
      channel: row.channel_name,
      channelId: row.channel_id,
      channelThumbnail: row.channel_thumbnail,
      youtubeChannelId: row.youtube_channel_id,
      duration: row.duration,
      views: row.view_count,
      timestamp: formatTimeAgo(row.published_at),
      publishedAt: row.published_at,
      likes: row.like_count,
      comments: row.comment_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }));

    // Get total count for pagination
    let countQuery = `
      SELECT COUNT(*) 
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      WHERE uc.is_subscribed = true
    `;

    const countParams = [];
    let countParamCount = 0;

    if (search) {
      countParamCount++;
      countQuery += ` AND (v.title ILIKE $${countParamCount} OR v.description ILIKE $${countParamCount})`;
      countParams.push(`%${search}%`);
    }

    if (channelId) {
      countParamCount++;
      countQuery += ` AND v.channel_id = $${countParamCount}`;
      countParams.push(channelId);
    }

    const countResult = await query(countQuery, countParams);
    const totalCount = parseInt(countResult.rows[0].count);

    res.json({
      success: true,
      data: videos,
      pagination: {
        currentPage: Math.floor(parseInt(offset) / parseInt(limit)) + 1,
        totalPages: Math.ceil(totalCount / parseInt(limit)),
        totalCount,
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (error) {
    console.error('Error fetching videos:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch videos'
    });
  }
});

// GET /api/videos/:id - Get specific video details
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await query(`
      SELECT 
        v.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail,
        c.youtube_channel_id,
        c.subscriber_count
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      WHERE v.youtube_video_id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Video not found'
      });
    }

    const row = result.rows[0];
    const video = {
      id: row.youtube_video_id,
      title: row.title,
      description: row.description,
      thumbnail: row.thumbnail_url,
      channel: {
        id: row.channel_id,
        name: row.channel_name,
        thumbnail: row.channel_thumbnail,
        youtubeChannelId: row.youtube_channel_id,
        subscribers: row.subscriber_count
      },
      duration: row.duration,
      views: row.view_count,
      timestamp: formatTimeAgo(row.published_at),
      publishedAt: row.published_at,
      likes: row.like_count,
      comments: row.comment_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };

    res.json({
      success: true,
      data: video
    });
  } catch (error) {
    console.error('Error fetching video:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch video'
    });
  }
});

// GET /api/videos/:id/related - Get related videos
router.get('/:id/related', async (req, res) => {
  try {
    const { id } = req.params;
    const { limit = '10' } = req.query;

    // Get the current video to find related ones
    const currentVideoResult = await query(`
      SELECT channel_id, title FROM videos WHERE youtube_video_id = $1
    `, [id]);

    if (currentVideoResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Video not found'
      });
    }

    const currentVideo = currentVideoResult.rows[0];

    // Get related videos (from same channel or similar titles)
    const result = await query(`
      SELECT 
        v.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail,
        c.youtube_channel_id,
        CASE 
          WHEN v.channel_id = $1 THEN 1
          ELSE 0
        END as same_channel
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      WHERE uc.is_subscribed = true 
        AND v.youtube_video_id != $2
      ORDER BY same_channel DESC, v.published_at DESC
      LIMIT $3
    `, [currentVideo.channel_id, id, parseInt(limit)]);

    const relatedVideos = result.rows.map(row => ({
      id: row.youtube_video_id,
      title: row.title,
      description: row.description,
      thumbnail: row.thumbnail_url,
      channel: row.channel_name,
      channelId: row.channel_id,
      channelThumbnail: row.channel_thumbnail,
      youtubeChannelId: row.youtube_channel_id,
      duration: row.duration,
      views: row.view_count,
      timestamp: formatTimeAgo(row.published_at),
      publishedAt: row.published_at,
      likes: row.like_count,
      comments: row.comment_count
    }));

    res.json({
      success: true,
      data: relatedVideos,
      count: relatedVideos.length
    });
  } catch (error) {
    console.error('Error fetching related videos:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch related videos'
    });
  }
});

// POST /api/videos/search - Search videos in whitelisted channels
router.post('/search', async (req, res) => {
  try {
    const { query: searchQuery, maxResults = 25, channelId } = req.body;

    if (!searchQuery) {
      return res.status(400).json({
        success: false,
        error: 'Search query is required'
      });
    }

    // First search in cached videos
    let sqlQuery = `
      SELECT 
        v.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail,
        c.youtube_channel_id
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
      WHERE uc.is_subscribed = true 
        AND (v.title ILIKE $1 OR v.description ILIKE $1)
    `;

    const params = [`%${searchQuery}%`];

    if (channelId) {
      sqlQuery += ` AND v.channel_id = $2`;
      params.push(channelId);
    }

    sqlQuery += ` ORDER BY v.published_at DESC LIMIT $${params.length + 1}`;
    params.push(maxResults);

    const cachedResults = await query(sqlQuery, params);

    let videos = cachedResults.rows.map(row => ({
      id: row.youtube_video_id,
      title: row.title,
      description: row.description,
      thumbnail: row.thumbnail_url,
      channel: row.channel_name,
      channelId: row.channel_id,
      channelThumbnail: row.channel_thumbnail,
      youtubeChannelId: row.youtube_channel_id,
      duration: row.duration,
      views: row.view_count,
      timestamp: formatTimeAgo(row.published_at),
      publishedAt: row.published_at,
      likes: row.like_count,
      comments: row.comment_count,
      source: 'cached'
    }));

    // If we don't have enough results, search YouTube API
    if (videos.length < maxResults / 2) {
      try {
        const freshResults = await youtubeService.searchVideos(searchQuery, maxResults - videos.length);
        
        // Filter to only include videos from whitelisted channels
        const whitelistedChannels = await query(`
          SELECT youtube_channel_id FROM channels c
          JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
          WHERE uc.is_subscribed = true
        `);
        
        const whitelistedChannelIds = whitelistedChannels.rows.map(row => row.youtube_channel_id);
        
        const filteredFreshResults = freshResults
          .filter(video => whitelistedChannelIds.includes(video.channelId))
          .map(video => ({
            ...video,
            source: 'fresh'
          }));

        videos = [...videos, ...filteredFreshResults];
      } catch (error) {
        console.warn('Warning: Could not search YouTube API:', error.message);
      }
    }

    res.json({
      success: true,
      data: videos,
      count: videos.length,
      sources: {
        cached: videos.filter(v => v.source === 'cached').length,
        fresh: videos.filter(v => v.source === 'fresh').length
      }
    });
  } catch (error) {
    console.error('Error searching videos:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to search videos'
    });
  }
});

// POST /api/videos/refresh - Refresh videos from all whitelisted channels
router.post('/refresh', async (req, res) => {
  try {
    const { channelId, maxVideos = 10 } = req.body;

    let channelsToRefresh;
    
    if (channelId) {
      // Refresh specific channel
      const result = await query(`
        SELECT id, youtube_channel_id, name FROM channels WHERE id = $1
      `, [channelId]);
      channelsToRefresh = result.rows;
    } else {
      // Refresh all subscribed channels
      const result = await query(`
        SELECT c.id, c.youtube_channel_id, c.name 
        FROM channels c
        JOIN user_channels uc ON c.id = uc.channel_id AND uc.user_id = 1
        WHERE uc.is_subscribed = true
      `);
      channelsToRefresh = result.rows;
    }

    const refreshResults = {
      totalChannels: channelsToRefresh.length,
      refreshedChannels: 0,
      newVideos: 0,
      updatedVideos: 0,
      errors: []
    };

    for (const channel of channelsToRefresh) {
      try {
        const videos = await youtubeService.getChannelVideos(channel.youtube_channel_id, maxVideos);
        
        for (const video of videos) {
          const result = await query(`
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
            RETURNING (xmax = 0) AS is_new
          `, [
            video.id,
            channel.id,
            video.title,
            video.description,
            video.thumbnail,
            video.duration,
            video.viewCount,
            video.likeCount,
            video.commentCount,
            video.publishedAt
          ]);

          if (result.rows[0].is_new) {
            refreshResults.newVideos++;
          } else {
            refreshResults.updatedVideos++;
          }
        }

        refreshResults.refreshedChannels++;
      } catch (error) {
        refreshResults.errors.push({
          channel: channel.name,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      data: refreshResults,
      message: `Refreshed ${refreshResults.refreshedChannels}/${refreshResults.totalChannels} channels`
    });
  } catch (error) {
    console.error('Error refreshing videos:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to refresh videos'
    });
  }
});

// Helper function to format time ago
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