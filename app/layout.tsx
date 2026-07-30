import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { BackToTop } from "./back-to-top";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const base = new URL(`${protocol}://${host}`);
  const imageUrl = new URL("/og.png", base).toString();

  return {
    metadataBase: base,
    title: "开源人才筛选台",
    description: "从 GitHub、GitLab 开源项目中审核并筛选个人 AI 人才。",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
    openGraph: {
      title: "开源人才筛选台",
      description: "从开源项目中，找到真正能交付的人。",
      type: "website",
      images: [{ url: imageUrl, width: 1536, height: 1024, alt: "开源人才筛选台" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "开源人才筛选台",
      description: "从开源项目中，找到真正能交付的人。",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <BackToTop />
      </body>
    </html>
  );
}
