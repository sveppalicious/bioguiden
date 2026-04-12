import { load } from 'cheerio';
import type { Cinema, Screening } from '../types.js';
import { copenhagenOffset } from '../utils.js';

const BASE_URL = 'https://www.nfbio.dk';
const CITY = 'storkobenhavn';

// NFBio cinema ID to name mapping (from their select dropdowns)
const CINEMA_MAP: Record<string, { name: string; slug: string }> = {
	'932': { name: 'Taastrup', slug: 'taastrup' },
	'933': { name: 'Dagmar Teatret', slug: 'dagmar-teatret' },
	'934': { name: 'Falkoner Bio', slug: 'falkoner-bio' },
	'935': { name: 'Imperial', slug: 'imperial' },
	'936': { name: 'Lyngby Kinopalæet', slug: 'lyngby-kinopalaeet' },
	'939': { name: 'Palads', slug: 'palads' },
	'14321': { name: "Field's", slug: 'fields' },
	'17518': { name: 'Waves', slug: 'waves' },
	'105649': { name: 'Reservoir', slug: 'reservoir' }
};

function makeCinema(cinemaId: string): Cinema {
	const info = CINEMA_MAP[cinemaId] || { name: `NFBio #${cinemaId}`, slug: cinemaId };
	return {
		id: `nfbio-${cinemaId}`,
		name: info.name,
		chain: 'Nordisk Film Biografer',
		url: `${BASE_URL}/biografer/${info.slug}`
	};
}

interface NFBioMovie {
	nid: string;
	title: string;
	slug: string;
	duration?: number;
	cinemaIds: string[];
}

/**
 * Step 1: Fetch the main page and extract movie list from drupalSettings
 */
async function fetchMovieList(): Promise<NFBioMovie[]> {
	const url = `${BASE_URL}/?city=${CITY}`;
	const res = await fetch(url, {
		headers: { 'User-Agent': 'Bioguiden/1.0 (cinema showtime aggregator)' }
	});
	if (!res.ok) throw new Error(`Failed to fetch NFBio: ${res.status}`);

	const html = await res.text();
	const $ = load(html);

	// Extract drupalSettings JSON
	const settingsScript = $('script[data-drupal-selector="drupal-settings-json"]');
	if (!settingsScript.length) {
		console.error('No drupalSettings found on NFBio page');
		return [];
	}

	const settings = JSON.parse(settingsScript.text());
	const moviesCurrent = settings?.movie?.moviesCurrent;
	if (!moviesCurrent) {
		console.error('No moviesCurrent in drupalSettings');
		return [];
	}

	const movies: NFBioMovie[] = [];

	for (const [_key, movieData] of Object.entries(moviesCurrent)) {
		const movie = movieData as any;
		const values = movie['\x00*\x00values'];
		if (!values) continue;

		const title = values.title?.['x-default'];
		const nid = values.nid?.['x-default'];
		if (!title || !nid) continue;

		const duration = values.field_duration?.['x-default']?.[0]?.value;

		// Get cinema IDs from the cinemas object
		const cinemaIds = movie.cinemas ? Object.keys(movie.cinemas) : [];

		// Generate slug from the movie link pattern
		// The page has links like /film/wuthering-heights?city=storkobenhavn
		const slug = title
			.toLowerCase()
			.replace(/[æ]/g, 'ae')
			.replace(/[ø]/g, 'oe')
			.replace(/[å]/g, 'aa')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '');

		movies.push({
			nid,
			title,
			slug,
			duration: duration ? parseInt(duration) : undefined,
			cinemaIds
		});
	}

	// Also try to extract slugs from actual links on the page
	const slugMap = new Map<string, string>();
	$('a[href*="/film/"]').each((_i, el) => {
		const href = $(el).attr('href') || '';
		const match = href.match(/\/film\/([^/?]+)/);
		if (match) {
			// Try to match by parent movie teaser class
			const parent = $(el).closest('[class*="movie-teaser-"]');
			const classAttr = parent.attr('class') || '';
			const nidMatch = classAttr.match(/movie-teaser-(\d+)/);
			if (nidMatch) {
				slugMap.set(nidMatch[1], match[1]);
			}
		}
	});

	// Update slugs from actual links
	for (const movie of movies) {
		const realSlug = slugMap.get(movie.nid);
		if (realSlug) {
			movie.slug = realSlug;
		}
	}

	return movies;
}

