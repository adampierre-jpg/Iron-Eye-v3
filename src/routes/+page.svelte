<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { PoseProcessor, type PoseData } from '$lib/PoseProcessor';
	import { SnatchStateMachine, type SnatchState } from '$lib/SnatchStateMachine';
	import { CalibrationSystem } from '$lib/Calibration';
	import { VelocityTracker } from '$lib/VelocityTracker';

	let videoElement: HTMLVideoElement;
	let canvasElement: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null;

	let poseProcessor: PoseProcessor;
	let stateMachine: SnatchStateMachine;
	let calibration: CalibrationSystem;
	let velocityTracker: VelocityTracker;

	let isInitialized = false;
	let showDebug = false;
	let countdown = 0;
	let sessionState: 'idle' | 'countdown' | 'calibrating' | 'tracking' = 'idle';

	let currentState: SnatchState = {
		phase: 'IDLE' as any,
		status: 'Ready to start',
		repCount: 0,
		physics: {
			velocity: 0,
			peakVelocity: 0,
			power: 0,
			peakPower: 0,
			workThisRep: 0,
			workThisSet: 0,
			velocityDropOff: 0
		},
		isInSet: false,
		debugConditions: {
			nearFloor: false,
			elbowStraight: false,
			hipsHinged: false,
			movingUp: false,
			lockoutHold: false
		}
	};

	let trail: Array<{ x: number; y: number; alpha: number }> = [];
	const MAX_TRAIL_LENGTH = 30;

	onMount(async () => {
		try {
			// Initialize processors
			poseProcessor = new PoseProcessor();
			await poseProcessor.initialize();

			stateMachine = new SnatchStateMachine(24); // 24kg kettlebell
			calibration = new CalibrationSystem();
			velocityTracker = new VelocityTracker();

			// Setup canvas
			ctx = canvasElement.getContext('2d');

			// Request camera access
			const stream = await navigator.mediaDevices.getUserMedia({
				video: { width: 1280, height: 720, facingMode: 'user' }
			});
			videoElement.srcObject = stream;

			await new Promise((resolve) => {
				videoElement.onloadedmetadata = () => {
					videoElement.play();
					resolve(null);
				};
			});

			// Set canvas size
			canvasElement.width = videoElement.videoWidth;
			canvasElement.height = videoElement.videoHeight;

			isInitialized = true;
		} catch (error) {
			console.error('Failed to initialize:', error);
			alert('Failed to initialize camera or pose detection. Please check permissions.');
		}
	});

	onDestroy(() => {
		if (poseProcessor) {
			poseProcessor.destroy();
		}
		if (videoElement && videoElement.srcObject) {
			const stream = videoElement.srcObject as MediaStream;
			stream.getTracks().forEach((track) => track.stop());
		}
	});

	async function startSession() {
		sessionState = 'countdown';
		countdown = 5;

		const countdownInterval = setInterval(() => {
			countdown--;
			if (countdown === 0) {
				clearInterval(countdownInterval);
				sessionState = 'calibrating';
				setTimeout(() => {
					sessionState = 'tracking';
					startTracking();
				}, 1000);
			}
		}, 1000);
	}

	function startTracking() {
		requestAnimationFrame(processFrame);
	}

	async function processFrame() {
		if (sessionState !== 'tracking' || !ctx) {
			return;
		}

		const timestamp = performance.now();
		const poseData = await poseProcessor.processFrame(videoElement, timestamp);

		if (poseData) {
			// Calibrate on first frame
			if (!calibration.isCalibrationValid()) {
				calibration.calibrate(poseData);
			}

			// Use finger tip as primary tracking point, fallback to wrist
			const trackingPoint = poseData.fingerTip || poseData.rightWrist;

			if (trackingPoint && calibration.isCalibrationValid()) {
				// Update velocity tracker
				velocityTracker.updatePosition(trackingPoint, timestamp);
				const velocity = velocityTracker.calculateVelocity();
				const isMovingUp = velocityTracker.isMovingUp();

				// Calculate height and angles
				const height = calibration.getNormalizedHeight(trackingPoint, poseData);
				const elbowAngle = calculateElbowAngle(poseData);
				const hipAngle = calculateHipAngle(poseData);

				// Update state machine
				currentState = stateMachine.update(
					velocity,
					height,
					elbowAngle,
					hipAngle,
					isMovingUp,
					timestamp
				);

				// Update trail
				updateTrail(trackingPoint);

				// Draw
				drawFrame(poseData, trackingPoint);
			}
		}

		requestAnimationFrame(processFrame);
	}

	function calculateElbowAngle(poseData: PoseData): number {
		if (!poseData.rightShoulder || !poseData.rightElbow || !poseData.rightWrist) {
			return 180;
		}
		return poseProcessor.calculateAngle(
			poseData.rightShoulder,
			poseData.rightElbow,
			poseData.rightWrist
		);
	}

	function calculateHipAngle(poseData: PoseData): number {
		if (!poseData.rightShoulder || !poseData.rightHip || !poseData.rightAnkle) {
			return 180;
		}
		return poseProcessor.calculateAngle(
			poseData.rightShoulder,
			poseData.rightHip,
			poseData.rightAnkle
		);
	}

	function updateTrail(point: { x: number; y: number }) {
		trail.push({
			x: point.x * canvasElement.width,
			y: point.y * canvasElement.height,
			alpha: 1
		});

		// Fade out trail
		trail = trail.map((p) => ({ ...p, alpha: p.alpha - 0.03 })).filter((p) => p.alpha > 0);

		if (trail.length > MAX_TRAIL_LENGTH) {
			trail.shift();
		}
	}

	function drawFrame(poseData: PoseData, trackingPoint: { x: number; y: number }) {
		if (!ctx) return;

		// Clear canvas
		ctx.clearRect(0, 0, canvasElement.width, canvasElement.height);

		// Draw video (mirrored)
		ctx.save();
		ctx.scale(-1, 1);
		ctx.drawImage(videoElement, -canvasElement.width, 0, canvasElement.width, canvasElement.height);
		ctx.restore();

		// Draw trail
		ctx.strokeStyle = '#b67333';
		ctx.lineWidth = 3;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';

		for (let i = 1; i < trail.length; i++) {
			const prev = trail[i - 1];
			const curr = trail[i];

			ctx.globalAlpha = curr.alpha;
			ctx.beginPath();
			ctx.moveTo(canvasElement.width - prev.x, prev.y);
			ctx.lineTo(canvasElement.width - curr.x, curr.y);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;

		// Draw debug overlay
		if (showDebug) {
			drawDebugOverlay(poseData, trackingPoint);
		}
	}

	function drawDebugOverlay(poseData: PoseData, trackingPoint: { x: number; y: number }) {
		if (!ctx) return;

		// Draw skeleton
		ctx.strokeStyle = '#b67333';
		ctx.lineWidth = 2;

		const connections = [
			['rightShoulder', 'rightElbow'],
			['rightElbow', 'rightWrist'],
			['leftShoulder', 'leftElbow'],
			['leftElbow', 'leftWrist'],
			['rightShoulder', 'rightHip'],
			['leftShoulder', 'leftHip'],
			['rightHip', 'leftHip'],
			['rightHip', 'rightAnkle'],
			['leftHip', 'leftAnkle']
		];

		connections.forEach(([a, b]) => {
			const pointA = poseData[a as keyof PoseData] as any;
			const pointB = poseData[b as keyof PoseData] as any;

			if (pointA && pointB) {
				ctx.beginPath();
				ctx.moveTo(
					canvasElement.width - pointA.x * canvasElement.width,
					pointA.y * canvasElement.height
				);
				ctx.lineTo(
					canvasElement.width - pointB.x * canvasElement.width,
					pointB.y * canvasElement.height
				);
				ctx.stroke();
			}
		});

		// Draw tracking point
		ctx.fillStyle = '#b67333';
		ctx.beginPath();
		ctx.arc(
			canvasElement.width - trackingPoint.x * canvasElement.width,
			trackingPoint.y * canvasElement.height,
			8,
			0,
			2 * Math.PI
		);
		ctx.fill();

		// Draw angle labels
		ctx.fillStyle = '#d1d5db';
		ctx.font = '14px monospace';

		const elbowAngle = calculateElbowAngle(poseData);
		const hipAngle = calculateHipAngle(poseData);

		if (poseData.rightElbow) {
			ctx.fillText(
				`Elbow: ${elbowAngle.toFixed(0)}°`,
				canvasElement.width - poseData.rightElbow.x * canvasElement.width + 10,
				poseData.rightElbow.y * canvasElement.height
			);
		}

		if (poseData.rightHip) {
			ctx.fillText(
				`Hip: ${hipAngle.toFixed(0)}°`,
				canvasElement.width - poseData.rightHip.x * canvasElement.width + 10,
				poseData.rightHip.y * canvasElement.height
			);
		}
	}

	function recalibrate() {
		calibration.reset();
		velocityTracker.reset();
		stateMachine.reset();
	}
</script>

<div class="h-screen w-screen overflow-hidden bg-black">
	<!-- Video and Canvas Container -->
	<div class="relative h-full w-full">
		<!-- Hidden video element -->
		<video bind:this={videoElement} class="hidden" playsinline></video>

		<!-- Canvas for drawing -->
		<canvas bind:this={canvasElement} class="h-full w-full object-cover"></canvas>

		<!-- HUD Overlay -->
		<div class="absolute inset-0 pointer-events-none">
			<!-- Top Bar -->
			<div class="flex items-center justify-between p-4">
				<div class="text-2xl font-bold text-copper">Iron Eye</div>
				<button
					class="pointer-events-auto px-4 py-2 border border-gray-700 rounded-lg text-sm hover:border-copper transition-colors"
					on:click={() => (showDebug = !showDebug)}
				>
					{showDebug ? 'Hide Debug' : 'Show Debug'}
				</button>
			</div>

			<!-- Main HUD -->
			{#if sessionState === 'idle'}
				<div class="absolute inset-0 flex items-center justify-center">
					<button
						class="px-8 py-4 border-2 border-copper rounded-lg text-xl font-bold text-copper hover:bg-copper hover:text-black transition-all disabled:opacity-50"
						disabled={!isInitialized}
						on:click={startSession}
					>
						{isInitialized ? 'Start Session' : 'Initializing...'}
					</button>
				</div>
			{:else if sessionState === 'countdown'}
				<div class="absolute inset-0 flex items-center justify-center">
					<div class="text-9xl font-bold text-copper">{countdown}</div>
				</div>
			{:else if sessionState === 'calibrating'}
				<div class="absolute inset-0 flex items-center justify-center">
					<div class="text-4xl font-bold text-copper">Calibrating...</div>
				</div>
			{:else if sessionState === 'tracking'}
				<!-- Velocity Display -->
				<div class="absolute top-24 left-1/2 -translate-x-1/2">
					<div class="text-center">
						<div class="text-7xl font-bold text-copper">
							{currentState.physics.velocity.toFixed(2)}
						</div>
						<div class="text-xl text-gray-400">m/s</div>
						<div class="text-sm text-gray-500 mt-2">
							Peak: {currentState.physics.peakVelocity.toFixed(2)} m/s
						</div>
					</div>
				</div>

				<!-- Stats Panel -->
				<div class="absolute top-4 left-4 bg-gray-900 bg-opacity-90 rounded-lg p-4 space-y-2 text-sm">
					<div class="flex justify-between gap-8">
						<span class="text-gray-400">Reps:</span>
						<span class="text-copper font-bold">{currentState.repCount}</span>
					</div>
					<div class="flex justify-between gap-8">
						<span class="text-gray-400">Power:</span>
						<span class="text-white">{currentState.physics.power.toFixed(0)} W</span>
					</div>
					<div class="flex justify-between gap-8">
						<span class="text-gray-400">Peak Power:</span>
						<span class="text-white">{currentState.physics.peakPower.toFixed(0)} W</span>
					</div>
					<div class="flex justify-between gap-8">
						<span class="text-gray-400">Work (Rep):</span>
						<span class="text-white">{currentState.physics.workThisRep.toFixed(0)} J</span>
					</div>
					<div class="flex justify-between gap-8">
						<span class="text-gray-400">Work (Set):</span>
						<span class="text-white">{currentState.physics.workThisSet.toFixed(0)} J</span>
					</div>
					{#if currentState.repCount > 1}
						<div class="flex justify-between gap-8">
							<span class="text-gray-400">Velocity Drop:</span>
							<span class="text-white">{currentState.physics.velocityDropOff.toFixed(1)}%</span>
						</div>
					{/if}
				</div>

				<!-- Phase Status -->
				<div class="absolute bottom-8 left-1/2 -translate-x-1/2 text-center">
					<div class="text-sm text-gray-400 mb-1">{currentState.phase}</div>
					<div class="text-2xl font-bold text-copper">{currentState.status}</div>
				</div>

				<!-- Recalibrate Button -->
				<button
					class="pointer-events-auto absolute bottom-4 right-4 px-4 py-2 border border-gray-700 rounded-lg text-sm hover:border-copper transition-colors"
					on:click={recalibrate}
				>
					Recalibrate
				</button>

				<!-- Debug Dashboard -->
				{#if showDebug}
					<div class="absolute bottom-4 left-4 bg-gray-900 bg-opacity-90 rounded-lg p-4 space-y-1 text-xs">
						<div class="font-bold text-gray-300 mb-2">Debug Conditions</div>
						<div class:text-green-400={currentState.debugConditions.nearFloor} class:text-red-400={!currentState.debugConditions.nearFloor}>
							Near Floor: {currentState.debugConditions.nearFloor ? 'YES' : 'NO'}
						</div>
						<div class:text-green-400={currentState.debugConditions.elbowStraight} class:text-red-400={!currentState.debugConditions.elbowStraight}>
							Elbow Straight: {currentState.debugConditions.elbowStraight ? 'YES' : 'NO'}
						</div>
						<div class:text-green-400={currentState.debugConditions.hipsHinged} class:text-red-400={!currentState.debugConditions.hipsHinged}>
							Hips Hinged: {currentState.debugConditions.hipsHinged ? 'YES' : 'NO'}
						</div>
						<div class:text-green-400={currentState.debugConditions.movingUp} class:text-red-400={!currentState.debugConditions.movingUp}>
							Moving Up: {currentState.debugConditions.movingUp ? 'YES' : 'NO'}
						</div>
						<div class:text-green-400={currentState.debugConditions.lockoutHold} class:text-red-400={!currentState.debugConditions.lockoutHold}>
							Lockout Hold: {currentState.debugConditions.lockoutHold ? 'YES' : 'NO'}
						</div>
					</div>
				{/if}
			{/if}
		</div>
	</div>
</div>