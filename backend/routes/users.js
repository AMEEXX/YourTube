const express = require('express');
const router = express.Router();
const { query, transaction } = require('../config/database');
const { validateUserUpdate, validatePreferences } = require('../middleware/validation');

// GET /api/users/profile - Get current user profile (using default user for now)
router.get('/profile', async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        u.*,
        up.autoplay,
        up.notifications,
        up.theme,
        (SELECT COUNT(*) FROM user_channels WHERE user_id = u.id AND is_subscribed = true) as subscribed_channels_count
      FROM users u
      LEFT JOIN user_preferences up ON u.id = up.user_id
      WHERE u.id = 1
    `);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    const row = result.rows[0];
    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      avatar: row.avatar_url,
      preferences: {
        autoplay: row.autoplay || true,
        notifications: row.notifications || true,
        theme: row.theme || 'system'
      },
      stats: {
        subscribedChannels: parseInt(row.subscribed_channels_count || 0)
      },
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };

    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch user profile'
    });
  }
});

// PUT /api/users/profile - Update user profile
router.put('/profile', validateUserUpdate, async (req, res) => {
  try {
    const { name, email, avatar } = req.body;
    const userId = 1; // Default user for now

    const result = await query(`
      UPDATE users 
      SET 
        name = COALESCE($1, name),
        email = COALESCE($2, email),
        avatar_url = COALESCE($3, avatar_url),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $4
      RETURNING *
    `, [name, email, avatar, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    const user = {
      id: result.rows[0].id,
      name: result.rows[0].name,
      email: result.rows[0].email,
      avatar: result.rows[0].avatar_url,
      createdAt: result.rows[0].created_at,
      updatedAt: result.rows[0].updated_at
    };

    res.json({
      success: true,
      data: user,
      message: 'Profile updated successfully'
    });
  } catch (error) {
    console.error('Error updating user profile:', error);
    
    // Handle unique constraint violation for email
    if (error.code === '23505' && error.constraint === 'users_email_key') {
      return res.status(409).json({
        success: false,
        error: 'Email already exists'
      });
    }

    res.status(500).json({
      success: false,
      error: 'Failed to update profile'
    });
  }
});

// GET /api/users/preferences - Get user preferences
router.get('/preferences', async (req, res) => {
  try {
    const result = await query(`
      SELECT * FROM user_preferences WHERE user_id = 1
    `);

    let preferences;
    if (result.rows.length === 0) {
      // Create default preferences if they don't exist
      const createResult = await query(`
        INSERT INTO user_preferences (user_id, autoplay, notifications, theme)
        VALUES (1, true, true, 'system')
        RETURNING *
      `);
      preferences = createResult.rows[0];
    } else {
      preferences = result.rows[0];
    }

    res.json({
      success: true,
      data: {
        autoplay: preferences.autoplay,
        notifications: preferences.notifications,
        theme: preferences.theme,
        createdAt: preferences.created_at,
        updatedAt: preferences.updated_at
      }
    });
  } catch (error) {
    console.error('Error fetching user preferences:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch preferences'
    });
  }
});

// PUT /api/users/preferences - Update user preferences
router.put('/preferences', validatePreferences, async (req, res) => {
  try {
    const { autoplay, notifications, theme } = req.body;
    const userId = 1; // Default user for now

    const result = await query(`
      INSERT INTO user_preferences (user_id, autoplay, notifications, theme)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id)
      DO UPDATE SET
        autoplay = COALESCE($2, user_preferences.autoplay),
        notifications = COALESCE($3, user_preferences.notifications),
        theme = COALESCE($4, user_preferences.theme),
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `, [userId, autoplay, notifications, theme]);

    const preferences = {
      autoplay: result.rows[0].autoplay,
      notifications: result.rows[0].notifications,
      theme: result.rows[0].theme,
      updatedAt: result.rows[0].updated_at
    };

    res.json({
      success: true,
      data: preferences,
      message: 'Preferences updated successfully'
    });
  } catch (error) {
    console.error('Error updating user preferences:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update preferences'
    });
  }
});

// GET /api/users/stats - Get user statistics
router.get('/stats', async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        (SELECT COUNT(*) FROM user_channels WHERE user_id = 1 AND is_subscribed = true) as subscribed_channels,
        (SELECT COUNT(*) FROM videos v 
         JOIN channels c ON v.channel_id = c.id 
         JOIN user_channels uc ON c.id = uc.channel_id 
         WHERE uc.user_id = 1 AND uc.is_subscribed = true) as total_videos,
        (SELECT COUNT(*) FROM playlists WHERE user_id = 1) as playlists,
        (SELECT MAX(created_at) FROM user_channels WHERE user_id = 1) as last_subscription_date
    `);

    const stats = {
      subscribedChannels: parseInt(result.rows[0].subscribed_channels || 0),
      totalVideos: parseInt(result.rows[0].total_videos || 0),
      playlists: parseInt(result.rows[0].playlists || 0),
      lastSubscriptionDate: result.rows[0].last_subscription_date
    };

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch user statistics'
    });
  }
});

