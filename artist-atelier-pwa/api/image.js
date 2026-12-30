import * as blobSdk from "@vercel/blob";
import { hasBlobStore } from "./_lib/auth.js";

const SAFE_IMAGE_PATH = /^atelier\/images\/[a-z0-9_-]+\/[a-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i;

function mimeFromPath(pathname) {
  if (/\.png$/i.test(pathname)) return "image/png";
  if (/\.webp$/i.test(pathname)) return "image/webp";
  return "image/jpeg";
}

export async function GET(request) {
  try {
    if (!hasBlobStore()) {
      return new Response("Storage not configured", { status: 503 });
    }

    const url = new URL(request.url);
    const pathname = String(url.searchParams.get("path") || "").trim();

    if (!pathname || pathname.includes("..") || !SAFE_IMAGE_PATH.test(pathname)) {
      return new Response("Invalid image path", { status: 400 });
    }

    if (typeof blobSdk.get === "function") {
      const result = await blobSdk.get(pathname, { access: "public" });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return new Response("Image not found", { status: 404 });
      }
      return new Response(result.stream, {
        status: 200,
        headers: {
          "Content-Type": (result.blob && result.blob.contentType) || mimeFromPath(pathname),
          "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
          "CDN-Cache-Control": "public, max-age=31536000, immutable",
          "Vercel-CDN-Cache-Control": "public, max-age=31536000, immutable"
        }
      });
    }

    const listed = await blobSdk.list({ prefix: pathname, limit: 5 });
    const match = ((listed && listed.blobs) || []).find((b) => b.pathname === pathname);
    if (!match || !match.url) {
      return new Response("Image not found", { status: 404 });
    }

    const upstream = await fetch(match.url);
    if (!upstream.ok) {
      return new Response("Image fetch failed", { status: 502 });
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || mimeFromPath(pathname),
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "CDN-Cache-Control": "public, max-age=31536000, immutable",
        "Vercel-CDN-Cache-Control": "public, max-age=31536000, immutable"
      }
    });
  } catch (err) {
    console.error("GET /api/image error:", err);
    return new Response("Failed to load image", { status: 500 });
  }
}
