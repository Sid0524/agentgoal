/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#10212b",
        mist: "#eef6f6",
        surface: "#ffffff",
        ocean: "#0d9488",
        coral: "#ff6b35",
        moss: "#2f855a",
      },
      boxShadow: {
        soft: "0 12px 30px rgba(16, 33, 43, 0.08)",
      },
      keyframes: {
        rise: {
          "0%": { opacity: 0, transform: "translateY(12px)" },
          "100%": { opacity: 1, transform: "translateY(0)" },
        },
      },
      animation: {
        rise: "rise 500ms ease-out both",
      },
    },
  },
  plugins: [],
};
