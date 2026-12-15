// 작은 UI 아이콘은 의존성 없이 직접 그린다.

const common = {
	width: 24,
	height: 24,
	viewBox: "0 0 24 24",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 2,
	strokeLinecap: "round",
	strokeLinejoin: "round",
	focusable: false,
} as const;

export function MoreIcon() {
	return (
		<svg {...common} aria-hidden="true" fill="currentColor" stroke="none">
			<circle cx="5" cy="12" r="2" />
			<circle cx="12" cy="12" r="2" />
			<circle cx="19" cy="12" r="2" />
		</svg>
	);
}

export function PencilIcon() {
	return (
		<svg {...common} aria-hidden="true">
			<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
		</svg>
	);
}

/** Figma Vector 135·136: 20×20 X, 선 3 */
export function FigmaCloseIcon() {
	return (
		<svg
			viewBox="0 0 20 20"
			width="20"
			height="20"
			aria-hidden="true"
			focusable="false"
			fill="none"
			stroke="currentColor"
			strokeWidth={3}
		>
			<path d="M0 0l20 20M20 0L0 20" />
		</svg>
	);
}
