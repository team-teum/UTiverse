/**
 * 구의 방향 (단위 쿼터니언). 화면 기준으로 좌우·위아래 어느 쪽이든 끝없이 돌릴 수 있다.
 * (예전 yaw/pitch 방식은 위아래가 ±90°에서 막혔다)
 */
export interface Rotation {
	w: number;
	x: number;
	y: number;
	z: number;
}

export const GLOBE_RADIUS = 140;
const CAMERA_DISTANCE = 600;
export const NO_ROTATION: Rotation = { w: 1, x: 0, y: 0, z: 0 };

function multiply(a: Rotation, b: Rotation): Rotation {
	return {
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
		z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
	};
}

function axisAngle(x: number, y: number, z: number, angle: number): Rotation {
	const s = Math.sin(angle / 2);
	return { w: Math.cos(angle / 2), x: x * s, y: y * s, z: z * s };
}

function normalize(q: Rotation): Rotation {
	const n = Math.hypot(q.w, q.x, q.y, q.z) || 1;
	return { w: q.w / n, x: q.x / n, y: q.y / n, z: q.z / n };
}

/** 피보나치 구면 배치. 표시 순서만 사용하며 실제 지역과 무관하다. */
export function spherePoint(index: number, count: number) {
	const y = 1 - (2 * (index + 0.5)) / count;
	const ring = Math.sqrt(1 - y * y);
	const angle = index * Math.PI * (3 - Math.sqrt(5)) - 0.7;
	return { x: Math.cos(angle) * ring, y, z: Math.sin(angle) * ring };
}

/** Center a unit sphere point with the shortest turn from the current view. */
export function facePoint(
	point: ReturnType<typeof spherePoint>,
	current = NO_ROTATION,
): Rotation {
	const { x, y, z } = rotatePoint(point, current);
	const turn =
		z >= 1
			? { w: 0, x: 0, y: 1, z: 0 }
			: normalize({ w: 1 - z, x: -y, y: x, z: 0 });
	return normalize(multiply(turn, current));
}

/** Frame the midpoint; nearly opposite stars are better shown as a partial trail. */
export function facePair(
	from: ReturnType<typeof spherePoint>,
	to: ReturnType<typeof spherePoint>,
	current = NO_ROTATION,
): Rotation {
	const x = from.x + to.x;
	const y = from.y + to.y;
	const z = from.z + to.z;
	const length = Math.hypot(x, y, z);
	const midpoint =
		length < 0.4 ? from : { x: x / length, y: y / length, z: z / length };
	return facePoint(midpoint, current);
}

/** Blend along the shorter turn; q and -q represent the same rotation. */
export function blendRotation(
	from: Rotation,
	to: Rotation,
	progress: number,
): Rotation {
	const dot = from.w * to.w + from.x * to.x + from.y * to.y + from.z * to.z;
	const endWeight = progress * (dot < 0 ? -1 : 1);
	const startWeight = 1 - progress;
	return normalize({
		w: from.w * startWeight + to.w * endWeight,
		x: from.x * startWeight + to.x * endWeight,
		y: from.y * startWeight + to.y * endWeight,
		z: from.z * startWeight + to.z * endWeight,
	});
}

export function rotatePoint(
	point: ReturnType<typeof spherePoint>,
	q: Rotation,
) {
	// 쿼터니언으로 점을 돌린다 (행렬 꼴)
	const { w, x: qx, y: qy, z: qz } = q;
	const x =
		(1 - 2 * (qy * qy + qz * qz)) * point.x +
		2 * (qx * qy - w * qz) * point.y +
		2 * (qx * qz + w * qy) * point.z;
	const y =
		2 * (qx * qy + w * qz) * point.x +
		(1 - 2 * (qx * qx + qz * qz)) * point.y +
		2 * (qy * qz - w * qx) * point.z;
	const z =
		2 * (qx * qz - w * qy) * point.x +
		2 * (qy * qz + w * qx) * point.y +
		(1 - 2 * (qx * qx + qy * qy)) * point.z;
	return { x, y, z };
}

export function projectPoint(
	point: ReturnType<typeof spherePoint>,
	rotation: Rotation,
	zoom = 1,
) {
	const { x, y, z: depth } = rotatePoint(point, rotation);
	// Moving the camera, rather than scaling the projection, gives near stars more parallax.
	const scale =
		CAMERA_DISTANCE / (CAMERA_DISTANCE / zoom + depth * GLOBE_RADIUS);
	return {
		x: x * GLOBE_RADIUS * scale,
		y: -y * GLOBE_RADIUS * scale,
		depth,
		scale,
	};
}

/**
 * 화면 기준으로 돌린다: yaw = 화면 세로축(좌우로 끌기), pitch = 화면 가로축(위아래로 끌기).
 * 지금 방향 앞에 곱하므로 구가 어떻게 놓여 있든 끈 방향 그대로 돌고, 위아래도 끝없이 넘어간다.
 */
export function rotateBy(
	rotation: Rotation,
	yaw: number,
	pitch: number,
): Rotation {
	const turn = multiply(axisAngle(1, 0, 0, pitch), axisAngle(0, 1, 0, yaw));
	return normalize(multiply(turn, rotation));
}
