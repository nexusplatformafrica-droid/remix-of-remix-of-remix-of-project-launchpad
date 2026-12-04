import { useState } from "react";
import posterWall from "@/assets/developer-real-movie-posters.jpg.asset.json";
import fallbackWall from "@/assets/whatsapp-movie-wall-clean.jpg";

// Resolve the public asset at its hosting origin, not an independent deployment.
const posterUrl = new URL(posterWall.url, "https://id-preview--c3303fed-6438-43d0-a9cd-88567c0d6ddc.lovable.app").href;

export function DeveloperPosterWall() {
  const [failed, setFailed] = useState(false);
  return <img src={failed ? fallbackWall : posterUrl} alt="" className="size-full object-cover" onError={() => setFailed(true)} />;
}