// Schedule from the stored timestamp instead of adding the database round trip
// to every interval. A competing worker or admin delivery resets this deadline.
export function startClock(match, interval) {
	let timer, active, stopped = false;
	async function run() {
		let delay = 500;
		try {
			const last = await match.advance(interval);
			delay = Math.max(20, new Date(last.at).getTime() + interval - Date.now());
		} catch (error) {
			console.error('Clock retry:', error.message);
		}
		if (!stopped) timer = setTimeout(loop, delay);
	}
	function loop() { active = run(); }
	loop();
	return async () => {
		stopped = true;
		clearTimeout(timer);
		await active;
	};
}
