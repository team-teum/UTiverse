import assert from "node:assert/strict";
import { test } from "node:test";
import { recordStarViewWithRetry } from "./recordStarViewWithRetry.ts";

const offline = new Error("Connection lost");

test("returns the view total when the connection recovers", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let connected = false;
	const result = recordStarViewWithRetry(
		async () => {
			if (!connected) throw offline;
			return 1;
		},
		() => true,
	);
	await Promise.resolve();
	connected = true;
	t.mock.timers.runAll();
	assert.equal(await result, 1);
});

test("does not write another view after the reader leaves", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let reading = true;
	let total = 0;
	const result = recordStarViewWithRetry(
		async () => {
			if (reading) throw offline;
			return ++total;
		},
		() => reading,
	);
	await Promise.resolve();
	reading = false;
	t.mock.timers.runAll();
	assert.equal(await result, null);
	assert.equal(total, 0);
});

test("stops if the retry also fails", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let failures = 2;
	const result = assert.rejects(
		recordStarViewWithRetry(
			async () => {
				if (failures-- > 0) throw offline;
				return 1;
			},
			() => true,
		),
		offline,
	);
	await Promise.resolve();
	t.mock.timers.runAll();
	await result;
});
