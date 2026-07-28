"use client";

import { FormEvent, useState } from "react";

type TalentResult = {
  id: string;
  platform: "GitHub" | "GitLab";
  name: string;
  username: string;
  avatarUrl?: string;
  profileUrl: string;
  projectName: string;
  projectUrl: string;
  description: string;
  contact?: string;
  location?: string;
  language?: string;
  stars: number;
  updatedAt: string;
  license: string;
  chineseSignals: string[];
  matchReasons: string[];
};

const examples: TalentResult[] = [
  {
    id: "example-search-1",
    platform: "GitHub",
    name: "陈墨",
    username: "chenmo-agent",
    profileUrl: "https://github.com/",
    projectName: "chenmo-agent/context-workbench",
    projectUrl: "https://github.com/",
    description: "面向长任务 Agent 的上下文整理与工具编排工作台。",
    location: "杭州",
    language: "TypeScript",
    stars: 286,
    updatedAt: new Date().toISOString(),
    license: "MIT",
    chineseSignals: ["项目简介含中文", "个人简介含中文"],
    matchReasons: ["MIT 开源许可证", "TypeScript 主要项目", "近 12 个月有更新", "发现中文公开信息"],
  },
  {
    id: "example-search-2",
    platform: "GitLab",
    name: "方舟",
    username: "fangzhou-labs",
    profileUrl: "https://gitlab.com/",
    projectName: "fangzhou-labs/local-rag",
    projectUrl: "https://gitlab.com/",
    description: "轻量、可私有部署的知识检索服务，包含评测和部署脚本。",
    language: "Python",
    stars: 94,
    updatedAt: new Date(Date.now() - 8 * 86400000).toISOString(),
    license: "Apache-2.0",
    chineseSignals: ["项目简介含中文"],
    matchReasons: ["Apache-2.0 开源许可证", "Python 项目", "近 12 个月有更新", "发现中文公开信息"],
  },
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export function SearchClient() {
  const [keywords, setKeywords] = useState("agent MCP LLM");
  const [platform, setPlatform] = useState("all");
  const [language, setLanguage] = useState("");
  const [activeWithin, setActiveWithin] = useState("12");
  const [chineseOnly, setChineseOnly] = useState(false);
  const [sort, setSort] = useState("updated");
  const [results, setResults] = useState<TalentResult[]>(examples);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywords,
          platform,
          language,
          activeWithin: Number(activeWithin),
          chineseOnly,
          sort,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "搜索失败，请稍后重试。");
      setResults(payload.results);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "搜索失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand brand-link" href="/">
          <div className="brand-mark">源</div>
          <div>
            <b>开源人才筛选台</b>
            <span>Open-source Talent Review</span>
          </div>
        </a>
        <nav className="main-nav" aria-label="主导航">
          <a className="active" href="/search">
            人才搜索
          </a>
          <a href="/">AI 审核</a>
        </nav>
      </header>

      <section className="search-hero">
        <div>
          <span className="section-kicker">Talent Discovery</span>
          <h1>先找到人，再审核人。</h1>
          <p>从公开开源项目中搜索个人贡献者。组织、公司、机器人和无明确许可证的项目不会进入结果。</p>
        </div>

        <form className="search-box" onSubmit={search}>
          <div className="keyword-row">
            <label>
              <span>想找什么人才</span>
              <input
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                placeholder="例如：MCP server、金融 AI、vLLM"
              />
            </label>
            <button className="search-button" type="submit" disabled={loading}>
              {loading ? <span className="spinner" /> : "搜索人才"}
            </button>
          </div>

          <div className="filter-row">
            <label>
              <span>平台</span>
              <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
                <option value="all">GitHub + GitLab</option>
                <option value="github">仅 GitHub</option>
                <option value="gitlab">仅 GitLab</option>
              </select>
            </label>
            <label>
              <span>主要语言</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="">不限语言</option>
                <option value="TypeScript">TypeScript</option>
                <option value="Python">Python</option>
                <option value="Java">Java</option>
                <option value="Go">Go</option>
                <option value="Rust">Rust</option>
                <option value="JavaScript">JavaScript</option>
              </select>
            </label>
            <label>
              <span>最近活跃</span>
              <select value={activeWithin} onChange={(event) => setActiveWithin(event.target.value)}>
                <option value="3">3 个月内</option>
                <option value="6">6 个月内</option>
                <option value="12">12 个月内</option>
                <option value="24">24 个月内</option>
              </select>
            </label>
            <label>
              <span>排序</span>
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="updated">最近更新</option>
                <option value="stars">项目热度</option>
              </select>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={chineseOnly}
                onChange={(event) => setChineseOnly(event.target.checked)}
              />
              <span>仅看有中文信息</span>
            </label>
          </div>
          {error && <div className="form-error">{error}</div>}
        </form>
      </section>

      <section className="search-results">
        <div className="search-results-head">
          <div>
            <span className="section-kicker">个人贡献者</span>
            <h2>{searched ? `找到 ${results.length} 位候选人` : "搜索结果预览"}</h2>
          </div>
          <div className="result-rule">
            <span className="status-dot status-pass" />
            已过滤组织、公司、Bot 与非开源项目
          </div>
        </div>

        {results.length ? (
          <div className="talent-grid">
            {results.map((talent) => {
              const auditUrl = `/?project=${encodeURIComponent(talent.projectUrl)}&profile=${encodeURIComponent(talent.profileUrl)}`;
              return (
                <article className="talent-card" key={talent.id}>
                  <div className="talent-top">
                    <div className="identity">
                      <div className="avatar">
                        {talent.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={talent.avatarUrl} alt="" />
                        ) : (
                          talent.name.slice(0, 1)
                        )}
                      </div>
                      <div>
                        <h3>{talent.name}</h3>
                        <span>
                          {talent.platform} · @{talent.username}
                        </span>
                      </div>
                    </div>
                    {talent.chineseSignals.length > 0 && <b className="cn-badge">中文信息</b>}
                  </div>

                  <div className="project-block">
                    <a href={talent.projectUrl} target="_blank" rel="noreferrer">
                      {talent.projectName} ↗
                    </a>
                    <p>{talent.description}</p>
                    <div className="repo-meta">
                      <span>{talent.language || "多语言"}</span>
                      <span>★ {talent.stars}</span>
                      <span>{talent.license}</span>
                      <span>{formatDate(talent.updatedAt)} 更新</span>
                    </div>
                  </div>

                  <div className="match-block">
                    <span className="eyebrow">匹配依据</span>
                    <ul>
                      {talent.matchReasons.slice(0, 4).map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="talent-contact">
                    <div>
                      <span>联系方式</span>
                      <b>{talent.contact || "未公开"}</b>
                    </div>
                    <div>
                      <span>地区</span>
                      <b>{talent.location || "未知"}</b>
                    </div>
                  </div>

                  <div className="talent-actions">
                    <a href={talent.profileUrl} target="_blank" rel="noreferrer">
                      查看用户
                    </a>
                    <a className="audit-action" href={auditUrl}>
                      送去 AI 审核 →
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <b>没有找到符合全部条件的个人贡献者</b>
            <span>可以放宽中文信息、语言或活跃时间条件后重试。</span>
          </div>
        )}

        {!searched && <p className="sample-note">当前是页面效果示例，首次搜索后会显示真实公开结果。</p>}
      </section>

      <footer>
        <span>搜索只负责发现个人贡献者，最终是否入库以 AI 审核页的证据结论为准。</span>
        <a href="/">进入 AI 审核 →</a>
      </footer>
    </main>
  );
}
