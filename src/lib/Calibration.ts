import type { PoseData, TrackingPoint } from './PoseProcessor';

export class CalibrationSystem {
	private calibratedHeight: number = 0;
	private isCalibrated: boolean = false;
	private readonly HEAD_OFFSET_FACTOR = 0.15; // ~15% of ankle-nose height

	calibrate(poseData: PoseData): boolean {
		if (!poseData.nose || !poseData.rightAnkle || !poseData.leftAnkle) {
			return false;
		}

		// Use average of both ankles
		const avgAnkleY = (poseData.rightAnkle.y + poseData.leftAnkle.y) / 2;
		const noseY = poseData.nose.y;

		// Calculate ankle-to-nose distance
		const ankleToNose = Math.abs(noseY - avgAnkleY);

		// Add head offset (approximately 15% of total height)
		this.calibratedHeight = ankleToNose * (1 + this.HEAD_OFFSET_FACTOR);
		this.isCalibrated = true;

		return true;
	}

	getNormalizedHeight(point: TrackingPoint, poseData: PoseData): number {
		if (!this.isCalibrated || !poseData.rightAnkle || !poseData.leftAnkle) {
			return 0;
		}

		// Get floor reference (average of ankles)
		const avgAnkleY = (poseData.rightAnkle.y + poseData.leftAnkle.y) / 2;

		// Calculate height from floor
		const heightFromFloor = Math.abs(point.y - avgAnkleY);

		// Normalize to 0-1 range based on calibrated height
		return Math.min(1, heightFromFloor / this.calibratedHeight);
	}

	isCalibrationValid(): boolean {
		return this.isCalibrated && this.calibratedHeight > 0;
	}

	reset(): void {
		this.calibratedHeight = 0;
		this.isCalibrated = false;
	}

	getCalibratedHeight(): number {
		return this.calibratedHeight;
	}
}
