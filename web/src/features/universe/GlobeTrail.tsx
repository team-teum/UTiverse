import { type CSSProperties, useMemo } from "react";
import {
	projectPoint,
	type Rotation,
	type spherePoint,
} from "./globeProjection";
import { linkDots, seedOf, sparklePath, trailDepthOpacity } from "./linkStrand";
import styles from "./UniverseGlobe.module.css";

type Point = ReturnType<typeof spherePoint>;

export function GlobeTrail({
	id,
	from,
	to,
	rotation,
	zoom,
	visible,
	reveal = false,
}: {
	id: string;
	from: Point;
	to: Point;
	rotation: Rotation;
	zoom: number;
	visible: boolean;
	reveal?: boolean;
}) {
	const dots = useMemo(() => linkDots(from, to, seedOf(id)), [from, to, id]);
	if (!visible) return null;
	return (
		<g>
			{dots.map((dot) => {
				const { x, y, depth, scale } = projectPoint(dot.point, rotation, zoom);
				const opacity = dot.alpha * trailDepthOpacity(depth);
				if (opacity === 0) return null;
				const size = dot.size * Math.min(1.2, 0.8 + 0.2 * scale);
				const paint = {
					fill: `color-mix(in srgb, #f5a9b8, #5bcefa ${dot.progress * 100}%)`,
					opacity,
					className: reveal ? styles.revealDot : undefined,
					style: reveal
						? ({ "--trail-delay": `${dot.progress * 750}ms` } as CSSProperties)
						: undefined,
				};
				return dot.sparkle ? (
					<path key={dot.id} {...paint} d={sparklePath(x, y, size * 2)} />
				) : (
					<circle key={dot.id} {...paint} cx={x} cy={y} r={size} />
				);
			})}
		</g>
	);
}