/**
 * Step 2: Fetch movie detail AJAX endpoint for screening times
 */
async function fetchMovieScreenings(movie: NFBioMovie): Promise<Screening[]> {
	const url = `${BASE_URL}/film/${movie.slug}/ajax/full/ml-movie-details?city=${CITY}`;

	try {
		const res = await fetch(url, {
			headers: { 'User-Agent': 'Bioguiden/1.0 (cinema showtime aggregator)' }
		});
		if (!res.ok) return [];

		const ajaxResponse = await res.json();
		const screenings: Screening[] = [];

		for (const item of ajaxResponse) {
			if (item.command !== 'insert' || !item.data) continue;

			const html = item.data;
			if (!html.includes('screening/')) continue;

			const $ = load(html);

			// Find each cinema section
			$('[data-cinema-nid]').each((_i, cinemaEl) => {
				const cinemaId = $(cinemaEl).attr('data-cinema-nid') || '';
				const cinema = makeCinema(cinemaId);

				// Each cinema section has slides with date groups
				$(cinemaEl)
					.find('.slide__content')
					.each((_j, slideEl) => {
						const dateEl = $(slideEl).find('time[datetime]');
						const dateStr = dateEl.attr('datetime') || '';

						$(slideEl)
							.find('a.movies-screenings-button-link')
							.each((_k, linkEl) => {
								const bookingUrl = $(linkEl).attr('href') || '';
								const room = $(linkEl).find('.room').text().trim();
								const timeText = $(linkEl).find('.time').text().trim();
								const version = $(linkEl).find('.version').text().trim();

								if (!timeText || !dateStr) return;

								// Parse time (format: "18.30")
								const timeParts = timeText.split('.');
								if (timeParts.length !== 2) return;

								const hours = parseInt(timeParts[0]);
								const minutes = parseInt(timeParts[1]);
								if (isNaN(hours) || isNaN(minutes)) return;

								// Build full datetime with correct DST offset
								const naive = new Date(`${dateStr}T12:00:00Z`);
								const offset = copenhagenOffset(naive);
								const startTime = new Date(`${dateStr}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00${offset}`);

								// Parse version info for format and language
								const is3D = version.includes('3D');
								const isIMAX = version.toLowerCase().includes('imax') || version.includes('70MM');
								const language = version.includes('Eng. tale')
									? 'English'
									: version.includes('Da. tale')
										? 'Danish'
										: undefined;
								const subtitles = version.includes('Da. tekst')
									? 'Danish'
									: version.includes('Eng. tekst')
										? 'English'
										: undefined;

								screenings.push({
									movieTitle: movie.title,
									cinema,
									hall: room || undefined,
									startTime,
									bookingUrl: bookingUrl || undefined,
									is3D,
									isIMAX,
									language,
									subtitles
								});
							});
					});
			});
		}

		return screenings;
	} catch (err) {
		console.error(`Failed to fetch screenings for ${movie.title}:`, err);
		return [];
	}
}

/**
 * Main export: get all NFBio screenings for Copenhagen
 */
export async function getShowtimes(): Promise<Screening[]> {
	console.log('NFBio: Fetching movie list...');
	const movies = await fetchMovieList();
	console.log(`NFBio: Found ${movies.length} movies, fetching screenings...`);

	const allScreenings: Screening[] = [];

	// Fetch screenings in batches to avoid overwhelming the server
	const batchSize = 5;
	for (let i = 0; i < movies.length; i += batchSize) {
		const batch = movies.slice(i, i + batchSize);
		const results = await Promise.all(batch.map(fetchMovieScreenings));
		for (const screenings of results) {
			allScreenings.push(...screenings);
		}
	}

	console.log(`NFBio: Got ${allScreenings.length} total screenings`);
	return allScreenings;
}
