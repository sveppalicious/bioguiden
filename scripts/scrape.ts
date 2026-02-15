import { getAllShowtimes } from '../src/lib/scrapers/index.js';
import type { Movie, Screening } from '../src/lib/types.js';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
if (!TMDB_API_KEY) {
	console.warn('TMDB_API_KEY not set — movie metadata will be limited');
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

const searchCache = new Map<string, TMDBMovieDetails | null>();

async function searchMovie(title: string): Promise<TMDBMovieDetails | null> {
	const cacheKey = title.toLowerCase().trim();
	if (searchCache.has(cacheKey)) return searchCache.get(cacheKey)!;
	if (!TMDB_API_KEY) { searchCache.set(cacheKey, null); return null; }

	try {
		const searchUrl = `${TMDB_BASE}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(title)}&language=en-US`;
		const searchRes = await fetch(searchUrl);
		if (!searchRes.ok) return null;

		const searchData = await searchRes.json();
		const results = searchData.results || [];
		if (results.length === 0) { searchCache.set(cacheKey, null); return null; }

		const movieId = results[0].id;
		const detailUrl = `${TMDB_BASE}/movie/${movieId}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos`;
		const detailRes = await fetch(detailUrl);
		if (!detailRes.ok) { searchCache.set(cacheKey, null); return null; }

		const details: TMDBMovieDetails = await detailRes.json();
		searchCache.set(cacheKey, details);
		return details;
	} catch (err) {
		console.error(`TMDB search failed for "${title}":`, err);
		searchCache.set(cacheKey, null);
		return null;
	}
}

function getTrailerUrl(details: TMDBMovieDetails | null): string | undefined {
	if (!details?.videos?.results) return undefined;
	const trailer = details.videos.results.find(v => v.type === 'Trailer' && v.site === 'YouTube');
	return trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : undefined;
}

function normalizeTitle(title: string): string {
	return title.trim().replace(/\s+/g, ' ').replace(/[:\-,]/g, '').toLowerCase();
}

async function main() {
	console.log('Scraping all showtimes...');
	const screenings = await getAllShowtimes();
	console.log(`Got ${screenings.length} total screenings`);

	// Deduplicate by normalized title
	const titleMap = new Map<string, string>();
	const screeningsByTitle = new Map<string, Screening[]>();
	const cinemaSet = new Set<string>();

	for (const screening of screenings) {
		const normalized = normalizeTitle(screening.movieTitle);

		if (!titleMap.has(normalized) || screening.movieTitle.length > titleMap.get(normalized)!.length) {
			const oldTitle = titleMap.get(normalized);
			const newTitle = screening.movieTitle;
			titleMap.set(normalized, newTitle);

			if (oldTitle && oldTitle !== newTitle && screeningsByTitle.has(oldTitle)) {
				const existing = screeningsByTitle.get(oldTitle)!;
				screeningsByTitle.delete(oldTitle);
				if (!screeningsByTitle.has(newTitle)) screeningsByTitle.set(newTitle, []);
				screeningsByTitle.get(newTitle)!.push(...existing);
			}
		}

		const canonicalTitle = titleMap.get(normalized)!;
		if (!screeningsByTitle.has(canonicalTitle)) {
			screeningsByTitle.set(canonicalTitle, []);
		}
		screeningsByTitle.get(canonicalTitle)!.push(screening);
		cinemaSet.add(screening.cinema.name);
	}

	// Enrich with TMDB
	console.log(`Enriching ${screeningsByTitle.size} movies with TMDB data...`);
	const movies: Movie[] = [];
	const titles = Array.from(screeningsByTitle.keys());
	const batchSize = 5;

	for (let i = 0; i < titles.length; i += batchSize) {
		const batch = titles.slice(i, i + batchSize);
		const results = await Promise.all(
			batch.map(async (title) => {
				const scs = screeningsByTitle.get(title)!;
				const tmdb = await searchMovie(title);
				const movie: Movie = {
					title: tmdb?.title || title,
					originalTitle: tmdb?.original_title,
					year: tmdb?.release_date ? parseInt(tmdb.release_date.slice(0, 4)) : undefined,
					posterUrl: tmdb?.poster_path ? `${TMDB_IMAGE_BASE}/w500${tmdb.poster_path}` : undefined,
					backdropUrl: tmdb?.backdrop_path ? `${TMDB_IMAGE_BASE}/w1280${tmdb.backdrop_path}` : undefined,
					synopsis: tmdb?.overview || undefined,
					genres: tmdb?.genres?.map(g => g.name) || [],
					runtime: tmdb?.runtime || undefined,
					tmdbRating: tmdb?.vote_average || undefined,
					tmdbId: tmdb?.id || undefined,
					imdbId: tmdb?.imdb_id || undefined,
					trailerUrl: getTrailerUrl(tmdb),
					screenings: scs.map(s => ({
						...s,
						startTime: new Date(s.startTime).toISOString() as any
					}))
				};
				return movie;
			})
		);
		movies.push(...results);
	}

	movies.sort((a, b) => b.screenings.length - a.screenings.length);
	const cinemas = Array.from(cinemaSet).sort();

	const output = { movies, cinemas, generatedAt: new Date().toISOString() };

	const __dirname = dirname(fileURLToPath(import.meta.url));
	const outPath = join(__dirname, '..', 'src', 'lib', 'data', 'movies.json');
	mkdirSync(dirname(outPath), { recursive: true });
	writeFileSync(outPath, JSON.stringify(output));

	console.log(`Wrote ${movies.length} movies to ${outPath}`);
}

main().catch(err => {
	console.error('Scrape failed:', err);
	process.exit(1);
});
