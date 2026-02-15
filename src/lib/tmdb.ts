import type { Movie, Screening } from './types.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

import { env } from '$env/dynamic/private';

let warnedAboutKey = false;

function getApiKey(): string {
	const key = env.TMDB_API_KEY || '';
	if (!key && !warnedAboutKey) {
		console.warn('TMDB_API_KEY not set — movie metadata will be limited. Set it with: TMDB_API_KEY=your_key npm run dev');
		warnedAboutKey = true;
	}
	return key;
}

interface TMDBSearchResult {
	id: number;
	title: string;
	original_title: string;
	release_date: string;
	poster_path: string | null;
	backdrop_path: string | null;
	overview: string;
	genre_ids: number[];
	vote_average: number;
}

interface TMDBMovieDetails {
	id: number;
	title: string;
	original_title: string;
	release_date: string;
	poster_path: string | null;
	backdrop_path: string | null;
	overview: string;
	genres: { id: number; name: string }[];
	runtime: number;
	vote_average: number;
	imdb_id: string | null;
	videos?: {
		results: { type: string; site: string; key: string }[];
	};
}

const GENRE_MAP: Record<number, string> = {
	28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy',
	80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
	14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
	9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi', 10770: 'TV Movie',
	53: 'Thriller', 10752: 'War', 37: 'Western'
};

// Simple in-memory cache to avoid repeated API calls
const searchCache = new Map<string, TMDBMovieDetails | null>();

export async function searchMovie(title: string): Promise<TMDBMovieDetails | null> {
	const cacheKey = title.toLowerCase().trim();
	if (searchCache.has(cacheKey)) {
		return searchCache.get(cacheKey)!;
	}

	const apiKey = getApiKey();
	if (!apiKey) {
		searchCache.set(cacheKey, null);
		return null;
	}

	try {
		const searchUrl = `${TMDB_BASE}/search/movie?api_key=${apiKey}&query=${encodeURIComponent(title)}&language=en-US`;
		const searchRes = await fetch(searchUrl);
		if (!searchRes.ok) return null;

		const searchData = await searchRes.json();
		const results: TMDBSearchResult[] = searchData.results || [];
		if (results.length === 0) {
			searchCache.set(cacheKey, null);
			return null;
		}

		// Get the first (most relevant) result's full details
		const movieId = results[0].id;
		const detailUrl = `${TMDB_BASE}/movie/${movieId}?api_key=${apiKey}&language=en-US&append_to_response=videos`;
		const detailRes = await fetch(detailUrl);
		if (!detailRes.ok) {
			searchCache.set(cacheKey, null);
			return null;
		}

		const details: TMDBMovieDetails = await detailRes.json();
		searchCache.set(cacheKey, details);
		return details;
	} catch (err) {
		console.error(`TMDB search failed for "${title}":`, err);
		searchCache.set(cacheKey, null);
		return null;
	}
}

export async function enrichMovies(screeningsByTitle: Map<string, Screening[]>): Promise<Movie[]> {
	const movies: Movie[] = [];

	// Process in batches to avoid rate limiting
	const titles = Array.from(screeningsByTitle.keys());
	const batchSize = 5;

	for (let i = 0; i < titles.length; i += batchSize) {
		const batch = titles.slice(i, i + batchSize);
		const results = await Promise.all(
			batch.map(async (title) => {
				const screenings = screeningsByTitle.get(title)!;
				const tmdb = await searchMovie(title);

				const movie: Movie = {
					title: tmdb?.title || title,
					originalTitle: tmdb?.original_title,
					year: tmdb?.release_date ? parseInt(tmdb.release_date.slice(0, 4)) : undefined,
					posterUrl: tmdb?.poster_path
						? `${TMDB_IMAGE_BASE}/w500${tmdb.poster_path}`
						: undefined,
					backdropUrl: tmdb?.backdrop_path
						? `${TMDB_IMAGE_BASE}/w1280${tmdb.backdrop_path}`
						: undefined,
					synopsis: tmdb?.overview || undefined,
					genres: tmdb?.genres?.map((g) => g.name) || [],
					runtime: tmdb?.runtime || undefined,
					tmdbRating: tmdb?.vote_average || undefined,
					tmdbId: tmdb?.id || undefined,
					imdbId: tmdb?.imdb_id || undefined,
					trailerUrl: getTrailerUrl(tmdb),
					screenings
				};

				return movie;
			})
		);

		movies.push(...results);
	}

	// Sort by number of screenings (most shown first)
	movies.sort((a, b) => b.screenings.length - a.screenings.length);

	return movies;
}

function getTrailerUrl(details: TMDBMovieDetails | null): string | undefined {
	if (!details?.videos?.results) return undefined;

	const trailer = details.videos.results.find(
		(v) => v.type === 'Trailer' && v.site === 'YouTube'
	);

	if (trailer) {
		return `https://www.youtube.com/watch?v=${trailer.key}`;
	}
	return undefined;
}
