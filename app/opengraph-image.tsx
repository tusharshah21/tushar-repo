import { ImageResponse } from "next/og";

// Edge: the Node build of @vercel/og can't find its font on Windows.
export const runtime = "edge";
export const alt = "Tushar Shah, Full Stack Developer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Colours from tailwind.config.ts: black-100, purple, white-100.
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: "#000319",
          color: "#FFFFFF",
        }}
      >
        <div style={{ fontSize: 96, fontWeight: 700 }}>Tushar Shah</div>
        <div style={{ fontSize: 48, color: "#CBACF9", marginTop: 16 }}>
          Full Stack Developer
        </div>
        <div style={{ fontSize: 30, color: "#BEC1DD", marginTop: 64 }}>
          Ask my AI assistant at tushars.app
        </div>
      </div>
    ),
    size
  );
}
