/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#0d1b17',
          900: '#142822',
          800: '#1c362e',
          700: '#26473d',
          600: '#345c50',
          100: '#e2eae6',
        },
        ivory: {
          50: '#fdfbf7',
          100: '#faf6ee',
          200: '#f3ede0',
          300: '#e8decb',
          400: '#d8cbb2',
        },
        copper: {
          700: '#7f4421',
          600: '#9c562c',
          500: '#b46a3c',
          400: '#c98254',
          100: '#f4e5d8',
        },
        ink: {
          950: '#14110e',
          900: '#1e1a16',
          700: '#4a4138',
          600: '#615549',
          500: '#786b5e',
          400: '#998c7e',
        },
      },
      fontFamily: {
        serif: ['"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', '"Book Antiqua"', 'Georgia', 'serif'],
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
      maxWidth: {
        reading: '65ch',
      },
    },
  },
  plugins: [],
};
