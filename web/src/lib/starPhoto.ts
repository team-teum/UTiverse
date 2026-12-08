// 별에 붙일 사진을 브라우저에서 준비한다. 사진만 받고(동영상·GIF 제외), 긴 변 1600px 이하 WebP로
// 다시 그려서 올린다. 다시 그리면 촬영 위치 같은 EXIF 메타데이터가 함께 빠진다.

/** 고를 수 있는 형식. iPhone은 HEIC 사진을 이 목록에 맞춰 JPEG로 바꿔 준다. */
export const STAR_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

const MAX_SIDE = 1600;
/** Storage 버킷 한도(2MB)보다 조금 작게 */
const MAX_BYTES = 1_900_000;

export class StarPhotoError extends Error {}

export async function prepareStarPhoto(file: File): Promise<Blob> {
	if (!STAR_PHOTO_ACCEPT.split(",").includes(file.type))
		throw new StarPhotoError("JPG, PNG, WebP 사진만 올릴 수 있어요.");
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	} catch {
		throw new StarPhotoError("사진을 열지 못했어요. 다른 사진을 골라 주세요.");
	}
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	for (const quality of [0.85, 0.7, 0.5]) {
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/webp", quality),
		);
		// WebP 인코딩을 못 하는 브라우저는 PNG를 돌려준다.
		if (blob?.type !== "image/webp")
			throw new StarPhotoError("이 브라우저에서는 사진을 올릴 수 없어요.");
		if (blob.size <= MAX_BYTES) return blob;
	}
	throw new StarPhotoError("사진이 너무 커요. 다른 사진을 골라 주세요.");
}
