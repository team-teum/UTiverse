import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GlobeSky } from "../../api/types.ts";
import { queueNewTrail, takeNewTrails } from "./pendingTrails.ts";

const profiles = [
	{ id: "me", nickname: "나", latestStar: null },
	{ id: "neighbor", nickname: "이웃", latestStar: null },
	{ id: "other", nickname: "다른 별", latestStar: null },
];
function sky(viewerId: string | null, linkedIds: string[] = []): GlobeSky {
	return { viewerId, profiles, linkedIds };
}

describe("new trail reveals", () => {
	it("reveals a new connection once, only on its owner's globe", () => {
		const before = { viewerId: "me", linkedIds: [] };
		queueNewTrail(before, "me", "neighbor");
		queueNewTrail(before, "me", "neighbor");
		assert.deepEqual(takeNewTrails(sky("other", ["neighbor"])), []);
		assert.deepEqual(takeNewTrails(sky(null)), []);
		assert.deepEqual(takeNewTrails(sky("me", ["neighbor"])), [profiles[1]]);
		assert.deepEqual(takeNewTrails(sky("me", ["neighbor"])), []);
	});

	it("does not repeat existing trails or announce removed, self, or unconfirmed links", () => {
		queueNewTrail(sky("me", ["neighbor"]), "me", "neighbor");
		queueNewTrail(sky("me"), "me", "other");
		queueNewTrail(sky("me"), "me", "me");
		queueNewTrail(sky("other"), "me", "unknown");
		queueNewTrail(null, "me", "unknown");
		assert.deepEqual(
			takeNewTrails(sky("me", ["me", "neighbor", "unknown"])),
			[],
		);
		assert.deepEqual(takeNewTrails(sky("me", ["other"])), []);
	});
});
