/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        vester: {
          blue: '#050505',
          green: '#333333',
          lime: '#888888',
          pale: '#F5F5F5',
          ink: '#050505',
          muted: '#888888',
          canvas: '#FFFFFF',
          line: '#E5E5E5',
          night: '#F5F5F5',
          card: '#FFFFFF',
          'card-soft': '#F5F5F5',
          cyan: '#666666',
          orange: '#666666',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Poppins', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 16px 40px rgba(5, 5, 5, .055)',
        soft: '0 3px 14px rgba(5, 5, 5, .035)',
      },
      borderRadius: {
        card: '1.125rem',
      },
    },
  },
  plugins: [],
}
