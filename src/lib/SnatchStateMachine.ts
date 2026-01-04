export enum SnatchPhase {
	IDLE = 'IDLE',
	FOUNDATIONAL_START = 'FOUNDATIONAL_START',
	HIKE_PASS = 'HIKE_PASS',
	ACCELERATION = 'ACCELERATION',
	PUNCH_THROUGH = 'PUNCH_THROUGH',
	LOCKOUT = 'LOCKOUT',
	DROP = 'DROP',
	BACKSWING = 'BACKSWING',
	REDIRECT = 'REDIRECT'
}

export interface PhysicsData {
	velocity: number;
	peakVelocity: number;
	power: number;
	peakPower: number;
	workThisRep: number;
	workThisSet: number;
	velocityDropOff: number;
}

export interface SnatchState {
	phase: SnatchPhase;
	status: string;
	repCount: number;
	physics: PhysicsData;
	isInSet: boolean;
	debugConditions: {
		nearFloor: boolean;
		elbowStraight: boolean;
		hipsHinged: boolean;
		movingUp: boolean;
		lockoutHold: boolean;
	};
}

export class SnatchStateMachine {
	private phase: SnatchPhase = SnatchPhase.IDLE;
	private repCount = 0;
	private isInSet = false;
	private setStartTime: number | null = null;
	private repStartTime: number | null = null;

	private velocityHistory: number[] = [];
	private peakVelocity = 0;
	private peakPower = 0;
	private workThisRep = 0;
	private workThisSet = 0;
	private firstRepPeakVelocity = 0;

	private lockoutStartTime: number | null = null;
	private readonly LOCKOUT_HOLD_DURATION = 300; // ms
	private readonly IDLE_TIMEOUT = 3000; // ms
	private lastMovementTime: number = Date.now();

	private readonly KETTLEBELL_MASS = 24; // kg (53 lbs) - configurable

	constructor(kettlebellMass: number = 24) {
		// @ts-ignore
		this.KETTLEBELL_MASS = kettlebellMass;
	}

	update(
		velocity: number,
		height: number,
		elbowAngle: number,
		hipAngle: number,
		isMovingUp: boolean,
		timestamp: number
	): SnatchState {
		// Debug conditions
		const nearFloor = height < 0.3; // Within 30% of calibrated height
		const elbowStraight = elbowAngle > 160;
		const hipsHinged = hipAngle < 120;
		const movingUp = isMovingUp && velocity > 0.1;

		// Update movement tracking
		if (velocity > 0.05) {
			this.lastMovementTime = timestamp;
		}

		// Phase transitions
		switch (this.phase) {
			case SnatchPhase.IDLE:
				if (nearFloor && hipsHinged && !this.isInSet) {
					this.phase = SnatchPhase.FOUNDATIONAL_START;
					this.isInSet = true;
					this.setStartTime = timestamp;
					this.workThisSet = 0;
					this.repCount = 0;
				}
				break;

			case SnatchPhase.FOUNDATIONAL_START:
				if (movingUp && velocity > 0.3) {
					this.phase = SnatchPhase.HIKE_PASS;
					this.repStartTime = timestamp;
					this.workThisRep = 0;
					this.peakVelocity = 0;
					this.peakPower = 0;
				}
				break;

			case SnatchPhase.HIKE_PASS:
				if (movingUp && velocity > 1.0) {
					this.phase = SnatchPhase.ACCELERATION;
				} else if (!movingUp && timestamp - (this.repStartTime || timestamp) > 1000) {
					// Fallback if stuck
					this.phase = SnatchPhase.FOUNDATIONAL_START;
				}
				break;

			case SnatchPhase.ACCELERATION:
				if (velocity > 2.0 && height > 0.6) {
					this.phase = SnatchPhase.PUNCH_THROUGH;
				}
				// Track peak velocity during concentric phase
				if (velocity > this.peakVelocity) {
					this.peakVelocity = velocity;
				}
				break;

			case SnatchPhase.PUNCH_THROUGH:
				if (elbowStraight && height > 0.8) {
					this.phase = SnatchPhase.LOCKOUT;
					this.lockoutStartTime = timestamp;
				}
				if (velocity > this.peakVelocity) {
					this.peakVelocity = velocity;
				}
				break;

			case SnatchPhase.LOCKOUT:
				const holdDuration = timestamp - (this.lockoutStartTime || timestamp);
				if (holdDuration > this.LOCKOUT_HOLD_DURATION && velocity < 0.2) {
					this.phase = SnatchPhase.DROP;
					this.completeRep();
				} else if (holdDuration > 2000) {
					// Timeout fallback
					this.phase = SnatchPhase.DROP;
					this.completeRep();
				}
				break;

			case SnatchPhase.DROP:
				if (!movingUp && velocity < -0.5) {
					this.phase = SnatchPhase.BACKSWING;
				}
				break;

			case SnatchPhase.BACKSWING:
				if (nearFloor && hipsHinged) {
					this.phase = SnatchPhase.REDIRECT;
				}
				break;

			case SnatchPhase.REDIRECT:
				if (movingUp && velocity > 0.3) {
					// Start next rep
					this.phase = SnatchPhase.HIKE_PASS;
					this.repStartTime = timestamp;
					this.workThisRep = 0;
					this.peakVelocity = 0;
					this.peakPower = 0;
				} else if (timestamp - this.lastMovementTime > this.IDLE_TIMEOUT) {
					// End of set
					this.phase = SnatchPhase.IDLE;
					this.isInSet = false;
					this.setStartTime = null;
				}
				break;
		}

		// Calculate physics during concentric phases
		const power = this.calculatePower(velocity);
		if (power > this.peakPower) {
			this.peakPower = power;
		}

		// Accumulate work during concentric (positive velocity)
		if (movingUp && this.repStartTime) {
			const dt = 0.033; // Assume ~30 FPS
			this.workThisRep += power * dt;
		}

		// Calculate velocity drop-off
		const velocityDropOff = this.calculateVelocityDropOff();

		return {
			phase: this.phase,
			status: this.getStatusMessage(),
			repCount: this.repCount,
			physics: {
				velocity,
				peakVelocity: this.peakVelocity,
				power,
				peakPower: this.peakPower,
				workThisRep: this.workThisRep,
				workThisSet: this.workThisSet,
				velocityDropOff
			},
			isInSet: this.isInSet,
			debugConditions: {
				nearFloor,
				elbowStraight,
				hipsHinged,
				movingUp,
				lockoutHold: this.lockoutStartTime !== null
			}
		};
	}

