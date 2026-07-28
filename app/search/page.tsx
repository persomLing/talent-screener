import type { Metadata } from "next";
import { SearchClient } from "./search-client";

export const metadata: Metadata = {
  title: "人才搜索｜开源人才筛选台",
  description: "从 GitHub、GitLab 公开开源项目中搜索个人贡献者。",
};

export default function SearchPage() {
  return <SearchClient />;
}
