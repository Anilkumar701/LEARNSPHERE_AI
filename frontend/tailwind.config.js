/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Bootstrap owns the base reset now — keep Tailwind utilities/components only.
  corePlugins: { preflight: false },
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        navy: {
          50: '#eef1f9',
          100: '#d9e0f2',
          200: '#b6c3e6',
          300: '#8ba0d6',
          400: '#5f79c2',
          500: '#3f5aab',
          600: '#30488f',
          700: '#2a3b7d',
          800: '#232f63',
          900: '#1c2549',
          950: '#131a33',
        },
        brand: {
          50: '#e6fbfd',
          100: '#c0f4f9',
          200: '#8ae9f2',
          300: '#4dd8e6',
          400: '#22c3d6',
          500: '#17b6c6',
          600: '#0e9aa8',
          700: '#0d7b87',
          800: '#10616b',
          900: '#124f58',
        },
        ink: {
          50: '#f6f7f9',
          100: '#eceef2',
          200: '#d5dae3',
          300: '#b1bac9',
          400: '#8794aa',
          500: '#68778f',
          600: '#536078',
          700: '#454f63',
          800: '#3b4354',
          900: '#343b49',
          950: '#1e2430',
        },
      },
    },
  },
  plugins: [],
}
