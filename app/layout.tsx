export const metadata = { title: "Camera Capture Face Stylizer", description: "Capture a photo from your camera, then stylize it" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "Inter, system-ui, Arial, sans-serif", background: "#0b0f19", color: "#e6e9f0" }}>
        {children}
      </body>
    </html>
  );
}
