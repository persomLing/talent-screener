import type { Metadata } from "next";
import { ScreeningClient } from "../screening-client";

export const metadata: Metadata = {
  title: "AI 审核｜开源人才筛选台",
  description: "结合开源证据与 PDF、Markdown 简历，从技术栈、AI 能力、作品质量、工程交付、活跃度和岗位匹配多维审核人才。",
};

export default function AuditPage() {
  return <ScreeningClient />;
}
