import type { TrackingPoint } from './PoseProcessor';

interface PositionHistory {
	position: TrackingPoint;
	timestamp: number;
}

export class VelocityTracker {
	private history: PositionHistory[] = [];
	private readonly MAX_HISTORY = 5;
	private readonly PIXELS_TO_METERS = 1.8; // Approximate conversion based on calibrated height

	updatePosition(position: TrackingPoint, timestamp: number): void {
		this.history.push({ position, timestamp });

		// Keep only recent history
		if (this.history.length > this.MAX_HISTORY) {
			this.history.shift();
		}
	}

	calculateVelocity(): number {
		if (this.history.length < 2) {
			return 0;
		}

		// Use first and last positions for velocity calculation
		const first = this.history[0];
		const last = this.history[this.history.length - 1];

		const dx = last.position.x - first.position.x;
		const dy = last.position.y - first.position.y;
		const dt = (last.timestamp - first.timestamp) / 1000; // Convert to seconds

		if (dt === 0) {
			return 0;
		}

		// Calculate displacement in normalized coordinates
		const displacement = Math.sqrt(dx * dx + dy * dy);

		// Convert to meters per second
		const velocity = (displacement * this.PIXELS_TO_METERS) / dt;

		return Math.abs(velocity);
	}

	calculateVerticalVelocity(): number {
		if (this.history.length < 2) {
			return 0;
		}

		const first = this.history[0];
		const last = this.history[this.history.length - 1];

		const dy = last.position.y - first.position.y;
		const dt = (last.timestamp - first.timestamp) / 1000;

		if (dt === 0) {
			return 0;
		}

		// Negative dy means moving up (in screen coordinates)
		return -(dy * this.PIXELS_TO_METERS) / dt;
	}

	isMovingUp(): boolean {
		if (this.history.length < 2) {
			return false;
		}

		const first = this.history[0];
		const last = this.history[this.history.length - 1];

		// In screen coordinates, moving up means y decreases
		return last.position.y < first.position.y;
	}

	reset(): void {
		this.history = [];
	}
}
