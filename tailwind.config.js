/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
      colors: {
        stone: { 50: '#FAF9F6', 100: '#F7F6F2', 200: '#E8E6DF', 300: '#D9D6CC', 400: '#7A7F7B', 500: '#6B706C', 600: '#58635D', 700: '#414A45' },
        slate: { 900: '#1C1E1D' },
        emerald: { 50: '#F2F4F0', 200: '#D3DDD5', 300: '#B8C9BF', 600: '#1A4332', 700: '#1A4332', 800: '#143527' },
      },
    },
  },
  plugins: [],
};
