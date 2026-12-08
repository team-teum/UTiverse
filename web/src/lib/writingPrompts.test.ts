import assert from "node:assert/strict";
import test from "node:test";
import { pickWritingPrompt } from "./writingPrompts.ts";

test("writing prompts follow the queer 2 : daily 5 : free 3 split", () => {
	const kindAt = (roll: number) => pickWritingPrompt(() => roll).kind;
	assert.equal(kindAt(0), "queer");
	assert.equal(kindAt(0.19), "queer");
	assert.equal(kindAt(0.2), "daily");
	assert.equal(kindAt(0.69), "daily");
	assert.equal(kindAt(0.7), "free");
	assert.equal(kindAt(0.999), "free");
	assert.equal(pickWritingPrompt(() => 0.9).question, null);
	assert.ok(pickWritingPrompt(() => 0.999 * 0.2).question);
});
