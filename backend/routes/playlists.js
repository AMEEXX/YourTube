const express = require('express');
const router = express.Router();
const { query, transaction } = require('../config/database');
const youtubeService = require('../services/youtubeService');
const { validatePlaylist, validatePlaylistId } = require('../middleware/validation');

// GET /api/playlists - Get all user playlists
router.get('/', async (req, res) => {
  try {
    const { includeVideos = 'false', limit = '25' } = req.query;
    const userId = 1; // Default user for now

    let sqlQuery = `
      SELECT 
        p.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail
      FROM playlists p
      LEFT JOIN channels c ON p.channel_id = c.id
      WHERE p.user_id = $1
      ORDER BY p.created_at DESC
    `;

    if (limit !== 'all') {
      sqlQuery += ` LIMIT ${parseInt(limit)}`;
    }

    const result = await query(sqlQuery, [userId]);

    const playlists = await Promise.all(result.rows.map(async (row) => {
      const playlist = {
        id: row.id,
        youtubePlaylistId: row.youtube_playlist_id,
        name: row.name,
        description: row.description,
        thumbnail: row.thumbnail_url,
        videoCount: row.video_count,
        isPublic: row.is_public,
        channel: row.channel_name ? {
          id: row.channel_id,
          name: row.channel_name,
          thumbnail: row.channel_thumbnail
        } : null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      };

      // Include videos if requested
      if (includeVideos === 'true') {
        const videosResult = await query(`
          SELECT 
            v.youtube_video_id, v.title, v.thumbnail_url, 
            v.duration, v.view_count, v.published_at,
            pv.position
          FROM playlist_videos pv
          JOIN videos v ON pv.video_id = v.id
          WHERE pv.playlist_id = $1
          ORDER BY pv.position ASC
          LIMIT 10
        `, [row.id]);

        playlist.videos = videosResult.rows.map(video => ({
          id: video.youtube_video_id,
          title: video.title,
          thumbnail: video.thumbnail_url,
          duration: video.duration,
          views: video.view_count,
          publishedAt: video.published_at,
          position: video.position
        }));
      }

      return playlist;
    }));

    res.json({
      success: true,
      data: playlists,
      count: playlists.length
    });
  } catch (error) {
    console.error('Error fetching playlists:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch playlists'
    });
  }
});

// GET /api/playlists/:id - Get specific playlist
router.get('/:id', validatePlaylistId, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = 1; // Default user for now

    // Get playlist details
    const playlistResult = await query(`
      SELECT 
        p.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail,
        c.youtube_channel_id
      FROM playlists p
      LEFT JOIN channels c ON p.channel_id = c.id
      WHERE p.id = $1 AND p.user_id = $2
    `, [id, userId]);

    if (playlistResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Playlist not found'
      });
    }

    const row = playlistResult.rows[0];

    // Get playlist videos
    const videosResult = await query(`
      SELECT 
        v.youtube_video_id, v.title, v.description, v.thumbnail_url,
        v.duration, v.view_count, v.published_at, v.like_count, v.comment_count,
        pv.position,
        c.name as video_channel_name
      FROM playlist_videos pv
      JOIN videos v ON pv.video_id = v.id
      JOIN channels c ON v.channel_id = c.id
      WHERE pv.playlist_id = $1
      ORDER BY pv.position ASC
    `, [id]);

    const playlist = {
      id: row.id,
      youtubePlaylistId: row.youtube_playlist_id,
      name: row.name,
      description: row.description,
      thumbnail: row.thumbnail_url,
      videoCount: row.video_count,
      isPublic: row.is_public,
      channel: row.channel_name ? {
        id: row.channel_id,
        name: row.channel_name,
        thumbnail: row.channel_thumbnail,
        youtubeChannelId: row.youtube_channel_id
      } : null,
      videos: videosResult.rows.map(video => ({
        id: video.youtube_video_id,
        title: video.title,
        description: video.description,
        thumbnail: video.thumbnail_url,
        duration: video.duration,
        views: video.view_count,
        timestamp: formatTimeAgo(video.published_at),
        publishedAt: video.published_at,
        likes: video.like_count,
        comments: video.comment_count,
        position: video.position,
        channel: video.video_channel_name
      })),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };

    res.json({
      success: true,
      data: playlist
    });
  } catch (error) {
    console.error('Error fetching playlist:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch playlist'
    });
  }
});

