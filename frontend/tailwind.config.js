/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#F0FDF4',
          100: '#ECFDF5',
          200: '#BBF7D0',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#16A34A',
          600: '#1A6B3A',
          700: '#14532D',
          800: '#1A6B3A',
          900: '#14532D',
        },
        accent: {
          400: '#4ADE80',
          500: '#16A34A',
          600: '#1A6B3A',
          700: '#14532D',
          800: '#14532D',
        },
        ink: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E5E7EB',
          300: '#D1D5DB',
          400: '#9CA3AF',
          500: '#6B7280',
          600: '#4B5563',
          700: '#374151',
          800: '#1F2937',
          900: '#111827',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.04)',
      },
    },
  },
  plugins: [],
}
