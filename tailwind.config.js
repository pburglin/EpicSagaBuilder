/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        night: {
          950: '#080d17',
          900: '#0c1320',
          850: '#0f1828',
          800: '#131d2f',
          700: '#1b2840',
          600: '#243147',
          500: '#31425d',
        },
        parchment: {
          50: '#f8f3e8',
          100: '#f0e9da',
          200: '#dfd5c0',
          300: '#c7baa0',
        },
        steel: {
          300: '#aebad0',
          400: '#8b9ab2',
          500: '#6c7c96',
          600: '#4e5d75',
        },
        gold: {
          300: '#ebd08f',
          400: '#e0b865',
          500: '#d4a957',
          600: '#b58b3c',
          700: '#8d6928',
        },
        amberlit: {
          400: '#f0ad58',
          500: '#d9923b',
          600: '#b8762d',
          700: '#8f591f',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        prose: ['"EB Garamond"', 'Georgia', 'serif'],
      },
      maxWidth: {
        reading: '65ch',
      },
    },
  },
  plugins: [],
};
