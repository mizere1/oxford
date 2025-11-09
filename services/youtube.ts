import type { YoutubeVideo } from '../types';

const YOUTUBE_API_URL = 'https://www.googleapis.com/youtube/v3/search';

export const searchYouTubeVideos = async (query: string): Promise<YoutubeVideo[]> => {
    const apiKey = process.env.YOUTUBE_API_KEY;

    if (!apiKey) {
        console.warn('YouTube API key is not configured. Skipping video search.');
        return [];
    }

    const params = new URLSearchParams({
        part: 'snippet',
        q: `${query} tutorial`,
        type: 'video',
        maxResults: '4',
        key: apiKey,
    });

    try {
        const response = await fetch(`${YOUTUBE_API_URL}?${params.toString()}`);
        if (!response.ok) {
            const errorData = await response.json();
            console.error('YouTube API error:', response.statusText, errorData);
            return [];
        }
        const data = await response.json();
        
        if (data.items) {
            return data.items
                .filter((item: any) => item.id && item.id.videoId)
                .map((item: any): YoutubeVideo => ({
                    id: item.id.videoId,
                    title: item.snippet.title,
                    thumbnail: item.snippet.thumbnails.medium.url,
                }));
        }
        return [];
    } catch (error) {
        console.error('Failed to fetch from YouTube API:', error);
        return [];
    }
};
