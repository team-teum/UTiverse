import { GLOBE_RADIUS, type spherePoint } from "./globeProjection.ts";

type Point = ReturnType<typeof spherePoint>;

const SPACING = 6;
const MAX_DOTS = 42;

function hash(seed: number, i: number): number {
	let h = Math.imul(seed ^ (i + 1), 2654435761) >>> 0;
	h ^= h >>> 15;
	h = Math.imul(h, 2246822507) >>> 0;
	h ^= h >>> 13;
	return (h >>> 0) / 4294967296;
}

/** Stable seed from a profile ID so dots don't jump when the camera turns. */
export function seedOf(text: string): number {
	let h = 2166136261;
	for (const ch of text)
		h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0;
	return h;
}

/** Place seeded dust along the shorter arc on the sphere, before projection. */
export function linkDots(from: Point, to: Point, seed: number) {
	const dot = Math.max(
		-1,
		Math.min(1, from.x * to.x + from.y * to.y + from.z * to.z),
	);
	const angle = Math.acos(dot);
	if (angle < 1e-6) return [];

	// An antipodal pair has no unique arc. Choose a stable perpendicular plane.
	const tangent =
		dot < -1 + 1e-10
			? Math.abs(from.x) < 0.9
				? { x: 1 - from.x * from.x, y: -from.x * from.y, z: -from.x * from.z }
				: { x: -from.y * from.x, y: 1 - from.y * from.y, z: -from.y * from.z }
			: {
					x: to.x - dot * from.x,
					y: to.y - dot * from.y,
					z: to.z - dot * from.z,
				};
	const length = Math.hypot(tangent.x, tangent.y, tangent.z);
	const along = {
		x: tangent.x / length,
		y: tangent.y / length,
		z: tangent.z / length,
	};
	const across = {
		x: from.y * along.z - from.z * along.y,
		y: from.z * along.x - from.x * along.z,
		z: from.x * along.y - from.y * along.x,
	};

	const count = Math.min(
		MAX_DOTS,
		Math.max(3, Math.round((angle * GLOBE_RADIUS) / SPACING)),
	);
	return Array.from({ length: count }, (_, id) => {
		const progress = (id + 0.5 + (hash(seed, id) - 0.5) * 0.85) / count;
		const turn = progress * angle;
		const offset =
			(hash(seed, id + 100) - 0.5) * 0.045 * Math.sin(Math.PI * progress);
		const a = Math.cos(turn) * Math.cos(offset);
		const b = Math.sin(turn) * Math.cos(offset);
		const c = Math.sin(offset);
		const sparkle = hash(seed, id + 400) > 0.82;
		return {
			id,
			point: {
				x: a * from.x + b * along.x + c * across.x,
				y: a * from.y + b * along.y + c * across.y,
				z: a * from.z + b * along.z + c * across.z,
			},
			progress,
			size: 0.7 + hash(seed, id + 200) * 0.9 + (sparkle ? 0.45 : 0),
			alpha: 0.38 + hash(seed, id + 300) * 0.44,
			sparkle,
		};
	});
}

export function trailDepthOpacity(depth: number): number {
	const t = Math.min(1, Math.max(0, -depth / 0.24));
	return t * t * (3 - 2 * t);
}

/** Four-point star for the larger dots, matching the globe's stars. */
export function sparklePath(x: number, y: number, r: number): string {
	const waist = r * 0.23;
	return `M${x} ${y - r}Q${x + waist} ${y - waist} ${x + r} ${y}Q${x + waist} ${y + waist} ${x} ${y + r}Q${x - waist} ${y + waist} ${x - r} ${y}Q${x - waist} ${y - waist} ${x} ${y - r}Z`;
}
