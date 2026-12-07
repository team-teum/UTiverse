import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	blendRotation,
	facePair,
	facePoint,
	NO_ROTATION,
	projectPoint,
	rotateBy,
	spherePoint,
} from "./globeProjection.ts";

function assertClose(actual: number, expected: number) {
	assert.ok(
		Math.abs(actual - expected) < 5e-11,
		`Expected ${actual} ≈ ${expected}`,
	);
}

describe("globe projection", () => {
	it("places each neighbor on the unit sphere", () => {
		for (let index = 0; index < 10; index += 1) {
			const { x, y, z } = spherePoint(index, 10);
			assertClose(Math.hypot(x, y, z), 1);
		}
	});

	it("centers any viewer's existing slot on the visible hemisphere", () => {
		for (let i = 0; i < 29; i++) {
			const slot = spherePoint(i, 29);
			const p = projectPoint(slot, facePoint(slot));
			assertClose(p.x, 0);
			assertClose(p.y, 0);
			assertClose(p.depth, -1);
		}
	});

	it("recenters from the current view, including a fully hidden star", () => {
		const point = spherePoint(9, 29);
		const initial = facePoint(point);
		const turned = rotateBy(initial, Math.PI, 0);
		assertClose(projectPoint(point, turned).depth, 1);
		for (const current of [turned, rotateBy(initial, 1.7, -0.8)]) {
			const centered = projectPoint(point, facePoint(point, current));
			assertClose(centered.x, 0);
			assertClose(centered.y, 0);
			assertClose(centered.depth, -1);
		}
	});

	it("frames two stars evenly and keeps the viewer centered for opposite pairs", () => {
		const mine = { x: 0, y: 0, z: -1 };
		const neighbor = { x: 1, y: 0, z: 0 };
		const pair = facePair(mine, neighbor);
		assertClose(projectPoint(mine, pair).depth, -Math.SQRT1_2);
		assertClose(projectPoint(neighbor, pair).depth, -Math.SQRT1_2);
		const opposite = { x: 0, y: 0, z: 1 };
		assertClose(projectPoint(mine, facePair(mine, opposite)).depth, -1);
	});

	it("takes the short turn without changing an already centered roll", () => {
		const from = { x: 0, y: 0, z: -1 };
		const to = { x: 0, y: 0, z: 1 };
		const rolled = { w: Math.SQRT1_2, x: 0, y: 0, z: Math.SQRT1_2 };
		const framed = facePair(from, to, rolled);
		assertClose(framed.w, rolled.w);
		assertClose(framed.z, rolled.z);

		const halfTurn = rotateBy(NO_ROTATION, (3 * Math.PI) / 2, 0);
		const halfway = blendRotation(NO_ROTATION, halfTurn, 0.5);
		const shortPath = rotateBy(NO_ROTATION, -Math.PI / 4, 0);
		assertClose(halfway.w, shortPath.w);
		assertClose(halfway.y, shortPath.y);
	});

	it("moves near stars farther from the center than equally offset rear stars when zooming in", () => {
		const near = { x: 0.8, y: 0, z: -0.6 };
		const far = { ...near, z: 0.6 };
		const nearBase = projectPoint(near, NO_ROTATION);
		const farBase = projectPoint(far, NO_ROTATION);
		const nearClose = projectPoint(near, NO_ROTATION, 1.3);
		const farClose = projectPoint(far, NO_ROTATION, 1.3);
		assert.ok(farClose.x > farBase.x);
		assert.ok(nearClose.x / nearBase.x > farClose.x / farBase.x);
		assertClose(nearClose.depth, nearBase.depth);
		assertClose(farClose.depth, farBase.depth);
	});

	it("swaps a star's depth on a half turn and restores it on a full turn", () => {
		const point = spherePoint(2, 10);
		const initial = projectPoint(point, NO_ROTATION);
		const half = rotateBy(NO_ROTATION, Math.PI, 0);
		assertClose(projectPoint(point, half).depth, -initial.depth);

		const full = projectPoint(point, rotateBy(half, Math.PI, 0));
		assertClose(full.x, initial.x);
		assertClose(full.y, initial.y);
		assertClose(full.depth, initial.depth);
	});
});
