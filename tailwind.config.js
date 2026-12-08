/** @type {import('tailwindcss').Config} */
// Colours resolve to CSS variables (css/theme.css) so the whole app can switch
// between the night (stadium) and day themes with one attribute on <html>.
const shades = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];
const palette = (name) => Object.fromEntries(shades.map(s => [s, `rgb(var(--c-${name}-${s}) / <alpha-value>)`]));
const names = ['slate', 'amber', 'blue', 'emerald', 'green', 'indigo', 'orange', 'red', 'rose', 'yellow'];

module.exports = {
  content: ['./index.html', './js/**/*.js'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      black: '#000',
      white: 'rgb(var(--c-white) / <alpha-value>)',
      ...Object.fromEntries(names.map(n => [n, palette(n)]))
    },
    extend: {}
  },
  plugins: []
};