	private completeRep(): void {
		this.repCount++;
		this.workThisSet += this.workThisRep;

		// Track first rep peak velocity for drop-off calculation
		if (this.repCount === 1) {
			this.firstRepPeakVelocity = this.peakVelocity;
		}

		// Store velocity for history
		this.velocityHistory.push(this.peakVelocity);
		if (this.velocityHistory.length > 10) {
			this.velocityHistory.shift();
		}
	}

	private calculatePower(velocity: number): number {
		// Power = Force × Velocity
		// Force ≈ mass × gravity (for vertical movement)
		const force = this.KETTLEBELL_MASS * 9.81;
		return force * velocity;
	}

	private calculateVelocityDropOff(): number {
		if (this.firstRepPeakVelocity === 0 || this.repCount < 2) {
			return 0;
		}
		const dropOff = ((this.firstRepPeakVelocity - this.peakVelocity) / this.firstRepPeakVelocity) * 100;
		return Math.max(0, dropOff);
	}

	private getStatusMessage(): string {
		switch (this.phase) {
			case SnatchPhase.IDLE:
				return this.isInSet ? 'Set complete' : 'Ready to start';
			case SnatchPhase.FOUNDATIONAL_START:
				return 'Get set...';
			case SnatchPhase.HIKE_PASS:
				return 'Hike!';
			case SnatchPhase.ACCELERATION:
				return 'Accelerate!';
			case SnatchPhase.PUNCH_THROUGH:
				return 'Punch through!';
			case SnatchPhase.LOCKOUT:
				return 'Lock it out!';
			case SnatchPhase.DROP:
				return 'Control the drop';
			case SnatchPhase.BACKSWING:
				return 'Backswing';
			case SnatchPhase.REDIRECT:
				return 'Redirect';
			default:
				return '';
		}
	}

	reset(): void {
		this.phase = SnatchPhase.IDLE;
		this.repCount = 0;
		this.isInSet = false;
		this.setStartTime = null;
		this.repStartTime = null;
		this.velocityHistory = [];
		this.peakVelocity = 0;
		this.peakPower = 0;
		this.workThisRep = 0;
		this.workThisSet = 0;
		this.firstRepPeakVelocity = 0;
		this.lockoutStartTime = null;
	}
}
