"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type GateStatus = "pass" | "fail" | "pending";

type ScreeningResult = {
  id: string;
  reviewedAt: string;
  verdict: "recommended" | "watch" | "reject";
  score: number;
  level: string;
  candidate: {
    name: string;
    username: string;
    avatarUrl?: string;
    profileUrl: string;
    projectUrl: string;
    contact?: string;
    location?: string;
    chineseSignals?: string[];
  };
  gate: {
    source: GateStatus;
    individual: GateStatus;
    originality: GateStatus;
    reasons: string[];
  };
  summary: string;
  highlights: string[];
  risks: string[];
  dimensions: Array<{ label: string; score: number; max: number }>;
  evidence: Array<{ label: string; url: string }>;
};

const samples: ScreeningResult[] = [
  {
    id: "sample-1",
    reviewedAt: "示例",
    verdict: "recommended",
    score: 88,
    level: "S",
    candidate: {
      name: "林言",
      username: "linyan-labs",
      profileUrl: "https://github.com/",
      projectUrl: "https://github.com/",
      contact: "Profile 公开邮箱",
      location: "上海（公开资料）",
      chineseSignals: ["中文 README", "中文 Issue 讨论"],
    },
    gate: {
      source: "pass",
      individual: "pass",
      originality: "pass",
      reasons: ["个人账号证据充分", "开源许可证明确", "近 12 个月持续贡献"],
    },
    summary:
      "具备完整 Agent 产品交付能力，能把模型调用、工具编排、前端体验与部署串成闭环；公开讨论中有清晰的技术取舍。",
    highlights: ["MCP Server 原创项目", "一人完成前后端与部署", "中文技术表达清晰"],
    risks: ["公开项目规模尚未验证高并发场景"],
    dimensions: [
      { label: "好奇心", score: 13, max: 15 },
      { label: "技术品味", score: 17, max: 20 },
      { label: "AI 杠杆", score: 24, max: 25 },
      { label: "学习速度", score: 18, max: 20 },
      { label: "泛化能力", score: 16, max: 20 },
    ],
    evidence: [
      { label: "代表项目", url: "https://github.com/" },
      { label: "个人主页", url: "https://github.com/" },
    ],
  },
  {
    id: "sample-2",
    reviewedAt: "示例",
    verdict: "watch",
    score: 67,
    level: "B",
    candidate: {
      name: "周可",
      username: "zhouke-dev",
      profileUrl: "https://gitlab.com/",
      projectUrl: "https://gitlab.com/",
      chineseSignals: ["项目文档含中文"],
    },
    gate: {
      source: "pass",
      individual: "pass",
      originality: "pass",
      reasons: ["自然人账号", "原创仓库可归因", "活动样本偏少"],
    },
    summary:
      "工程基础扎实，近期开始进入 LLM 应用领域；已有可运行原型，但 AI 工作流沉淀与协作证据仍偏少。",
    highlights: ["TypeScript 全栈", "项目可独立部署"],
    risks: ["近一年公开活动仅 5 条", "缺少实质 PR/MR review 证据"],
    dimensions: [
      { label: "好奇心", score: 10, max: 15 },
      { label: "技术品味", score: 14, max: 20 },
      { label: "AI 杠杆", score: 13, max: 25 },
      { label: "学习速度", score: 15, max: 20 },
      { label: "泛化能力", score: 15, max: 20 },
    ],
    evidence: [
      { label: "代表项目", url: "https://gitlab.com/" },
      { label: "个人主页", url: "https://gitlab.com/" },
    ],
  },
];

const statusLabel: Record<GateStatus, string> = {
  pass: "通过",
  fail: "未通过",
  pending: "待核验",
};

function verdictLabel(verdict: ScreeningResult["verdict"]) {
  if (verdict === "recommended") return "建议优先联系";
  if (verdict === "watch") return "建议观察";
  return "不建议入库";
}

