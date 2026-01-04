# Iron Eye - Kettlebell Snatch VBT App

Precision velocity-based training (VBT) app for kettlebell snatch using computer vision and real-time physics calculations.

## Features

- **Real-time Tracking**: MediaPipe Holistic with finger tip tracking for precise velocity measurement
- **Phase Detection**: Automatic detection of snatch phases (Hike Pass → Acceleration → Punch Through → Lockout → Drop)
- **Physics Metrics**: Live calculation of velocity, power, work, and velocity drop-off
- **Visual Feedback**: Copper-accented dark UI with velocity trail and debug overlay
- **Auto Set Detection**: Intelligent start/end detection with automatic calibration
- **Data Export**: Export session data to CSV or Notion

## Tech Stack

- **Framework**: SvelteKit + TypeScript
- **Computer Vision**: MediaPipe Tasks Vision (Pose + Hand tracking)
- **Styling**: Tailwind CSS with custom copper palette (#b67333)
- **Deployment**: Vercel-ready

## Getting Started

### Prerequisites

- Node.js 18+
- Webcam access
- Modern browser (Chrome/Edge recommended for best performance)

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

Navigate to `http://localhost:5173` and allow camera access.

### Build

```bash
npm run build
npm run preview
```

### Deploy to Vercel

```bash
vercel deploy
```

Or connect your GitHub repo to Vercel for automatic deployments.

## Usage

1. **Start Session**: Click "Start Session" to begin
2. **Calibration**: Stand still for 5 seconds for automatic height calibration
3. **Train**: Perform kettlebell snatches - the app will automatically track reps and metrics
4. **Debug Mode**: Toggle "Show Debug" to see skeleton overlay and condition checks
5. **Recalibrate**: Click "Recalibrate" button if tracking becomes inaccurate

## Architecture

### Core Components

- **SnatchStateMachine**: Phase detection and state transitions
- **PoseProcessor**: MediaPipe integration for pose and hand tracking
- **CalibrationSystem**: Height normalization (ankle-to-nose + head offset)
- **VelocityTracker**: Velocity calculation from position history
- **KalmanFilter**: Smoothing for tracking data
- **DataExporter**: Session data export (CSV/Notion)

### Tracking Variants

Current implementation uses **MediaPipe Holistic with Finger Tracking**:
- Primary tracking point: Middle finger tip (index 12)
- Fallback: Right wrist
- Full body pose for phase detection
- Kalman filtering for smoothness

## Metrics

- **Velocity**: Real-time and peak (m/s)
- **Power**: Live and peak power output (watts)
- **Work**: Per-rep and total set work (joules)
- **Velocity Drop-Off**: Fatigue indicator (%)
- **Rep Count**: Auto-detected reps

## Configuration

Edit `src/lib/SnatchStateMachine.ts` to adjust:
- Kettlebell mass (default 24kg)
- Phase transition thresholds
- Lockout hold duration

## Performance

- Pose detection: ~30 FPS
- Hand tracking: Gated to active phases only
- Kalman filtering: Reduces jitter while maintaining responsiveness

## Future Enhancements

- Multiple tracking variants (YOLO, RT-DETR object tracking)
- Form analysis and coaching cues
- Progressive overload recommendations
- Historical trend analysis

## License

MIT

---

**Excellence in every rep.**
