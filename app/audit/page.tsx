import type { Metadata } from "next";
import { ScreeningClient } from "../screening-client";

export const metadata: Metadata = {
  title: "AI 审核｜开源人才筛选台",
  description: "审核开源人才的公开来源、个人身份、原创贡献与 AI 能力。",
};

export default function AuditPage() {
  return <ScreeningClient />;
}