// POST /api/playlists - Create new playlist
router.post('/', validatePlaylist, async (req, res) => {
  try {
    const { youtubePlaylistId, name, description, isPublic = false } = req.body;
    const userId = 1; // Default user for now

    // Check if playlist already exists
    const existingPlaylist = await query(`
      SELECT id FROM playlists WHERE youtube_playlist_id = $1 AND user_id = $2
    `, [youtubePlaylistId, userId]);

    if (existingPlaylist.rows.length > 0) {
      return res.status(409).json({
        success: false,
        error: 'Playlist already exists'
      });
    }

    // Fetch playlist details from YouTube API
    let playlistData = null;
    let channelId = null;

    try {
      const playlistDetails = await youtubeService.getPlaylistDetails([youtubePlaylistId]);
      if (playlistDetails.length > 0) {
        playlistData = playlistDetails[0];
        
        // Try to find the channel in our database
        const channelResult = await query(`
          SELECT id FROM channels WHERE youtube_channel_id = $1
        `, [playlistData.channelId]);
        
        if (channelResult.rows.length > 0) {
          channelId = channelResult.rows[0].id;
        }
      }
    } catch (error) {
      console.warn('Could not fetch playlist from YouTube API:', error.message);
    }

    // Create playlist in database
    const result = await query(`
      INSERT INTO playlists (
        youtube_playlist_id, user_id, channel_id, name, description, 
        thumbnail_url, video_count, is_public
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      youtubePlaylistId,
      userId,
      channelId,
      playlistData?.title || name,
      playlistData?.description || description || '',
      playlistData?.thumbnail || null,
      playlistData?.itemCount || 0,
      isPublic
    ]);

    // Cache playlist videos if available
    if (playlistData) {
      try {
        const videos = await youtubeService.getPlaylistVideos(youtubePlaylistId, 50);
        await cachePlaylistVideos(result.rows[0].id, videos);
      } catch (error) {
        console.warn('Could not cache playlist videos:', error.message);
      }
    }

    const createdPlaylist = {
      id: result.rows[0].id,
      youtubePlaylistId: result.rows[0].youtube_playlist_id,
      name: result.rows[0].name,
      description: result.rows[0].description,
      thumbnail: result.rows[0].thumbnail_url,
      videoCount: result.rows[0].video_count,
      isPublic: result.rows[0].is_public,
      createdAt: result.rows[0].created_at,
      updatedAt: result.rows[0].updated_at
    };

    res.status(201).json({
      success: true,
      data: createdPlaylist,
      message: 'Playlist created successfully'
    });
  } catch (error) {
    console.error('Error creating playlist:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create playlist'
    });
  }
});

// PUT /api/playlists/:id - Update playlist
router.put('/:id', validatePlaylistId, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, isPublic } = req.body;
    const userId = 1; // Default user for now

    const result = await query(`
      UPDATE playlists 
      SET 
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        is_public = COALESCE($3, is_public),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $4 AND user_id = $5
      RETURNING *
    `, [name, description, isPublic, id, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Playlist not found'
      });
    }

    const updatedPlaylist = {
      id: result.rows[0].id,
      youtubePlaylistId: result.rows[0].youtube_playlist_id,
      name: result.rows[0].name,
      description: result.rows[0].description,
      thumbnail: result.rows[0].thumbnail_url,
      videoCount: result.rows[0].video_count,
      isPublic: result.rows[0].is_public,
      updatedAt: result.rows[0].updated_at
    };

    res.json({
      success: true,
      data: updatedPlaylist,
      message: 'Playlist updated successfully'
    });
  } catch (error) {
    console.error('Error updating playlist:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update playlist'
    });
  }
});

// DELETE /api/playlists/:id - Delete playlist
router.delete('/:id', validatePlaylistId, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = 1; // Default user for now

    const result = await query(`
      DELETE FROM playlists 
      WHERE id = $1 AND user_id = $2
      RETURNING *
    `, [id, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Playlist not found'
      });
    }

    res.json({
      success: true,
      message: 'Playlist deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting playlist:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete playlist'
    });
  }
});

// POST /api/playlists/:id/refresh - Refresh playlist videos from YouTube
router.post('/:id/refresh', validatePlaylistId, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = 1; // Default user for now

    // Get playlist details
    const playlistResult = await query(`
      SELECT youtube_playlist_id, name FROM playlists 
      WHERE id = $1 AND user_id = $2
    `, [id, userId]);

    if (playlistResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Playlist not found'
      });
    }

    const youtubePlaylistId = playlistResult.rows[0].youtube_playlist_id;

    // Clear existing videos
    await query(`DELETE FROM playlist_videos WHERE playlist_id = $1`, [id]);

    // Fetch fresh videos from YouTube API
    const videos = await youtubeService.getPlaylistVideos(youtubePlaylistId, 200);
    const cacheResult = await cachePlaylistVideos(id, videos);

    // Update playlist video count
    await query(`
      UPDATE playlists SET video_count = $1, updated_at = CURRENT_TIMESTAMP 
      WHERE id = $2
    `, [cacheResult.cachedVideos, id]);

    res.json({
      success: true,
      data: {
        playlistId: parseInt(id),
        videosRefreshed: cacheResult.cachedVideos,
        newVideos: cacheResult.newVideos,
        updatedVideos: cacheResult.updatedVideos
      },
      message: 'Playlist refreshed successfully'
    });
  } catch (error) {
    console.error('Error refreshing playlist:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to refresh playlist'
    });
  }
});

// GET /api/playlists/search - Search playlists by name
router.get('/search', async (req, res) => {
  try {
    const { q, limit = '25' } = req.query;
    const userId = 1; // Default user for now

    if (!q) {
      return res.status(400).json({
        success: false,
        error: 'Search query is required'
      });
    }

    const result = await query(`
      SELECT 
        p.*,
        c.name as channel_name,
        c.thumbnail_url as channel_thumbnail
      FROM playlists p
      LEFT JOIN channels c ON p.channel_id = c.id
      WHERE p.user_id = $1 
        AND (p.name ILIKE $2 OR p.description ILIKE $2)
      ORDER BY p.created_at DESC
      LIMIT $3
    `, [userId, `%${q}%`, parseInt(limit)]);

    const playlists = result.rows.map(row => ({
      id: row.id,
      youtubePlaylistId: row.youtube_playlist_id,
      name: row.name,
      description: row.description,
      thumbnail: row.thumbnail_url,
      videoCount: row.video_count,
      isPublic: row.is_public,
      channel: row.channel_name ? {
        name: row.channel_name,
        thumbnail: row.channel_thumbnail
      } : null,
      createdAt: row.created_at
    }));

    res.json({
      success: true,
      data: playlists,
      count: playlists.length
    });
  } catch (error) {
    console.error('Error searching playlists:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to search playlists'
    });
  }
});

// Helper function to cache playlist videos
async function cachePlaylistVideos(playlistId, videos) {
  let cachedVideos = 0;
  let newVideos = 0;
  let updatedVideos = 0;

  for (let i = 0; i < videos.length; i++) {
    const video = videos[i];
    
    try {
      // First, ensure the video exists in the videos table
      const videoResult = await query(`
        INSERT INTO videos (
          youtube_video_id, channel_id, title, description, thumbnail_url,
          duration, view_count, like_count, comment_count, published_at
        ) 
        SELECT $1, c.id, $2, $3, $4, $5, $6, $7, $8, $9
        FROM channels c WHERE c.youtube_channel_id = $10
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
        RETURNING id, (xmax = 0) AS is_new
      `, [
        video.id,
        video.title,
        video.description,
        video.thumbnail,
        video.duration,
        video.viewCount,
        video.likeCount,
        video.commentCount,
        video.publishedAt,
        video.channelId
      ]);

      if (videoResult.rows.length > 0) {
        const videoId = videoResult.rows[0].id;
        const isNew = videoResult.rows[0].is_new;
        
        if (isNew) newVideos++;
        else updatedVideos++;

        // Add to playlist_videos
        await query(`
          INSERT INTO playlist_videos (playlist_id, video_id, position)
          VALUES ($1, $2, $3)
          ON CONFLICT (playlist_id, video_id)
          DO UPDATE SET position = EXCLUDED.position
        `, [playlistId, videoId, i + 1]);

        cachedVideos++;
      }
    } catch (error) {
      console.error(`Error caching video ${video.id}:`, error);
    }
  }

  return { cachedVideos, newVideos, updatedVideos };
}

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