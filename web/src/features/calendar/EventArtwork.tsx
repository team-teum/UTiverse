import { useState } from "react";
import type { CommunityEvent } from "../../api/types";
import { AssetImage } from "../../components/AssetImage";
import { EVENT_ICON, kindOf } from "./eventLook";

export function EventArtwork({
	event,
	fallbackClassName,
	thumbnailClassName,
}: {
	event: CommunityEvent;
	fallbackClassName: string;
	thumbnailClassName: string;
}) {
	const [failed, setFailed] = useState<string>();
	const thumbnail = event.thumbnailUrl;
	if (thumbnail && thumbnail !== failed) {
		return (
			<img
				src={thumbnail}
				alt=""
				className={thumbnailClassName}
				decoding="async"
				onError={() => setFailed(thumbnail)}
			/>
		);
	}
	return (
		<AssetImage
			assetKey={EVENT_ICON[kindOf(event)]}
			alt=""
			className={fallbackClassName}
		/>
	);
}
