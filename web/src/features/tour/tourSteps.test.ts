import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { layoutTour } from "./tourLayout.ts";
import {
	enterScreen,
	skipLumiChapter,
	TOUR_START,
	TOUR_STEPS,
	type TourState,
} from "./tourSteps.ts";

const at = (id: string): TourState => ({
	index: TOUR_STEPS.findIndex((step) => step.id === id),
});
const idOf = (state: TourState) => (state ? TOUR_STEPS[state.index].id : null);

describe("tutorial steps", () => {
	it("starts on the home step and moves to the star legend on Lumi's ship", () => {
		assert.equal(idOf(TOUR_START), "people");
		assert.deepEqual(enterScreen(TOUR_START, "lumiShip"), at("stars"));
	});

	it("waits on other screens instead of skipping ahead", () => {
		assert.deepEqual(enterScreen(TOUR_START, null), TOUR_START);
		assert.deepEqual(enterScreen(at("stars"), "universe"), at("stars"));
		assert.equal(enterScreen(null, "lumiShip"), null);
	});

	it("ends at home when the example ship is unavailable", () => {
		assert.deepEqual(skipLumiChapter(TOUR_START), at("peopleOnly"));
		assert.deepEqual(skipLumiChapter(at("stars")), at("stars"));
		assert.equal(skipLumiChapter(null), null);
	});

	it("finishes from the star legend or the home-only step", () => {
		assert.equal(TOUR_STEPS[at("stars")?.index ?? -1].action, "finish");
		assert.equal(TOUR_STEPS[at("peopleOnly")?.index ?? -1].action, "finish");
	});
});

describe("tutorial v2 layout", () => {
	const box = { width: 402, height: 874 };

	it("puts the bubble below a target in the upper half and points the glove at its edge", () => {
		const target = { x: 300, y: 20, width: 40, height: 40 };
		const layout = layoutTour(box, target, 90);
		assert.ok(layout.bubble.y > target.y + target.height);
		assert.ok(layout.pointer);
		// 손끝은 대상 아래 테두리 바로 앞에 멈춘다.
		const bottom = target.y + target.height;
		assert.ok(
			layout.pointer.tip.y > bottom && layout.pointer.tip.y < bottom + 8,
		);
		assert.ok(layout.pointer.tip.x >= target.x - 8);
	});

	it("puts the bubble above a target in the lower half and keeps it on screen", () => {
		const target = { x: 160, y: 780, width: 80, height: 80 };
		const layout = layoutTour(box, target, 90);
		assert.ok(layout.bubble.y + 90 < target.y);
		assert.ok(layout.bubble.x >= 0);
		assert.ok(layout.bubble.x + layout.bubble.width <= box.width);
	});

	it("centers the bubble without a pointer when there is no target", () => {
		const viewport = { width: 320, height: 568 };
		const layout = layoutTour(viewport, null, 90);
		assert.equal(layout.pointer, null);
		assert.ok(layout.bubble.x >= 0);
		assert.ok(layout.bubble.x + layout.bubble.width <= viewport.width);
		assert.ok(
			Math.abs(
				layout.bubble.x + layout.bubble.width / 2 - viewport.width / 2,
			) <= 1,
		);
		assert.ok(layout.bubble.y + 90 <= viewport.height);
	});
});

describe("tutorial v2 layout for large targets", () => {
	it("overlaps the lower part of a tall target instead of covering what is above it", () => {
		const ship = { x: 120, y: 380, width: 160, height: 370 };
		const layout = layoutTour({ width: 402, height: 874 }, ship, 90);
		assert.equal(layout.pointer, null);
		assert.ok(layout.bubble.y > ship.y + ship.height / 2);
	});
});
