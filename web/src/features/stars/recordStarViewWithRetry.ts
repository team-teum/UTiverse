const RETRY_DELAY = 1000;

/** A retry must submit the same post, visit, and session as the first request. */
export async function recordStarViewWithRetry(
	record: () => Promise<number>,
	stillReading: () => boolean,
): Promise<number | null> {
	try {
		return await record();
	} catch {
		await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY));
		return stillReading() ? record() : null;
	}
}