// GET /api/users/subscriptions - Get user's subscribed channels
router.get('/subscriptions', async (req, res) => {
  try {
    const { includeVideos = 'false', limit = '25' } = req.query;

    let sqlQuery = `
      SELECT 
        c.*,
        uc.is_subscribed,
        uc.notifications_enabled,
        uc.created_at as subscription_date
      FROM channels c
      JOIN user_channels uc ON c.id = uc.channel_id
      WHERE uc.user_id = 1 AND uc.is_subscribed = true
      ORDER BY uc.created_at DESC
    `;

    if (limit !== 'all') {
      sqlQuery += ` LIMIT ${parseInt(limit)}`;
    }

    const result = await query(sqlQuery);

    const subscriptions = await Promise.all(result.rows.map(async (row) => {
      const subscription = {
        id: row.id,
        youtubeChannelId: row.youtube_channel_id,
        name: row.name,
        description: row.description,
        thumbnail: row.thumbnail_url,
        subscribers: row.subscriber_count,
        videoCount: row.video_count,
        isSubscribed: row.is_subscribed,
        notificationsEnabled: row.notifications_enabled,
        subscriptionDate: row.subscription_date,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      };

      // Include recent videos if requested
      if (includeVideos === 'true') {
        const videosResult = await query(`
          SELECT youtube_video_id, title, thumbnail_url, duration, view_count, published_at
          FROM videos 
          WHERE channel_id = $1 
          ORDER BY published_at DESC 
          LIMIT 3
        `, [row.id]);

        subscription.recentVideos = videosResult.rows.map(video => ({
          id: video.youtube_video_id,
          title: video.title,
          thumbnail: video.thumbnail_url,
          duration: video.duration,
          views: video.view_count,
          publishedAt: video.published_at
        }));
      }

      return subscription;
    }));

    res.json({
      success: true,
      data: subscriptions,
      count: subscriptions.length
    });
  } catch (error) {
    console.error('Error fetching user subscriptions:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch subscriptions'
    });
  }
});

// POST /api/users/export - Export user data
router.post('/export', async (req, res) => {
  try {
    const userId = 1; // Default user for now

    // Get user profile
    const userResult = await query(`
      SELECT u.*, up.* FROM users u
      LEFT JOIN user_preferences up ON u.id = up.user_id
      WHERE u.id = $1
    `, [userId]);

    // Get subscribed channels
    const channelsResult = await query(`
      SELECT c.*, uc.is_subscribed, uc.notifications_enabled, uc.created_at as subscription_date
      FROM channels c
      JOIN user_channels uc ON c.id = uc.channel_id
      WHERE uc.user_id = $1
    `, [userId]);

    // Get playlists
    const playlistsResult = await query(`
      SELECT * FROM playlists WHERE user_id = $1
    `, [userId]);

    const exportData = {
      exportDate: new Date().toISOString(),
      user: userResult.rows[0] || null,
      channels: channelsResult.rows,
      playlists: playlistsResult.rows,
      stats: {
        totalChannels: channelsResult.rows.length,
        totalPlaylists: playlistsResult.rows.length,
        subscribedChannels: channelsResult.rows.filter(c => c.is_subscribed).length
      }
    };

    res.json({
      success: true,
      data: exportData,
      message: 'User data exported successfully'
    });
  } catch (error) {
    console.error('Error exporting user data:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to export user data'
    });
  }
});

// DELETE /api/users/account - Delete user account (for future use)
router.delete('/account', async (req, res) => {
  try {
    // This is a placeholder for account deletion
    // In a real app, you'd want additional confirmation and security checks
    
    res.json({
      success: false,
      error: 'Account deletion not implemented yet. This feature will be available after authentication is added.'
    });
  } catch (error) {
    console.error('Error deleting user account:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete account'
    });
  }
});

// PUT /api/users/subscription/:channelId - Update subscription settings for a channel
router.put('/subscription/:channelId', async (req, res) => {
  try {
    const { channelId } = req.params;
    const { isSubscribed, notificationsEnabled } = req.body;
    const userId = 1; // Default user for now

    const result = await query(`
      UPDATE user_channels 
      SET 
        is_subscribed = COALESCE($1, is_subscribed),
        notifications_enabled = COALESCE($2, notifications_enabled),
        updated_at = CURRENT_TIMESTAMP
      WHERE user_id = $3 AND channel_id = $4
      RETURNING *
    `, [isSubscribed, notificationsEnabled, userId, channelId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Subscription not found'
      });
    }

    res.json({
      success: true,
      data: {
        channelId: parseInt(channelId),
        isSubscribed: result.rows[0].is_subscribed,
        notificationsEnabled: result.rows[0].notifications_enabled,
        updatedAt: result.rows[0].updated_at
      },
      message: 'Subscription settings updated successfully'
    });
  } catch (error) {
    console.error('Error updating subscription:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update subscription'
    });
  }
});

// GET /api/users/activity - Get user activity summary
router.get('/activity', async (req, res) => {
  try {
    const { days = '7' } = req.query;
    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - parseInt(days));

    const result = await query(`
      SELECT 
        DATE(uc.created_at) as date,
        COUNT(*) as channels_added
      FROM user_channels uc
      WHERE uc.user_id = 1 
        AND uc.created_at >= $1
      GROUP BY DATE(uc.created_at)
      ORDER BY date DESC
    `, [daysAgo]);

    // Get recent video additions
    const videosResult = await query(`
      SELECT 
        DATE(v.created_at) as date,
        COUNT(*) as videos_cached
      FROM videos v
      JOIN channels c ON v.channel_id = c.id
      JOIN user_channels uc ON c.id = uc.channel_id
      WHERE uc.user_id = 1 
        AND v.created_at >= $1
      GROUP BY DATE(v.created_at)
      ORDER BY date DESC
    `, [daysAgo]);

    const activity = {
      period: `${days} days`,
      channelActivity: result.rows,
      videoActivity: videosResult.rows,
      summary: {
        totalChannelsAdded: result.rows.reduce((sum, row) => sum + parseInt(row.channels_added), 0),
        totalVideosCached: videosResult.rows.reduce((sum, row) => sum + parseInt(row.videos_cached), 0)
      }
    };

    res.json({
      success: true,
      data: activity
    });
  } catch (error) {
    console.error('Error fetching user activity:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch user activity'
    });
  }
});

module.exports = router;