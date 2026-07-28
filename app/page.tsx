import type { Metadata } from "next";
import { ScreeningClient } from "./screening-client";

export const metadata: Metadata = {
  title: "开源人才筛选台",
  description: "从 GitHub、GitLab 开源项目中审核并筛选个人 AI 人才。",
};

export default function Home() {
  return <ScreeningClient />;
}
