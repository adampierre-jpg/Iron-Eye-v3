/** @type {import('tailwindcss').Config} */
export default {
	content: ['./src/**/*.{html,js,svelte,ts}'],
	theme: {
		extend: {
			colors: {
				copper: {
					DEFAULT: '#b67333',
					light: '#c98a4a',
					dark: '#9a5e2a'
				}
			}
		}
	},
	plugins: []
};
