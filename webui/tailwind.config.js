/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Segoe UI Variable"',
          '"Segoe UI"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Noto Sans"',
          'sans-serif',
        ],
        mono: [
          '"Cascadia Mono"',
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'monospace',
        ],
      },
      colors: {
        sela: {
          50: '#eef4ff',
          100: '#dce7fe',
          200: '#bfd3fe',
          300: '#93b4fc',
          400: '#6090fa',
          500: '#3b6ef6',
          600: '#2554eb',
          700: '#1d4ed8',
          800: '#1e3fa8',
          900: '#1e3584',
        },
      },
      keyframes: {
        waveBar: {
          '0%, 100%': { transform: 'scaleY(0.32)' },
          '50%': { transform: 'scaleY(1)' },
        },
        slideInLeft: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'wave-1': 'waveBar 1s ease-in-out infinite 0s',
        'wave-2': 'waveBar 1s ease-in-out infinite 0.15s',
        'wave-3': 'waveBar 1s ease-in-out infinite 0.3s',
        'wave-4': 'waveBar 1s ease-in-out infinite 0.45s',
        'wave-5': 'waveBar 1s ease-in-out infinite 0.6s',
        'slide-in-left': 'slideInLeft 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
        'fade-in': 'fadeIn 0.25s ease-out',
      },
    },
  },
  plugins: [],
}
