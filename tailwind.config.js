/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Bebas Neue"', '"Noto Sans Armenian"', "Impact", "Arial Black", "sans-serif"],
        body: ["Lato", '"Noto Sans Armenian"', "Arial", "sans-serif"],
      },
      colors: {
        aei: {
          ink: "#272626",
          purple: "#7000E3",
          orange: "#EF5F10",
          paper: "#F2F2F2",
        },
        brand: {
          50: "#eff6ff",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
