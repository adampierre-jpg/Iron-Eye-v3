import { PoseLandmarker, HandLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { KalmanFilter2D } from './KalmanFilter';

export interface TrackingPoint {
	x: number;
	y: number;
	z: number;
	visibility?: number;
}

export interface PoseData {
	fingerTip: TrackingPoint | null;
	rightWrist: TrackingPoint | null;
	rightElbow: TrackingPoint | null;
	rightShoulder: TrackingPoint | null;
	leftWrist: TrackingPoint | null;
	leftElbow: TrackingPoint | null;
	leftShoulder: TrackingPoint | null;
	rightHip: TrackingPoint | null;
	leftHip: TrackingPoint | null;
	rightAnkle: TrackingPoint | null;
	leftAnkle: TrackingPoint | null;
	nose: TrackingPoint | null;
}

export class PoseProcessor {
	private poseLandmarker: PoseLandmarker | null = null;
	private handLandmarker: HandLandmarker | null = null;
	private isInitialized = false;
	private kalmanFilter: KalmanFilter2D;
	private lastProcessTime = 0;
	private readonly PROCESS_INTERVAL = 33; // ~30 FPS

	constructor() {
		this.kalmanFilter = new KalmanFilter2D(0.01, 0.1);
	}

	async initialize(): Promise<void> {
		try {
			const vision = await FilesetResolver.forVisionTasks(
				'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
			);

			// Initialize Pose Landmarker
			this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
				baseOptions: {
					modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
					delegate: 'GPU'
				},
				runningMode: 'VIDEO',
				numPoses: 1,
				minPoseDetectionConfidence: 0.5,
				minPosePresenceConfidence: 0.5,
				minTrackingConfidence: 0.5
			});

			// Initialize Hand Landmarker
			this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
				baseOptions: {
					modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
					delegate: 'GPU'
				},
				runningMode: 'VIDEO',
				numHands: 2,
				minHandDetectionConfidence: 0.5,
				minHandPresenceConfidence: 0.5,
				minTrackingConfidence: 0.5
			});

			this.isInitialized = true;
		} catch (error) {
			console.error('Failed to initialize PoseProcessor:', error);
			throw error;
		}
	}

	async processFrame(videoElement: HTMLVideoElement, timestamp: number): Promise<PoseData | null> {
		if (!this.isInitialized || !this.poseLandmarker || !this.handLandmarker) {
			return null;
		}

		// Throttle processing
		if (timestamp - this.lastProcessTime < this.PROCESS_INTERVAL) {
			return null;
		}
		this.lastProcessTime = timestamp;

		try {
			// Process pose
			const poseResults = this.poseLandmarker.detectForVideo(videoElement, timestamp);
			const poseLandmarks = poseResults.landmarks[0];

			if (!poseLandmarks) {
				return null;
			}

			// Process hands
			const handResults = this.handLandmarker.detectForVideo(videoElement, timestamp);

			// Get finger tip (middle finger tip from right hand, or left hand as fallback)
			let fingerTip: TrackingPoint | null = null;

			if (handResults.landmarks.length > 0) {
				// Prefer right hand (index 0 is typically right hand)
				const hand = handResults.landmarks[0];
				const middleFingerTip = hand[12]; // Middle finger tip

				if (middleFingerTip) {
					// Apply Kalman filter for smoothing
					const smoothed = this.kalmanFilter.update(middleFingerTip.x, middleFingerTip.y);
					fingerTip = {
						x: smoothed.x,
						y: smoothed.y,
						z: middleFingerTip.z || 0
					};
				}
			}

			// Extract pose landmarks
			const poseData: PoseData = {
				fingerTip,
				rightWrist: this.getLandmark(poseLandmarks, 16),
				rightElbow: this.getLandmark(poseLandmarks, 14),
				rightShoulder: this.getLandmark(poseLandmarks, 12),
				leftWrist: this.getLandmark(poseLandmarks, 15),
				leftElbow: this.getLandmark(poseLandmarks, 13),
				leftShoulder: this.getLandmark(poseLandmarks, 11),
				rightHip: this.getLandmark(poseLandmarks, 24),
				leftHip: this.getLandmark(poseLandmarks, 23),
				rightAnkle: this.getLandmark(poseLandmarks, 28),
				leftAnkle: this.getLandmark(poseLandmarks, 27),
				nose: this.getLandmark(poseLandmarks, 0)
			};

			return poseData;
		} catch (error) {
			console.error('Error processing frame:', error);
			return null;
		}
	}

	private getLandmark(landmarks: NormalizedLandmark[], index: number): TrackingPoint | null {
		const landmark = landmarks[index];
		if (!landmark) return null;

		return {
			x: landmark.x,
			y: landmark.y,
			z: landmark.z || 0,
			visibility: landmark.visibility
		};
	}

	calculateAngle(a: TrackingPoint, b: TrackingPoint, c: TrackingPoint): number {
		// Calculate angle at point b formed by points a-b-c
		const radians =
			Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
		let angle = Math.abs((radians * 180.0) / Math.PI);

		if (angle > 180.0) {
			angle = 360 - angle;
		}

		return angle;
	}

	calculateDistance(a: TrackingPoint, b: TrackingPoint): number {
		const dx = a.x - b.x;
		const dy = a.y - b.y;
		const dz = a.z - b.z;
		return Math.sqrt(dx * dx + dy * dy + dz * dz);
	}

	destroy(): void {
		if (this.poseLandmarker) {
			this.poseLandmarker.close();
			this.poseLandmarker = null;
		}
		if (this.handLandmarker) {
			this.handLandmarker.close();
			this.handLandmarker = null;
		}
		this.isInitialized = false;
	}
}
