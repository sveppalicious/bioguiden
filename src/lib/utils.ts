export function copenhagenOffset(d: Date): string {
	const utc = new Date(d.toLocaleString('en-US', { timeZone: 'UTC' }));
	const cph = new Date(d.toLocaleString('en-US', { timeZone: 'Europe/Copenhagen' }));
	const diffMin = (cph.getTime() - utc.getTime()) / 60000;
	const sign = diffMin >= 0 ? '+' : '-';
	const h = String(Math.floor(Math.abs(diffMin) / 60)).padStart(2, '0');
	const m = String(Math.abs(diffMin) % 60).padStart(2, '0');
	return `${sign}${h}:${m}`;
}

export function copenhagenDate(d: Date): string {
	return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' });
}

export function todayStr(): string {
	return copenhagenDate(new Date());
}

export function getDayOptions(): { label: string; value: string }[] {
	const options: { label: string; value: string }[] = [];
	const now = new Date();
	for (let i = 0; i < 5; i++) {
		const date = new Date(now);
		date.setDate(now.getDate() + i);
		const dateStr = copenhagenDate(date);
		let label: string;
		if (i === 0) label = 'Today';
		else if (i === 1) label = 'Tomorrow';
		else label = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
		options.push({ label, value: dateStr });
	}
	return options;
}

export function formatTime(iso: string): string {
	return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen' });
}

export function groupByCinema(screenings: any[]): Map<string, any[]> {
	const map = new Map<string, any[]>();
	for (const s of screenings) {
		const n = s.cinema.name;
		if (!map.has(n)) map.set(n, []);
		map.get(n)!.push(s);
	}
	for (const [, list] of map) {
		list.sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
	}
	return map;
}
