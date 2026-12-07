import { type PointerEvent, useRef, useState } from "react";

export function usePinchZoom(min: number, max: number, initial = 1) {
	const [scale, setScale] = useState(initial);
	const fingers = useRef(new Map<number, { x: number; y: number }>());
	const pinch = useRef<{ distance: number; scale: number } | null>(null);
	// Keep blocking taps and one-finger actions until every finger is lifted.
	const pinched = useRef(false);

	const clamp = (value: number) => Math.min(max, Math.max(min, value));
	function distance() {
		const [first, second] = fingers.current.values();
		return Math.hypot(first.x - second.x, first.y - second.y);
	}

	function start(event: PointerEvent<HTMLElement>) {
		const points = fingers.current;
		if (points.size === 0) pinched.current = false;
		if (event.pointerType !== "touch") return false;
		points.set(event.pointerId, { x: event.clientX, y: event.clientY });
		if (points.size === 2 && !pinched.current) {
			pinched.current = true;
			pinch.current = { distance: Math.max(1, distance()), scale };
			return true;
		}
		return false;
	}

	function move(event: PointerEvent<HTMLElement>) {
		const points = fingers.current;
		if (!points.has(event.pointerId)) return;
		points.set(event.pointerId, { x: event.clientX, y: event.clientY });
		if (pinch.current) {
			setScale(
				clamp((pinch.current.scale * distance()) / pinch.current.distance),
			);
		}
	}

	function end(event: PointerEvent<HTMLElement>) {
		const points = fingers.current;
		if (pinch.current) {
			const [first, second] = points.keys();
			if (event.pointerId === first || event.pointerId === second) {
				pinch.current = null;
			}
		}
		points.delete(event.pointerId);
	}

	return {
		scale,
		zoomBy: (factor: number) => setScale((current) => clamp(current * factor)),
		start,
		move,
		end,
		isPinching: () => pinched.current && fingers.current.size > 0,
		suppressClick: () => pinched.current,
	};
}
