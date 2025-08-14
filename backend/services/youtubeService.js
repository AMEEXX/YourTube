const axios = require('axios');
require('dotenv').config();

class YouTubeService {
  constructor() {
    this.apiKey = process.env.YOUTUBE_API_KEY;
    this.baseURL = 'https://www.googleapis.com/youtube/v3';
    
    if (!this.apiKey || this.apiKey === 'your_youtube_api_key_here') {
      console.warn('⚠️ YouTube API key not configured. Using mock data.');
      this.useMockData = true;
    } else {
      this.useMockData = false;
    }
  }

  // Make API request to YouTube
  async makeRequest(endpoint, params = {}) {
    if (this.useMockData) {
      return this.getMockData(endpoint, params);
    }

    try {
      const response = await axios.get(`${this.baseURL}/${endpoint}`, {
        params: {
          key: this.apiKey,
          ...params
        }
      });
      return response.data;
    } catch (error) {
      console.error('YouTube API Error:', error.response?.data || error.message);
      throw new Error(`YouTube API request failed: ${error.message}`);
    }
  }

  // Parse ISO 8601 duration to readable format
  parseDuration(duration) {
    const match = duration.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
    if (!match) return '0:00';

    const hours = parseInt(match[1]?.replace('H', '') || '0');
    const minutes = parseInt(match[2]?.replace('M', '') || '0');
    const seconds = parseInt(match[3]?.replace('S', '') || '0');

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  // Format view count
  formatViewCount(count) {
    const num = parseInt(count);
    if (num >= 1000000) {
      return `${(num / 1000000).toFixed(1)}M`;
    } else if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}K`;
    }
    return num.toString();
  }

  // Format time ago
  formatTimeAgo(dateString) {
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

  // Get channel details by channel ID
  async getChannelDetails(channelIds) {
    const response = await this.makeRequest('channels', {
      part: 'snippet,statistics',
      id: Array.isArray(channelIds) ? channelIds.join(',') : channelIds,
      maxResults: 50
    });

    return response.items?.map(channel => ({
      id: channel.id,
      name: channel.snippet.title,
      description: channel.snippet.description,
      thumbnail: channel.snippet.thumbnails?.high?.url || channel.snippet.thumbnails?.medium?.url,
      subscribers: this.formatViewCount(channel.statistics?.subscriberCount || '0'),
      videoCount: parseInt(channel.statistics?.videoCount || '0'),
      customUrl: channel.snippet?.customUrl || null,
      publishedAt: channel.snippet?.publishedAt
    })) || [];
  }

  // Search for channels
  async searchChannels(query, maxResults = 25) {
    const response = await this.makeRequest('search', {
      part: 'snippet',
      q: query,
      type: 'channel',
      maxResults,
      order: 'relevance'
    });

    const channelIds = response.items?.map(item => item.id.channelId).filter(Boolean) || [];
    
    if (channelIds.length === 0) return [];
    
    return await this.getChannelDetails(channelIds);
  }

  // Get video details by video IDs
  async getVideoDetails(videoIds) {
    const response = await this.makeRequest('videos', {
      part: 'snippet,statistics,contentDetails',
      id: Array.isArray(videoIds) ? videoIds.join(',') : videoIds,
      maxResults: 50
    });

    return response.items?.map(video => ({
      id: video.id,
      title: video.snippet.title,
      description: video.snippet.description,
      thumbnail: video.snippet.thumbnails?.high?.url || video.snippet.thumbnails?.medium?.url,
      channelId: video.snippet.channelId,
      channelTitle: video.snippet.channelTitle,
      publishedAt: video.snippet.publishedAt,
      duration: this.parseDuration(video.contentDetails?.duration || 'PT0S'),
      viewCount: this.formatViewCount(video.statistics?.viewCount || '0'),
      likeCount: parseInt(video.statistics?.likeCount || '0'),
      commentCount: parseInt(video.statistics?.commentCount || '0'),
      timestamp: this.formatTimeAgo(video.snippet.publishedAt)
    })) || [];
  }

  // Get videos from a specific channel
  async getChannelVideos(channelId, maxResults = 25, order = 'date') {
    const response = await this.makeRequest('search', {
      part: 'snippet',
      channelId: channelId,
      type: 'video',
      maxResults,
      order
    });

    const videoIds = response.items?.map(item => item.id.videoId).filter(Boolean) || [];
    
    if (videoIds.length === 0) return [];
    
    return await this.getVideoDetails(videoIds);
  }

  // Search for videos
  async searchVideos(query, maxResults = 25) {
    const response = await this.makeRequest('search', {
      part: 'snippet',
      q: query,
      type: 'video',
      maxResults,
      order: 'relevance'
    });

    const videoIds = response.items?.map(item => item.id.videoId).filter(Boolean) || [];
    
    if (videoIds.length === 0) return [];
    
    return await this.getVideoDetails(videoIds);
  }

  // Get playlist details
  async getPlaylistDetails(playlistIds) {
    const response = await this.makeRequest('playlists', {
      part: 'snippet,contentDetails',
      id: Array.isArray(playlistIds) ? playlistIds.join(',') : playlistIds,
      maxResults: 50
    });

    return response.items?.map(playlist => ({
      id: playlist.id,
      title: playlist.snippet.title,
      description: playlist.snippet.description,
      thumbnail: playlist.snippet.thumbnails?.high?.url || playlist.snippet.thumbnails?.medium?.url,
      channelId: playlist.snippet.channelId,
      channelTitle: playlist.snippet.channelTitle,
      itemCount: playlist.contentDetails?.itemCount || 0,
      publishedAt: playlist.snippet.publishedAt
    })) || [];
  }

  // Get videos from a playlist
  async getPlaylistVideos(playlistId, maxResults = 50) {
    const response = await this.makeRequest('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults
    });

    const videoIds = response.items?.map(item => item.contentDetails?.videoId).filter(Boolean) || [];
    
    if (videoIds.length === 0) return [];
    
    return await this.getVideoDetails(videoIds);
  }

  // Mock data for development
  getMockData(endpoint, params) {
    const mockData = {
      channels: {
        items: [
          {
            id: 'UC_mock_channel_1',
            snippet: {
              title: 'Tech Academy Mock',
              description: 'Mock programming tutorials channel',
              thumbnails: {
                high: { url: '/placeholder.svg' }
              },
              publishedAt: '2020-01-01T00:00:00Z'
            },
            statistics: {
              subscriberCount: '2100000',
              videoCount: '156'
            }
          }
        ]
      },
      search: {
        items: [
          {
            id: { channelId: 'UC_mock_channel_1', videoId: 'mock_video_1' },
            snippet: {
              title: 'Mock Search Result',
              description: 'Mock search description',
              channelTitle: 'Mock Channel',
              channelId: 'UC_mock_channel_1',
              publishedAt: '2024-01-01T00:00:00Z',
              thumbnails: {
                high: { url: '/placeholder.svg' }
              }
            }
          }
        ]
      },
      videos: {
        items: [
          {
            id: 'mock_video_1',
            snippet: {
              title: 'Mock Video Title',
              description: 'Mock video description',
              channelId: 'UC_mock_channel_1',
              channelTitle: 'Mock Channel',
              publishedAt: '2024-01-01T00:00:00Z',
              thumbnails: {
                high: { url: '/placeholder.svg' }
              }
            },
            statistics: {
              viewCount: '10000',
              likeCount: '100',
              commentCount: '10'
            },
            contentDetails: {
              duration: 'PT10M30S'
            }
          }
        ]
      }
    };

    return mockData[endpoint] || { items: [] };
  }
}

module.exports = new YouTubeService();