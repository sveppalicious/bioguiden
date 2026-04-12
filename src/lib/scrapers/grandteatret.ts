import { load } from 'cheerio';
import type { Cinema, Screening } from '../types.js';
import { copenhagenOffset } from '../utils.js';

const CINEMA: Cinema = {
	id: 'grandteatret',
	name: 'Grand Teatret',
	chain: 'Grand Teatret',
	address: 'Mikkel Bryggers Gade 8, 1460 København',
	url: 'https://grandteatret.dk'
};

export async function getShowtimes(): Promise<Screening[]> {
	console.log('Grand Teatret: Fetching showtimes...');

	const url = 'https://grandteatret.dk/wp-admin/admin-ajax.php?action=load_movies';
	const res = await fetch(url, {
		headers: { 'User-Agent': 'Bioguiden/1.0 (cinema showtime aggregator)' }
	});
	if (!res.ok) {
		console.error(`Grand Teatret: HTTP ${res.status}`);
		return [];
	}

	const html = await res.text();
	const $ = load(html);

	const screenings: Screening[] = [];
	const currentYear = new Date().getFullYear();

	$('.ticket').each((_i, el) => {
		const $el = $(el);
		const movieName = $el.attr('data-movie-name')?.trim();
		const dayStr = $el.attr('data-day')?.trim(); // format: "02-14-2026"
		const location = $el.attr('data-location')?.trim();
		const buyLink = $el.attr('data-buy-link')?.trim();
		const timeText = $el.text().trim(); // e.g. "18:30"

		if (!movieName || !dayStr || !timeText) return;

		// Parse date: "02-14-2026" -> parts
		const dateParts = dayStr.split('-');
		if (dateParts.length !== 3) return;
		const [month, day, year] = dateParts;

		// Parse time: "18:30"
		const timeParts = timeText.split(':');
		if (timeParts.length !== 2) return;

		const naive = new Date(`${year}-${month}-${day}T12:00:00Z`);
		const offset = copenhagenOffset(naive);
		const startTime = new Date(
			`${year}-${month}-${day}T${timeParts[0].padStart(2, '0')}:${timeParts[1].padStart(2, '0')}:00${offset}`
		);

		if (isNaN(startTime.getTime())) return;

		screenings.push({
			movieTitle: movieName,
			cinema: CINEMA,
			hall: location || undefined,
			startTime,
			bookingUrl: buyLink || undefined
		});
	});

	console.log(`Grand Teatret: Got ${screenings.length} screenings`);
	return screenings;
}
