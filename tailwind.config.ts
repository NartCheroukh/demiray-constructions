import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}', './lib/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        primary: '#F5C400',
        accent: '#FFD000',
        black: '#111111',
        dark: '#181818',
        charcoal: '#242424',
        canvas: '#F5F5F5',
        white: '#FFFFFF',
      },
      boxShadow: {
        soft: '0 10px 30px rgba(17, 17, 17, 0.08)',
        card: '0 12px 35px rgba(17,17,17,0.08)',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
