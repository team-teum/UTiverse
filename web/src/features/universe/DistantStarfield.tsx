import { memo } from "react";
import { type Rotation, rotatePoint, spherePoint } from "./globeProjection";
import styles from "./UniverseGlobe.module.css";

const STAR_COUNT = 108;
const stars = Array.from({ length: STAR_COUNT }, (_, id) => ({
	id,
	point: spherePoint(id, STAR_COUNT),
	radius: 0.55 + ((id * 13) % 17) * 0.062,
	brightness: 0.24 + ((id * 7) % 19) * 0.023,
}));

/** Project only the sky in front of the viewer, independently of globe zoom. */
export const DistantStarfield = memo(function DistantStarfield({
	rotation,
}: {
	rotation: Rotation;
}) {
	return (
		<svg
			className={styles.distantSky}
			viewBox="-200 -200 400 400"
			aria-hidden="true"
		>
			{stars.map(({ id, point, radius, brightness }) => {
				const { x, y, z } = rotatePoint(point, rotation);
				if (z >= 0) return null;
				const perspective = 185 / -z;
				const cx = x * perspective;
				const cy = -y * perspective;
				// Fade into the static page sky before reaching the square stage edge.
				const fade = Math.min(1, (195 - Math.hypot(cx, cy)) / 45);
				if (fade <= 0) return null;
				return (
					<circle
						key={id}
						cx={cx}
						cy={cy}
						r={radius}
						opacity={brightness * fade}
					/>
				);
			})}
		</svg>
	);
});
