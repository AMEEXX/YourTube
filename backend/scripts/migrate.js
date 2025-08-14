const fs = require('fs').promises;
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config();

// Database connection
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'yourtube_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

// Migration functions
async function runMigrations() {
  console.log('🚀 Starting database migration...\n');

  try {
    // Test connection
    await pool.query('SELECT NOW()');
    console.log('✅ Database connection successful');

    // Read and execute schema file
    const schemaPath = path.join(__dirname, '..', 'schema.sql');
    const schemaContent = await fs.readFile(schemaPath, 'utf8');
    
    console.log('📝 Executing database schema...');
    await pool.query(schemaContent);
    console.log('✅ Database schema created successfully');

    // Insert sample data
    await insertSampleData();

    console.log('\n🎉 Migration completed successfully!');
    console.log('📊 Database is ready for use');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    if (error.detail) {
      console.error('Details:', error.detail);
    }
    process.exit(1);
  } finally {
    await pool.end();
  }
}

async function insertSampleData() {
  console.log('📦 Inserting sample data...');

  try {
    // Check if demo user already exists
    const userCheck = await pool.query('SELECT id FROM users WHERE email = $1', ['demo@yourtube.com']);
    
    if (userCheck.rows.length === 0) {
      // Insert demo user
      await pool.query(`
        INSERT INTO users (name, email) VALUES ('Demo User', 'demo@yourtube.com')
      `);
      console.log('✅ Demo user created');
    } else {
      console.log('ℹ️ Demo user already exists');
    }

    // Insert sample channels
    const sampleChannels = [
      {
        youtube_id: 'UC_mock_tech_academy',
        name: 'Tech Academy',
        description: 'Learn programming and web development with comprehensive tutorials covering React, JavaScript, Node.js and more.',
        subscribers: '2.1M subscribers',
        video_count: 156
      },
      {
        youtube_id: 'UC_mock_code_masters',
        name: 'Code Masters',
        description: 'Advanced programming concepts, best practices, and cutting-edge development techniques.',
        subscribers: '3.2M subscribers',
        video_count: 234
      },
      {
        youtube_id: 'UC_mock_web_dev_pro',
        name: 'Web Dev Pro',
        description: 'Professional web development tutorials focusing on modern frameworks and tools.',
        subscribers: '1.8M subscribers',
        video_count: 189
      },
      {
        youtube_id: 'UC_mock_design_studio',
        name: 'Design Studio',
        description: 'UI/UX design tutorials, CSS animations, and modern design principles.',
        subscribers: '950K subscribers',
        video_count: 67
      }
    ];

    for (const channel of sampleChannels) {
      const existingChannel = await pool.query(
        'SELECT id FROM channels WHERE youtube_channel_id = $1', 
        [channel.youtube_id]
      );

      if (existingChannel.rows.length === 0) {
        // Insert channel
        const channelResult = await pool.query(`
          INSERT INTO channels (youtube_channel_id, name, description, subscriber_count, video_count)
          VALUES ($1, $2, $3, $4, $5)
          RETURNING id
        `, [channel.youtube_id, channel.name, channel.description, channel.subscribers, channel.video_count]);

        // Subscribe demo user to this channel
        await pool.query(`
          INSERT INTO user_channels (user_id, channel_id, is_subscribed, notifications_enabled)
          VALUES (1, $1, true, true)
        `, [channelResult.rows[0].id]);

        console.log(`✅ Sample channel added: ${channel.name}`);
      }
    }

    // Insert sample videos
    const sampleVideos = [
      {
        youtube_id: 'mock_video_1',
        title: 'Complete React Tutorial for Beginners - Build a Full Project',
        description: 'Learn React from scratch with this comprehensive tutorial. We will build a complete project together.',
        duration: '45:30',
        view_count: '1.2M',
        like_count: 12000,
        comment_count: 1247,
        channel_youtube_id: 'UC_mock_tech_academy'
      },
      {
        youtube_id: 'mock_video_2',
        title: 'JavaScript ES6+ Features You Must Know in 2024',
        description: 'Discover the most important JavaScript ES6+ features that every developer should know.',
        duration: '28:15',
        view_count: '856K',
        like_count: 8500,
        comment_count: 892,
        channel_youtube_id: 'UC_mock_code_masters'
      },
      {
        youtube_id: 'mock_video_3',
        title: 'Advanced CSS Grid and Flexbox Layouts',
        description: 'Master CSS Grid and Flexbox to create professional layouts.',
        duration: '32:45',
        view_count: '432K',
        like_count: 4200,
        comment_count: 456,
        channel_youtube_id: 'UC_mock_web_dev_pro'
      },
      {
        youtube_id: 'mock_video_4',
        title: 'Node.js Backend Development Complete Course',
        description: 'Build professional backends with Node.js, Express, and MongoDB.',
        duration: '2:15:30',
        view_count: '2.1M',
        like_count: 21000,
        comment_count: 2156,
        channel_youtube_id: 'UC_mock_tech_academy'
      },
      {
        youtube_id: 'mock_video_5',
        title: 'UI/UX Design Principles for Developers',
        description: 'Learn essential design principles that every developer should understand.',
        duration: '38:12',
        view_count: '345K',
        like_count: 3400,
        comment_count: 289,
        channel_youtube_id: 'UC_mock_design_studio'
      }
    ];

    for (const video of sampleVideos) {
      const existingVideo = await pool.query(
        'SELECT id FROM videos WHERE youtube_video_id = $1', 
        [video.youtube_id]
      );

      if (existingVideo.rows.length === 0) {
        // Get channel ID
        const channelResult = await pool.query(
          'SELECT id FROM channels WHERE youtube_channel_id = $1',
          [video.channel_youtube_id]
        );

        if (channelResult.rows.length > 0) {
          const publishedDate = new Date();
          publishedDate.setDate(publishedDate.getDate() - Math.floor(Math.random() * 30)); // Random date within last 30 days

          await pool.query(`
            INSERT INTO videos (
              youtube_video_id, channel_id, title, description, duration,
              view_count, like_count, comment_count, published_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          `, [
            video.youtube_id,
            channelResult.rows[0].id,
            video.title,
            video.description,
            video.duration,
            video.view_count,
            video.like_count,
            video.comment_count,
            publishedDate
          ]);

          console.log(`✅ Sample video added: ${video.title}`);
        }
      }
    }

    // Insert sample playlist
    const samplePlaylist = {
      youtube_id: 'mock_playlist_1',
      name: 'Web Development Fundamentals',
      description: 'Essential videos for learning web development from scratch',
      is_public: true
    };

    const existingPlaylist = await pool.query(
      'SELECT id FROM playlists WHERE youtube_playlist_id = $1',
      [samplePlaylist.youtube_id]
    );

    if (existingPlaylist.rows.length === 0) {
      const playlistResult = await pool.query(`
        INSERT INTO playlists (youtube_playlist_id, user_id, name, description, video_count, is_public)
        VALUES ($1, 1, $2, $3, 3, $4)
        RETURNING id
      `, [samplePlaylist.youtube_id, samplePlaylist.name, samplePlaylist.description, samplePlaylist.is_public]);

      // Add videos to playlist
      const playlistVideos = ['mock_video_1', 'mock_video_2', 'mock_video_3'];
      for (let i = 0; i < playlistVideos.length; i++) {
        const videoResult = await pool.query(
          'SELECT id FROM videos WHERE youtube_video_id = $1',
          [playlistVideos[i]]
        );

        if (videoResult.rows.length > 0) {
          await pool.query(`
            INSERT INTO playlist_videos (playlist_id, video_id, position)
            VALUES ($1, $2, $3)
          `, [playlistResult.rows[0].id, videoResult.rows[0].id, i + 1]);
        }
      }

      console.log(`✅ Sample playlist created: ${samplePlaylist.name}`);
    }

    console.log('✅ Sample data insertion completed');

  } catch (error) {
    console.error('❌ Error inserting sample data:', error);
    throw error;
  }
}

