export class KalmanFilter {
	private x: number; // State estimate
	private P: number; // Estimate uncertainty
	private Q: number; // Process noise
	private R: number; // Measurement noise
	private K: number; // Kalman gain

	constructor(processNoise = 0.01, measurementNoise = 0.1, initialEstimate = 0) {
		this.x = initialEstimate;
		this.P = 1;
		this.Q = processNoise;
		this.R = measurementNoise;
		this.K = 0;
	}

	update(measurement: number): number {
		// Prediction
		// x = x (no motion model, we just track position)
		this.P = this.P + this.Q;

		// Update
		this.K = this.P / (this.P + this.R);
		this.x = this.x + this.K * (measurement - this.x);
		this.P = (1 - this.K) * this.P;

		return this.x;
	}

	reset(value = 0): void {
		this.x = value;
		this.P = 1;
		this.K = 0;
	}
}

export class KalmanFilter2D {
	private xFilter: KalmanFilter;
	private yFilter: KalmanFilter;

	constructor(processNoise = 0.01, measurementNoise = 0.1) {
		this.xFilter = new KalmanFilter(processNoise, measurementNoise);
		this.yFilter = new KalmanFilter(processNoise, measurementNoise);
	}

	update(x: number, y: number): { x: number; y: number } {
		return {
			x: this.xFilter.update(x),
			y: this.yFilter.update(y)
		};
	}

	reset(): void {
		this.xFilter.reset();
		this.yFilter.reset();
	}
}
