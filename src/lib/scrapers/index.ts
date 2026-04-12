import type { Screening } from '../types.js';
import { getShowtimes as getNFBioShowtimes } from './nfbio.js';
import { getShowtimes as getEbilletShowtimes } from './ebillet.js';
import { getShowtimes as getVueShowtimes } from './vue.js';

export async function getAllShowtimes(): Promise<Screening[]> {
	const results = await Promise.allSettled([
		getNFBioShowtimes(),
		getEbilletShowtimes(),
		getVueShowtimes()
	]);

	const allScreenings: Screening[] = [];

	for (const result of results) {
		if (result.status === 'fulfilled') {
			allScreenings.push(...result.value);
		} else {
			console.error('Scraper failed:', result.reason);
		}
	}

	return allScreenings;
}
