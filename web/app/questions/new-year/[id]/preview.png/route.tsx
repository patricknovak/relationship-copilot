import { ImageResponse } from "next/og";
import { OG_CACHE_CONTROL } from "@/lib/edgeCache";
import { newYearQuestionById } from "@/lib/newYearQuestions";

// The picture a chat app shows when someone sends one New Year question: the
// question itself. Kept at the edge after the first request (lib/edgeCache.ts).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const found = newYearQuestionById((await params).id);
  if (!found) return new Response("Not found", { status: 404 });
  const { question, group } = found;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#fbf8f4",
          backgroundImage:
            "radial-gradient(700px 420px at 15% 0%, rgba(187,127,182,0.55) 0%, rgba(251,248,244,0) 60%), radial-gradient(640px 400px at 90% 100%, rgba(253,186,116,0.45) 0%, rgba(251,248,244,0) 60%)",
          color: "#221a22",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, color: "#74386f" }}>
          A New Year question {group.title.toLowerCase()}
        </div>
        <div style={{ display: "flex", fontSize: 80, lineHeight: 1.12, letterSpacing: "-0.03em" }}>
          {question.text.replace(/'/g, "’")}
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#4a3f49" }}>Relationship Copilot</div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": OG_CACHE_CONTROL } },
  );
}
