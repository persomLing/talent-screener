"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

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

const AUDIT_CACHE_KEY = "talent-screener:audit:v1";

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
  const detailId = `audit-detail-${result.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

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

      <button
        className="detail-toggle"
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={detailId}
      >
        {expanded ? "收起审核证据" : "查看评分与证据"}
        <span>{expanded ? "−" : "+"}</span>
      </button>

      {expanded && (
        <div className="detail-panel" id={detailId}>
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
  const [results, setResults] = useState<ScreeningResult[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [cacheReady, setCacheReady] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  const apiKeyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const cached = window.localStorage.getItem(AUDIT_CACHE_KEY);
      if (cached) {
        const value = JSON.parse(cached);
        if (typeof value.projectUrl === "string") setProjectUrl(value.projectUrl);
        if (typeof value.profileUrl === "string") setProfileUrl(value.profileUrl);
        if (typeof value.requirements === "string") setRequirements(value.requirements);
        if (typeof value.apiBase === "string") setApiBase(value.apiBase);
        if (typeof value.model === "string") setModel(value.model);
        if (typeof value.configOpen === "boolean") setConfigOpen(value.configOpen);
        if (Array.isArray(value.results)) setResults(value.results);
      }
    } catch {
      window.localStorage.removeItem(AUDIT_CACHE_KEY);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.has("project")) setProjectUrl(params.get("project") || "");
    if (params.has("profile")) setProfileUrl(params.get("profile") || "");
    setCacheReady(true);
  }, []);

  useEffect(() => {
    if (!cacheReady) return;
    try {
      window.localStorage.setItem(
        AUDIT_CACHE_KEY,
        JSON.stringify({
          projectUrl,
          profileUrl,
          requirements,
          apiBase,
          model,
          configOpen,
          results: results.slice(0, 50),
        }),
      );
    } catch {
      // API Key 从不缓存；其余审核数据超出容量时仅影响持久化。
    }
  }, [
    apiBase,
    cacheReady,
    configOpen,
    model,
    profileUrl,
    projectUrl,
    requirements,
    results,
  ]);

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
      requestAnimationFrame(() => apiKeyRef.current?.focus());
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
      const responseText = await response.text();
      let payload: any = {};
      try {
        payload = responseText ? JSON.parse(responseText) : {};
      } catch {
        throw new Error("审核服务返回了无法识别的内容，请检查接口地址或代理配置。");
      }
      if (!response.ok) throw new Error(payload.error || "审核失败，请稍后重试。");
      setResults((current) => [payload.result, ...current]);
      setProjectUrl("");
      setProfileUrl("");
      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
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
        <a className="brand brand-link" href="/search">
          <div className="brand-mark">源</div>
          <div>
            <b>开源人才筛选台</b>
            <span>Open-source Talent Review</span>
          </div>
        </a>
        <nav className="main-nav" aria-label="主导航">
          <a href="/search">人才搜索</a>
          <a className="active" href="/audit">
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

        <form
          className={`screen-form ${status === "loading" ? "is-loading" : ""}`}
          onSubmit={submit}
          aria-busy={status === "loading"}
        >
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
              onChange={(event) => {
                setProjectUrl(event.target.value);
                if (error) setError("");
              }}
              placeholder="GitHub / GitLab / Codeberg / Gitee 项目，或掘金 / CSDN文章"
              autoComplete="url"
              inputMode="url"
              disabled={status === "loading"}
            />
          </label>

          <label>
            <span>个人用户或作者地址 <small>选填，可提高归因准确度</small></span>
            <input
              type="url"
              value={profileUrl}
              onChange={(event) => {
                setProfileUrl(event.target.value);
                if (error) setError("");
              }}
              placeholder="https://github.com/username"
              autoComplete="url"
              inputMode="url"
              disabled={status === "loading"}
            />
          </label>

          <label>
            <span>本次人才要求</span>
            <textarea
              value={requirements}
              onChange={(event) => setRequirements(event.target.value)}
              rows={2}
              disabled={status === "loading"}
            />
          </label>

          <button
            className="config-toggle"
            type="button"
            onClick={() => setConfigOpen(!configOpen)}
            aria-expanded={configOpen}
            aria-controls="ai-config-panel"
            disabled={status === "loading"}
          >
            <span>
              <i className={apiKey ? "configured" : ""} />
              AI 接口配置
              <small>{apiKey ? `${model} · 已配置` : "需要地址、模型和 API Key"}</small>
            </span>
            <b>{configOpen ? "收起" : "展开"}</b>
          </button>

          {configOpen && (
            <div className="config-panel" id="ai-config-panel">
              <label>
                <span>接口地址</span>
                <input
                  type="url"
                  inputMode="url"
                  value={apiBase}
                  onChange={(event) => setApiBase(event.target.value)}
                  disabled={status === "loading"}
                />
              </label>
              <div className="config-row">
                <label>
                  <span>模型</span>
                  <input
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    disabled={status === "loading"}
                  />
                </label>
                <label>
                  <span>API Key</span>
                  <input
                    type="password"
                    ref={apiKeyRef}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="sk-…"
                    autoComplete="off"
                    disabled={status === "loading"}
                  />
                </label>
              </div>
              <p>密钥只用于本次请求，不会保存在浏览器本地。</p>
            </div>
          )}

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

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

      <section className="results-section" ref={resultsRef}>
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

        {results.length ? (
          <div className="result-list">
            {results.map((result) => (
              <ResultCard result={result} key={result.id} />
            ))}
          </div>
        ) : (
          <div className="empty-state audit-empty">
            <i aria-hidden="true" />
            <b>还没有审核记录</b>
            <span>填写项目地址并配置 AI 接口后，审核结果会显示在这里。</span>
            <small>结论将附带评分、风险与可复核证据</small>
          </div>
        )}
      </section>

      <footer>
        <span>只使用公开信息 · 不自动触达候选人 · 所有结论均可回到证据复核</span>
        <b>依据《AI 复合型人才公域寻访规则》</b>
      </footer>
    </main>
  );
}