// Reset database function
async function resetDatabase() {
  console.log('🔄 Resetting database...\n');

  try {
    // Drop all tables
    await pool.query(`
      DROP TABLE IF EXISTS playlist_videos CASCADE;
      DROP TABLE IF EXISTS playlists CASCADE;
      DROP TABLE IF EXISTS videos CASCADE;
      DROP TABLE IF EXISTS user_channels CASCADE;
      DROP TABLE IF EXISTS channels CASCADE;
      DROP TABLE IF EXISTS user_preferences CASCADE;
      DROP TABLE IF EXISTS users CASCADE;
    `);

    console.log('✅ All tables dropped');

    // Run migrations again
    await runMigrations();

  } catch (error) {
    console.error('❌ Reset failed:', error.message);
    process.exit(1);
  }
}

// Check database status
async function checkStatus() {
  console.log('🔍 Checking database status...\n');

  try {
    const tables = ['users', 'channels', 'videos', 'playlists', 'user_channels', 'user_preferences'];
    
    for (const table of tables) {
      const result = await pool.query(`
        SELECT COUNT(*) as count 
        FROM information_schema.tables 
        WHERE table_name = $1
      `, [table]);

      const exists = parseInt(result.rows[0].count) > 0;
      
      if (exists) {
        const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table}`);
        const recordCount = countResult.rows[0].count;
        console.log(`✅ ${table}: ${recordCount} records`);
      } else {
        console.log(`❌ ${table}: table does not exist`);
      }
    }

    console.log('\n📊 Database status check completed');

  } catch (error) {
    console.error('❌ Status check failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Main execution
const command = process.argv[2];

switch (command) {
  case 'migrate':
    runMigrations();
    break;
  case 'reset':
    resetDatabase();
    break;
  case 'status':
    checkStatus();
    break;
  default:
    console.log(`
🗄️  YourTube Database Migration Tool

Usage:
  node scripts/migrate.js <command>

Commands:
  migrate    Run database migrations and insert sample data
  reset      Drop all tables and recreate with sample data
  status     Check current database status

Examples:
  npm run migrate
  node scripts/migrate.js reset
  node scripts/migrate.js status

Make sure your .env file is configured with correct database credentials.
    `);
    break;
}

module.exports = {
  runMigrations,
  resetDatabase,
  checkStatus
};