function ResultCard({ result }: { result: ScreeningResult }) {
  const [expanded, setExpanded] = useState(false);
  const verdictClass = `verdict verdict-${result.verdict}`;

  return (
    <article className="result-card">
      <div className="result-main">
        <div className="identity">
          <div className="avatar" aria-hidden="true">
            {result.candidate.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={result.candidate.avatarUrl} alt="" />
            ) : (
              result.candidate.name.slice(0, 1)
            )}
          </div>
          <div>
            <div className="name-line">
              <h3>{result.candidate.name}</h3>
              <span className="username">@{result.candidate.username}</span>
            </div>
            <div className="link-row">
              <a href={result.candidate.projectUrl} target="_blank" rel="noreferrer">
                项目地址 ↗
              </a>
              <a href={result.candidate.profileUrl} target="_blank" rel="noreferrer">
                用户地址 ↗
              </a>
            </div>
          </div>
        </div>

        <div className="score-box">
          <div className={verdictClass}>{verdictLabel(result.verdict)}</div>
          <strong>{result.score}</strong>
          <span>{result.level} 级</span>
        </div>
      </div>

      <div className="gate-strip">
        {[
          ["公开来源", result.gate.source],
          ["个人账号", result.gate.individual],
          ["原创产出", result.gate.originality],
        ].map(([label, status]) => (
          <div className="gate-item" key={label}>
            <span className={`status-dot status-${status}`} />
            <span>{label}</span>
            <b>{statusLabel[status as GateStatus]}</b>
          </div>
        ))}
      </div>

      <div className="ai-review">
        <span className="eyebrow">AI 审核结论</span>
        <p>{result.summary}</p>
      </div>

      <div className="tag-groups">
        <div>
          <span className="tag-title">亮点</span>
          {result.highlights.map((item) => (
            <span className="tag tag-positive" key={item}>
              {item}
            </span>
          ))}
        </div>
        <div>
          <span className="tag-title">风险</span>
          {result.risks.map((item) => (
            <span className="tag tag-risk" key={item}>
              {item}
            </span>
          ))}
        </div>
      </div>

      <div className="meta-grid">
        <div>
          <span>联系方式</span>
          <b>{result.candidate.contact || "未公开"}</b>
        </div>
        <div>
          <span>地区</span>
          <b>{result.candidate.location || "未知"}</b>
        </div>
        <div>
          <span>中文信息</span>
          <b>{result.candidate.chineseSignals?.join("、") || "未发现"}</b>
        </div>
        <div>
          <span>审核时间</span>
          <b>{result.reviewedAt}</b>
        </div>
      </div>

      <button className="detail-toggle" onClick={() => setExpanded(!expanded)}>
        {expanded ? "收起审核证据" : "查看评分与证据"}
        <span>{expanded ? "−" : "+"}</span>
      </button>

      {expanded && (
        <div className="detail-panel">
          <div className="dimensions">
            {result.dimensions.map((dimension) => (
              <div className="dimension" key={dimension.label}>
                <div>
                  <span>{dimension.label}</span>
                  <b>
                    {dimension.score}/{dimension.max}
                  </b>
                </div>
                <div className="bar">
                  <i style={{ width: `${(dimension.score / dimension.max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="evidence">
            <span className="eyebrow">可复核证据</span>
            {result.evidence.map((item) => (
              <a href={item.url} target="_blank" rel="noreferrer" key={`${item.label}-${item.url}`}>
                <span>{item.label}</span>
                <small>{item.url}</small>
                <b>↗</b>
              </a>
            ))}
            <ul>
              {result.gate.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </article>
  );
}

export function ScreeningClient() {
  const [projectUrl, setProjectUrl] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [requirements, setRequirements] = useState(
    "AI Native 产品工程师；优先 Agent、MCP、LLM 工程或金融科技交叉经验",
  );
  const [apiBase, setApiBase] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-5.1");
  const [apiKey, setApiKey] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [results, setResults] = useState<ScreeningResult[]>(samples);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const project = params.get("project");
    const profile = params.get("profile");
    if (project) setProjectUrl(project);
    if (profile) setProfileUrl(profile);
  }, []);

  const counts = useMemo(
    () => ({
      all: results.length,
      recommended: results.filter((item) => item.verdict === "recommended").length,
      pending: results.filter((item) => item.gate.individual === "pending").length,
    }),
    [results],
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!projectUrl.trim()) {
      setError("请先填写 GitHub 或 GitLab 项目地址。");
      return;
    }
    if (!apiKey.trim()) {
      setConfigOpen(true);
      setError("请在 AI 配置中填写 API Key 后再开始审核。");
      return;
    }

    setStatus("loading");
    try {
      const response = await fetch("/api/screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectUrl: projectUrl.trim(),
          profileUrl: profileUrl.trim() || undefined,
          requirements,
          ai: { baseUrl: apiBase.trim(), model: model.trim(), apiKey: apiKey.trim() },
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "审核失败，请稍后重试。");
      setResults((current) => [payload.result, ...current.filter((item) => !item.id.startsWith("sample-"))]);
      setProjectUrl("");
      setProfileUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "审核失败，请稍后重试。");
      setStatus("error");
      return;
    }
    setStatus("idle");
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
          <a href="/search">人才搜索</a>
          <a className="active" href="/">
            AI 审核
          </a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="section-kicker">AI 人才寻访 · 个人贡献者优先</span>
          <h1>
            从开源项目中，
            <br />
            找到真正能交付的人。
          </h1>
          <p>审核来源、自然人身份、原创贡献与活跃度，再给出有证据的 AI 中文评价。</p>
        </div>

        <form className="screen-form" onSubmit={submit}>
          <div className="form-heading">
            <div>
              <span>开始一次审核</span>
              <small>支持四个代码平台及稀土掘金、CSDN文章</small>
            </div>
            <span className="step-pill">约 30–60 秒</span>
          </div>

          <label>
            <span>开源项目或技术文章地址 <em>必填</em></span>
            <input
              type="url"
              value={projectUrl}
              onChange={(event) => setProjectUrl(event.target.value)}
              placeholder="GitHub / GitLab / Codeberg / Gitee 项目，或掘金 / CSDN文章"
              autoComplete="url"
            />
          </label>

          <label>
            <span>个人用户或作者地址 <small>选填，可提高归因准确度</small></span>
            <input
              type="url"
              value={profileUrl}
              onChange={(event) => setProfileUrl(event.target.value)}
              placeholder="https://github.com/username"
              autoComplete="url"
            />
          </label>

          <label>
            <span>本次人才要求</span>
            <textarea
              value={requirements}
              onChange={(event) => setRequirements(event.target.value)}
              rows={2}
            />
          </label>

          <button className="config-toggle" type="button" onClick={() => setConfigOpen(!configOpen)}>
            <span>
              <i className={apiKey ? "configured" : ""} />
              AI 接口配置
              <small>{apiKey ? `${model} · 已配置` : "需要地址、模型和 API Key"}</small>
            </span>
            <b>{configOpen ? "收起" : "展开"}</b>
          </button>

          {configOpen && (
            <div className="config-panel">
              <label>
                <span>接口地址</span>
                <input value={apiBase} onChange={(event) => setApiBase(event.target.value)} />
              </label>
              <div className="config-row">
                <label>
                  <span>模型</span>
                  <input value={model} onChange={(event) => setModel(event.target.value)} />
                </label>
                <label>
                  <span>API Key</span>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="sk-…"
                    autoComplete="off"
                  />
                </label>
              </div>
              <p>密钥只用于本次请求，不会保存在浏览器本地。</p>
            </div>
          )}

          {error && <div className="form-error">{error}</div>}

          <button className="primary-button" type="submit" disabled={status === "loading"}>
            {status === "loading" ? (
              <>
                <span className="spinner" />
                正在采集证据并审核…
              </>
            ) : (
              <>
                开始 AI 审核
                <span>→</span>
              </>
            )}
          </button>
        </form>
      </section>

      <section className="results-section">
        <div className="results-head">
          <div>
            <span className="section-kicker">审核结果</span>
            <h2>候选人才</h2>
          </div>
          <div className="stats">
            <span>
              <b>{counts.all}</b> 已审核
            </span>
            <span>
              <b>{counts.recommended}</b> 推荐
            </span>
            <span>
              <b>{counts.pending}</b> 待核验
            </span>
          </div>
        </div>

        <div className="policy-note">
          <span>审核顺序</span>
          <b>开源来源</b>
          <i>→</i>
          <b>自然人账号</b>
          <i>→</i>
          <b>原创与活跃</b>
          <i>→</i>
          <b>AI 能力评价</b>
        </div>

        <div className="result-list">
          {results.map((result) => (
            <ResultCard result={result} key={result.id} />
          ))}
        </div>
        {results.some((item) => item.id.startsWith("sample-")) && (
          <p className="sample-note">当前展示为效果示例；完成首次审核后，示例会自动隐藏。</p>
        )}
      </section>

      <footer>
        <span>只使用公开信息 · 不自动触达候选人 · 所有结论均可回到证据复核</span>
        <b>依据《AI 复合型人才公域寻访规则》</b>
      </footer>
    </main>
  );
}
