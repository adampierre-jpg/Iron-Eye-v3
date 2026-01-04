import type { SnatchState } from './SnatchStateMachine';

export interface SessionData {
	timestamp: Date;
	reps: number;
	peakVelocity: number;
	peakPower: number;
	totalWork: number;
	velocityDropOff: number;
	kettlebellMass: number;
}

export class DataExporter {
	private sessionData: SessionData[] = [];

	recordSession(state: SnatchState, kettlebellMass: number): void {
		const data: SessionData = {
			timestamp: new Date(),
			reps: state.repCount,
			peakVelocity: state.physics.peakVelocity,
			peakPower: state.physics.peakPower,
			totalWork: state.physics.workThisSet,
			velocityDropOff: state.physics.velocityDropOff,
			kettlebellMass
		};

		this.sessionData.push(data);
	}

	async exportToNotion(notionApiKey: string, databaseId: string): Promise<boolean> {
		if (!this.sessionData.length) {
			return false;
		}

		const latestSession = this.sessionData[this.sessionData.length - 1];

		try {
			const response = await fetch('https://api.notion.com/v1/pages', {
				method: 'POST',
				headers: {
					'Authorization': `Bearer ${notionApiKey}`,
					'Content-Type': 'application/json',
					'Notion-Version': '2022-06-28'
				},
				body: JSON.stringify({
					parent: { database_id: databaseId },
					properties: {
						Date: {
							date: { start: latestSession.timestamp.toISOString() }
						},
						Reps: {
							number: latestSession.reps
						},
						'Peak Velocity (m/s)': {
							number: latestSession.peakVelocity
						},
						'Peak Power (W)': {
							number: latestSession.peakPower
						},
						'Total Work (J)': {
							number: latestSession.totalWork
						},
						'Velocity Drop (%)': {
							number: latestSession.velocityDropOff
						},
						'KB Mass (kg)': {
							number: latestSession.kettlebellMass
						}
					}
				})
			});

			return response.ok;
		} catch (error) {
			console.error('Failed to export to Notion:', error);
			return false;
		}
	}

	exportToCSV(): string {
		if (!this.sessionData.length) {
			return '';
		}

		const headers = [
			'Timestamp',
			'Reps',
			'Peak Velocity (m/s)',
			'Peak Power (W)',
			'Total Work (J)',
			'Velocity Drop (%)',
			'KB Mass (kg)'
		];

		const rows = this.sessionData.map((data) => [
			data.timestamp.toISOString(),
			data.reps,
			data.peakVelocity.toFixed(2),
			data.peakPower.toFixed(0),
			data.totalWork.toFixed(0),
			data.velocityDropOff.toFixed(1),
			data.kettlebellMass
		]);

		const csv = [
			headers.join(','),
			...rows.map((row) => row.join(','))
		].join('\n');

		return csv;
	}

	downloadCSV(filename = 'iron-eye-session.csv'): void {
		const csv = this.exportToCSV();
		if (!csv) return;

		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const link = document.createElement('a');
		const url = URL.createObjectURL(blob);

		link.setAttribute('href', url);
		link.setAttribute('download', filename);
		link.style.visibility = 'hidden';

		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
	}

	clearData(): void {
		this.sessionData = [];
	}

	getSessionCount(): number {
		return this.sessionData.length;
	}
}
