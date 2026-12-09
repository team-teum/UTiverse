// 사진을 긴 변 1600px 이하로 다시 그려서 촬영 위치 같은 EXIF 메타데이터를 제거한다.

/** 파일 선택기가 앱에 넘길 수 있는 형식. HEIC 원본은 직접 디코딩하지 않는다. */
export const STAR_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

const MAX_SIDE = 1600;
export const STAR_PHOTO_DESCRIPTION_MAX = 200;
/** Storage 버킷 한도(2MB)보다 조금 작게 */
const MAX_BYTES = 1_900_000;

export class StarPhotoError extends Error {}

export interface PreparedStarPhoto {
	blob: Blob;
	format: "webp" | "jpeg";
	width: number;
	height: number;
}

let preferredFormat: Promise<PreparedStarPhoto["format"]> | undefined;

function preferredPhotoFormat() {
	preferredFormat ??= new Promise((resolve) => {
		// Browsers that cannot encode WebP return PNG. Probe a single pixel, not the photo.
		const probe = document.createElement("canvas");
		probe.width = 1;
		probe.height = 1;
		probe.toBlob(
			(blob) => resolve(blob?.type === "image/webp" ? "webp" : "jpeg"),
			"image/webp",
		);
	});
	return preferredFormat;
}

export async function prepareStarPhoto(file: File): Promise<PreparedStarPhoto> {
	if (!STAR_PHOTO_ACCEPT.split(",").includes(file.type))
		throw new StarPhotoError("JPG, PNG, WebP 사진만 올릴 수 있어요.");
	let format = await preferredPhotoFormat();
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	} catch {
		throw new StarPhotoError("사진을 열지 못했어요. 다른 사진을 골라 주세요.");
	}
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	const context = canvas.getContext("2d");
	if (!context) {
		bitmap.close();
		throw new StarPhotoError("사진을 준비하지 못했어요. 다시 골라 주세요.");
	}
	context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	const fillTransparentPixels = () => {
		context.globalCompositeOperation = "destination-over";
		context.fillStyle = "white";
		context.fillRect(0, 0, canvas.width, canvas.height);
	};
	if (format === "jpeg") fillTransparentPixels();
	const encode = (quality: number) =>
		new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, `image/${format}`, quality),
		);
	for (const quality of [0.85, 0.7, 0.5]) {
		let blob = await encode(quality);
		if (format === "webp" && blob?.type !== "image/webp") {
			format = "jpeg";
			fillTransparentPixels();
			blob = await encode(quality);
		}
		if (blob?.type !== `image/${format}`)
			throw new StarPhotoError("사진을 준비하지 못했어요. 다시 골라 주세요.");
		if (blob.size <= MAX_BYTES)
			return { blob, format, width: canvas.width, height: canvas.height };
	}
	throw new StarPhotoError("사진이 너무 커요. 다른 사진을 골라 주세요.");
}
