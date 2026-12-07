import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NO_ROTATION, projectPoint, rotateBy } from "./globeProjection.ts";
import { linkDots, seedOf, trailDepthOpacity } from "./linkStrand.ts";

const mine = { x: 0, y: 0, z: -1 };
const neighbor = { x: 0.8, y: 0.6, z: 0 };
const seed = seedOf("friend");

describe("globe link strand", () => {
	it("curves along the sphere between the two stars and keeps a stable direction", () => {
		const dots = linkDots(mine, neighbor, seed);
		assert.ok(dots.length > 10 && dots.length <= 42);
		assert.ok(dots[0].point.z < -0.99);
		assert.ok((dots.at(-1)?.point.x ?? 0) > 0.79);
		for (const [index, { point, progress }] of dots.entries()) {
			assert.ok(Math.abs(Math.hypot(point.x, point.y, point.z) - 1) < 1e-9);
			assert.ok(progress > (dots[index - 1]?.progress ?? 0) && progress < 1);
		}
		assert.deepEqual(dots, linkDots(mine, neighbor, seed));
		assert.notDeepEqual(
			dots,
			linkDots(mine, neighbor, seedOf("another friend")),
		);
	});

	it("fades before the rim, then hides the rear section as the same trail rotates", () => {
		const dots = linkDots(mine, neighbor, seed);
		const light = (rotation: typeof NO_ROTATION) =>
			dots.map(({ point }) =>
				trailDepthOpacity(projectPoint(point, rotation).depth),
			);
		const front = light(NO_ROTATION);
		assert.equal(front[0], 1);
		const rimLight = front.at(-1) ?? 0;
		assert.ok(rimLight > 0 && rimLight < 0.1);
		const turning = light(rotateBy(NO_ROTATION, -Math.PI / 4, 0));
		assert.ok(turning[0] > 0);
		assert.equal(turning.at(-1), 0);
		assert.ok(
			light(rotateBy(NO_ROTATION, Math.PI, 0)).every((value) => value === 0),
		);
	});

	it("draws a finite partial trail for opposite stars and none for a self-link", () => {
		const opposite = linkDots(mine, { x: 0, y: 0, z: 1 }, seed);
		assert.ok(opposite.length > 10 && opposite.length <= 42);
		assert.ok(
			opposite.every(
				({ point }) =>
					Math.abs(Math.hypot(point.x, point.y, point.z) - 1) < 1e-9,
			),
		);
		assert.ok(opposite.some(({ point }) => trailDepthOpacity(point.z) > 0));
		assert.ok(opposite.some(({ point }) => trailDepthOpacity(point.z) === 0));
		assert.deepEqual(linkDots(mine, mine, seed), []);
	});
});
