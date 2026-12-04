import { useId } from "react";
import ui from "../../components/SpaceUi.module.css";

interface LocationVisibilitySwitchProps {
	visible: boolean;
	onToggle: () => void;
}

export function LocationVisibilitySwitch({
	visible,
	onToggle,
}: LocationVisibilitySwitchProps) {
	const labelId = useId();
	const hintId = useId();

	return (
		<div className={ui.row}>
			<span className={ui.rowText}>
				<span id={labelId} className={ui.rowTitle}>
					내 위치 표시하기
				</span>
				<span id={hintId} className={ui.rowHint}>
					켜면 주변 별 찾기에 내 별이 보여요. 지역 이름 대신 ‘같은 시·군·구 /
					같은 시·도 / 전국’만 표시돼요.
				</span>
			</span>
			<button
				type="button"
				role="switch"
				aria-checked={visible}
				aria-labelledby={labelId}
				aria-describedby={hintId}
				className={ui.switch}
				onClick={onToggle}
			/>
		</div>
	);
}
