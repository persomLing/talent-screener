"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type GateStatus = "pass" | "fail" | "pending";

type ScreeningResult = {
  id: string;
  reviewedAt: string;
  auditType?: "project" | "resume";
  verdict: "recommended" | "watch" | "reject";
  score: number;
  level: string;
  candidate: {
    name: string;
    username: string;
    avatarUrl?: string;
    profileUrl?: string;
    projectUrl?: string;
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
  dimensions: Array<{ label: string; score: number; max: number; reason?: string }>;
  evidence: Array<{ label: string; url?: string; detail?: string }>;
};

type ResumeFile = {
  fileName: string;
  mimeType: string;
  size: number;
  contentBase64: string;
};

type AuditRecordFilter = "all" | "project" | "resume" | "recommended";

const AUDIT_CACHE_KEY = "talent-screener:audit:v1";
const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const LEGACY_DEFAULT_REQUIREMENT =
  "AI Native 产品工程师；优先 Agent、MCP、LLM 工程或金融科技交叉经验";
const PROJECT_STANDARDS = [
  ["项目价值", "15", "真实问题、目标用户与场景价值"],
  ["技术实现", "15", "架构、技术选型与核心模块质量"],
  ["工程完整度", "15", "功能闭环、测试、文档与部署"],
  ["AI 与领域能力", "15", "AI 或金融能力是否真正落地"],
  ["开源质量", "15", "许可证、README、复现与贡献友好度"],
  ["维护与演进", "10", "版本迭代、问题修复与长期维护"],
  ["问题解决", "10", "复杂问题拆解、权衡与边界处理"],
  ["岗位潜力", "5", "仅依据公开作品判断适配方向"],
] as const;
const RESUME_STANDARDS = [
  ["技术基础", "15", "语言、框架、系统设计与技术深度"],
  ["AI 工程", "15", "LLM、Agent、MCP、评测与数据工程"],
  ["经历可信度", "15", "时间线、角色、职责与证据一致性"],
  ["交付成果", "15", "本人贡献、结果指标与交付闭环"],
  ["问题解决", "10", "分析、权衡、排障与结果复盘"],
  ["职业连续性", "10", "经历衔接、投入持续性与职责成长"],
  ["学习成长", "10", "知识更新、跨域迁移与自我驱动"],
  ["岗位匹配", "10", "目标岗位、金融场景与新增要求"],
] as const;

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

function resultIdentity(result: ScreeningResult) {
  const sourceType =
    result.auditType || (result.candidate.projectUrl ? "project" : "resume");
  const profile = result.candidate.profileUrl
    ?.trim()
    .replace(/\/+$/, "")
    .toLowerCase();
  if (profile) return `${sourceType}:profile:${profile}`;

  const project = result.candidate.projectUrl
    ?.trim()
    .replace(/\/+$/, "")
    .toLowerCase();
  if (project) return `${sourceType}:project:${project}`;

  return `${sourceType}:candidate:${result.candidate.username.trim().toLowerCase()}|${result.candidate.name
    .trim()
    .toLowerCase()}`;
}

function dedupeResults(items: ScreeningResult[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = resultIdentity(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function resultSourceType(result: ScreeningResult) {
  return result.auditType ||
    (result.candidate.projectUrl ? "project" : "resume");
}

function matchesRecordFilter(
  result: ScreeningResult,
  filter: AuditRecordFilter,
) {
  if (filter === "all") return true;
  if (filter === "recommended") return result.verdict === "recommended";
  return resultSourceType(result) === filter;
}

function ResultCard({ result }: { result: ScreeningResult }) {
  const [expanded, setExpanded] = useState(true);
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
              {result.candidate.projectUrl && (
                <a href={result.candidate.projectUrl} target="_blank" rel="noreferrer">
                  项目地址 ↗
                </a>
              )}
              {result.candidate.profileUrl && (
                <a href={result.candidate.profileUrl} target="_blank" rel="noreferrer">
                  用户地址 ↗
                </a>
              )}
              {!result.candidate.projectUrl && !result.candidate.profileUrl && (
                <span className="resume-source-label">简历初筛</span>
              )}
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
          ["材料来源", result.gate.source],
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
          <span className="tag-title">风险与待核验</span>
          {result.risks.length ? (
            result.risks.map((item) => (
              <span className="tag tag-risk" key={item}>
                {item}
              </span>
            ))
          ) : (
            <span className="tag tag-neutral">
              暂无基于公开证据的明确风险
            </span>
          )}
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
                {dimension.reason && <p>{dimension.reason}</p>}
              </div>
            ))}
          </div>
          <div className="evidence">
            <span className="eyebrow">可复核证据</span>
            {result.evidence.map((item) =>
              item.url ? (
                <a href={item.url} target="_blank" rel="noreferrer" key={`${item.label}-${item.url}`}>
                  <span>{item.label}</span>
                  <small>{item.url}</small>
                  <b>↗</b>
                </a>
              ) : (
                <div className="evidence-file" key={`${item.label}-${item.detail}`}>
                  <span>{item.label}</span>
                  <small>{item.detail}</small>
                  <b>文件</b>
                </div>
              ),
            )}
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
  const [auditMode, setAuditMode] = useState<"project" | "resume">("project");
  const [projectUrl, setProjectUrl] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [requirements, setRequirements] = useState("");
  const [resumeFile, setResumeFile] = useState<ResumeFile | null>(null);
  const [resumeReading, setResumeReading] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const [apiBase, setApiBase] = useState("https://api.deepseek.com");
  const [model, setModel] = useState("deepseek-v4-flash");
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [results, setResults] = useState<ScreeningResult[]>([]);
  const [activeResultId, setActiveResultId] = useState("");
  const [auditRecordFilter, setAuditRecordFilter] =
    useState<AuditRecordFilter>("all");
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [cacheReady, setCacheReady] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const cached = window.localStorage.getItem(AUDIT_CACHE_KEY);
      if (cached) {
        const value = JSON.parse(cached);
        if (value.auditMode === "project" || value.auditMode === "resume") {
          setAuditMode(value.auditMode);
        }
        if (typeof value.projectUrl === "string") setProjectUrl(value.projectUrl);
        if (typeof value.profileUrl === "string") setProfileUrl(value.profileUrl);
        if (typeof value.requirements === "string") {
          setRequirements(
            value.requirements === LEGACY_DEFAULT_REQUIREMENT ? "" : value.requirements,
          );
        }
        const cachedApiKey = typeof value.apiKey === "string" ? value.apiKey : "";
        const isUnusedLegacyDefault =
          !cachedApiKey &&
          value.apiBase === "https://api.openai.com/v1" &&
          value.model === "gpt-5.1";
        if (!isUnusedLegacyDefault && typeof value.apiBase === "string") {
          setApiBase(value.apiBase);
        }
        if (!isUnusedLegacyDefault && typeof value.model === "string") {
          setModel(value.model);
        }
        setApiKey(cachedApiKey);
        if (typeof value.configOpen === "boolean") setConfigOpen(value.configOpen);
        if (Array.isArray(value.results)) {
          const cachedResults = dedupeResults(value.results);
          const cachedActiveId =
            typeof value.activeResultId === "string" ? value.activeResultId : "";
          setResults(cachedResults);
          setActiveResultId(
            cachedResults.some((item) => item.id === cachedActiveId)
              ? cachedActiveId
              : cachedResults[0]?.id || "",
          );
        }
      }
    } catch {
      window.localStorage.removeItem(AUDIT_CACHE_KEY);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.has("project")) {
      setAuditMode("project");
      setProjectUrl(params.get("project") || "");
    }
    if (params.has("profile")) {
      setAuditMode("project");
      setProfileUrl(params.get("profile") || "");
    }
    setCacheReady(true);
  }, []);

  useEffect(() => {
    if (!cacheReady) return;
    try {
      window.localStorage.setItem(
        AUDIT_CACHE_KEY,
        JSON.stringify({
          auditMode,
          projectUrl,
          profileUrl,
          requirements,
          apiBase,
          model,
          apiKey,
          configOpen,
          results: results.slice(0, 50),
          activeResultId,
        }),
      );
    } catch {
      // 本地存储不可用时，审核仍可继续，只是不保留配置和记录。
    }
  }, [
    auditMode,
    activeResultId,
    apiBase,
    apiKey,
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
  const recordCounts = useMemo(
    () => ({
      all: results.length,
      project: results.filter((item) => resultSourceType(item) === "project")
        .length,
      resume: results.filter((item) => resultSourceType(item) === "resume")
        .length,
      recommended: results.filter((item) => item.verdict === "recommended")
        .length,
    }),
    [results],
  );
  const filteredAuditResults = results.filter((item) =>
    matchesRecordFilter(item, auditRecordFilter),
  );
  const activeResult =
    filteredAuditResults.find((item) => item.id === activeResultId) ||
    filteredAuditResults[0];
  const activeResultIndex = activeResult
    ? filteredAuditResults.findIndex((item) => item.id === activeResult.id)
    : -1;

  function changeRecordFilter(filter: AuditRecordFilter) {
    setAuditRecordFilter(filter);
    setPendingDeleteId("");
    const firstMatch = results.find(
      (item) => matchesRecordFilter(item, filter),
    );
    setActiveResultId(firstMatch?.id || "");
  }

  function deleteAuditResult(resultId: string) {
    if (pendingDeleteId !== resultId) {
      setPendingDeleteId(resultId);
      return;
    }

    const currentIndex = filteredAuditResults.findIndex(
      (item) => item.id === resultId,
    );
    const remainingVisible = filteredAuditResults.filter(
      (item) => item.id !== resultId,
    );
    const remainingAll = results.filter((item) => item.id !== resultId);
    const nextActive =
      remainingVisible[Math.min(currentIndex, remainingVisible.length - 1)] ||
      remainingAll[0];
    setResults(remainingAll);
    if (!remainingVisible.length && remainingAll.length) {
      setAuditRecordFilter("all");
    }
    setActiveResultId(nextActive?.id || "");
    setPendingDeleteId("");
  }

  async function readResumeFile(file?: File) {
    if (!file) return;
    setError("");
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "md", "markdown", "txt"].includes(extension || "")) {
      setError("简历仅支持 PDF、Markdown 和 TXT 文件。");
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setError("简历文件不能超过 5MB。");
      return;
    }

    setResumeReading(true);
    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const value = typeof reader.result === "string" ? reader.result : "";
          const encoded = value.split(",", 2)[1];
          if (!encoded) reject(new Error("未能读取简历文件。"));
          else resolve(encoded);
        };
        reader.onerror = () => reject(new Error("未能读取简历文件。"));
        reader.readAsDataURL(file);
      });
      setResumeFile({
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        contentBase64,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能读取简历文件。");
    } finally {
      setResumeReading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (auditMode === "project" && !projectUrl.trim()) {
      setError("请填写开源项目或技术文章地址。");
      return;
    }
    if (auditMode === "resume" && !resumeFile) {
      setError("请先导入一份 PDF、Markdown 或 TXT 简历。");
      return;
    }
    setStatus("loading");
    try {
      const response = await fetch("/api/screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectUrl: auditMode === "project" ? projectUrl.trim() : undefined,
          profileUrl:
            auditMode === "project" ? profileUrl.trim() || undefined : undefined,
          requirements: requirements.trim() || undefined,
          resume: auditMode === "resume" && resumeFile
            ? {
                fileName: resumeFile.fileName,
                mimeType: resumeFile.mimeType,
                contentBase64: resumeFile.contentBase64,
              }
            : undefined,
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
      const nextResult = payload.result as ScreeningResult;
      setResults((current) => [
        nextResult,
        ...current.filter((item) => resultIdentity(item) !== resultIdentity(nextResult)),
      ]);
      setAuditRecordFilter(resultSourceType(nextResult));
      setActiveResultId(nextResult.id);
      setPendingDeleteId("");
      if (auditMode === "project") {
        setProjectUrl("");
        setProfileUrl("");
      } else {
        setResumeFile(null);
      }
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
            从项目与简历中，
            <br />
            找到真正能交付的人。
          </h1>
          <p>从技术基础、AI 工程、作品质量、工程交付、问题解决、学习成长、持续投入与岗位匹配综合审核，所有结论都说明证据和待核验项。</p>
        </div>

        <form
          className={`screen-form ${status === "loading" ? "is-loading" : ""}`}
          onSubmit={submit}
          aria-busy={status === "loading"}
        >
          <div className="form-heading audit-heading">
            <div>
              <span>{auditMode === "project" ? "项目人才审核" : "简历人才审核"}</span>
              <small>
                {auditMode === "project"
                  ? "依据公开作品与可核验证据审核，社区活跃仅作辅助参考"
                  : "依据候选人简历进行标准化初筛与风险标记"}
              </small>
            </div>
            <button
              className={`api-config-shortcut ${apiKey ? "configured" : ""}`}
              type="button"
              onClick={() => setConfigOpen(!configOpen)}
              aria-expanded={configOpen}
              aria-controls="ai-config-panel"
              disabled={status === "loading"}
            >
              <i aria-hidden="true" />
              <span>
                <b>AI 接口</b>
                <small>
                  {apiKey
                    ? `${model} · 浏览器已保存`
                    : `${model} · 使用 .env`}
                </small>
              </span>
              <em>{configOpen ? "收起" : "设置"}</em>
            </button>
          </div>

          {configOpen && (
            <div className="config-panel top-config-panel" id="ai-config-panel">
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
                  <div className="api-key-field">
                    <input
                      type={showApiKey ? "text" : "password"}
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder="留空则使用 .env"
                      autoComplete="off"
                      disabled={status === "loading"}
                    />
                    <button type="button" onClick={() => setShowApiKey((value) => !value)}>
                      {showApiKey ? "隐藏" : "显示"}
                    </button>
                  </div>
                </label>
              </div>
              <div className="config-storage-note">
                <p>
                  留空 API Key 时使用服务端 .env；填写后则使用当前浏览器配置。
                </p>
                {apiKey && (
                  <button type="button" onClick={() => setApiKey("")}>
                    清除本机密钥
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="audit-mode-tabs" role="tablist" aria-label="选择审核方式">
            <button
              type="button"
              role="tab"
              aria-selected={auditMode === "project"}
              className={auditMode === "project" ? "active" : ""}
              onClick={() => {
                setAuditMode("project");
                setError("");
              }}
              disabled={status === "loading"}
            >
              <span>项目人才审核</span>
              <small>开源项目与个人贡献证据</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={auditMode === "resume"}
              className={auditMode === "resume" ? "active" : ""}
              onClick={() => {
                setAuditMode("resume");
                setError("");
              }}
              disabled={status === "loading"}
            >
              <span>简历人才审核</span>
              <small>PDF、Markdown、TXT 简历</small>
            </button>
          </div>

          <div className="audit-form-section-title">
            <span>01</span>
            <div>
              <b>{auditMode === "project" ? "添加项目材料" : "导入候选人简历"}</b>
              <small>
                {auditMode === "project"
                  ? "项目地址必填，个人主页可提高归因准确度"
                  : "支持 PDF、Markdown 和 TXT，最大 5MB"}
              </small>
            </div>
          </div>

          {auditMode === "project" ? (
            <>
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
            </>
          ) : (
            <div
              className={`resume-upload ${draggingFile ? "is-dragging" : ""} ${resumeFile ? "has-file" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setDraggingFile(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                  setDraggingFile(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDraggingFile(false);
                void readResumeFile(event.dataTransfer.files[0]);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.md,.markdown,.txt,application/pdf,text/markdown,text/plain"
                onChange={(event) => {
                  void readResumeFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
                disabled={status === "loading" || resumeReading}
              />
              {resumeFile ? (
                <>
                  <span className="resume-file-icon" aria-hidden="true">文</span>
                  <div>
                    <b>{resumeFile.fileName}</b>
                    <small>{(resumeFile.size / 1024).toFixed(1)} KB · 已准备送审</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => setResumeFile(null)}
                    disabled={status === "loading"}
                  >
                    移除
                  </button>
                </>
              ) : (
                <>
                  <span className="resume-upload-icon" aria-hidden="true">＋</span>
                  <div>
                    <b>{resumeReading ? "正在读取简历…" : "导入候选人简历"}</b>
                    <small>拖入文件，或点击选择 PDF / Markdown / TXT</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={status === "loading" || resumeReading}
                  >
                    选择文件
                  </button>
                </>
              )}
            </div>
          )}

          <div className="audit-form-section-title">
            <span>02</span>
            <div>
              <b>
                {auditMode === "project"
                  ? "确认项目审核标准"
                  : "确认简历审核标准"}
              </b>
              <small>
                {auditMode === "project"
                  ? "侧重项目价值与开源质量，不以 Star 和履历判断"
                  : "严格核验经历、职责、成果与公开证据的一致性"}
              </small>
            </div>
          </div>

          <div className="default-standards">
            {(auditMode === "project"
              ? PROJECT_STANDARDS
              : RESUME_STANDARDS
            ).map(([label, score, description]) => (
                <div key={label}>
                  <span>{score}</span>
                  <div>
                    <b>{label}</b>
                    <small>{description}</small>
                  </div>
                </div>
              ))}
          </div>

          <div className="recommendation-threshold">
            <b>
              推荐参考线：{auditMode === "project" ? "65" : "70"} / 100
            </b>
            <span>
              {auditMode === "project"
                ? "代表作品值得进入人工沟通，不等同于录用结论"
                : "简历证据要求更严格，推荐后仍需面试核验"}
            </span>
          </div>

          <label>
            <span>新增人才要求 <small>选填，不会覆盖默认标准</small></span>
            <textarea
              value={requirements}
              onChange={(event) => setRequirements(event.target.value)}
              rows={3}
              placeholder="例如：必须有金融行情系统经验；熟悉 Python 与 Go；能独立完成 Agent 产品交付"
              disabled={status === "loading"}
            />
          </label>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <button className="primary-button" type="submit" disabled={status === "loading"}>
            {status === "loading" ? (
              <>
                <span className="spinner" />
                {auditMode === "project" ? "正在采集项目证据…" : "正在解析简历并审核…"}
              </>
            ) : (
              <>
                {auditMode === "project" ? "开始项目人才审核" : "开始简历人才审核"}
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
          <b>材料可信度</b>
          <i>→</i>
          <b>技术、AI 与问题解决</b>
          <i>→</i>
          <b>作品与交付</b>
          <i>→</i>
          <b>岗位匹配</b>
        </div>

        {results.length ? (
          <div className="audit-result-browser">
            <div className="audit-record-controls">
              <div className="audit-record-tabs" role="tablist" aria-label="审核记录类型">
                {[
                  ["all", "全部", recordCounts.all],
                  ["project", "项目审核", recordCounts.project],
                  ["resume", "简历审核", recordCounts.resume],
                  ["recommended", "推荐", recordCounts.recommended],
                ].map(([value, label, count]) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={auditRecordFilter === value}
                    className={auditRecordFilter === value ? "active" : ""}
                    onClick={() => changeRecordFilter(value as AuditRecordFilter)}
                    key={value}
                  >
                    {label}
                    <span>{count}</span>
                  </button>
                ))}
              </div>
              <small>切换只影响下方记录展示</small>
            </div>

            <div
              className="audit-result-switcher"
              role="tablist"
              aria-label="切换审核候选人"
            >
              {filteredAuditResults.map((result, index) => (
                <div
                  className={`audit-switch-card ${activeResult?.id === result.id ? "active" : ""}`}
                  key={result.id}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeResult?.id === result.id}
                    className="audit-switch-select"
                    onClick={() => {
                      setActiveResultId(result.id);
                      setPendingDeleteId("");
                    }}
                  >
                    <span className="audit-switch-index">
                      {index === 0 ? "最新" : `${index + 1}`}
                    </span>
                    <span className="audit-switch-person">
                      <b>{result.candidate.name}</b>
                      <small>
                        {resultSourceType(result) === "resume" ? "简历审核" : "项目审核"}
                        {" · "}@{result.candidate.username}
                      </small>
                    </span>
                    <strong>{result.score}</strong>
                  </button>
                  <button
                    type="button"
                    className={`audit-switch-delete ${pendingDeleteId === result.id ? "confirm" : ""}`}
                    onClick={() => deleteAuditResult(result.id)}
                    onBlur={() => {
                      if (pendingDeleteId === result.id) setPendingDeleteId("");
                    }}
                    aria-label={
                      pendingDeleteId === result.id
                        ? `确认删除 ${result.candidate.name} 的审核记录`
                        : `删除 ${result.candidate.name} 的审核记录`
                    }
                  >
                    {pendingDeleteId === result.id ? "确认删除" : "删除"}
                  </button>
                </div>
              ))}
            </div>

            <div className="audit-result-toolbar">
              <span>
                正在查看 {activeResultIndex + 1}/{filteredAuditResults.length} ·
                同一候选人再次审核会覆盖旧记录
              </span>
              <div>
                <button
                  type="button"
                  disabled={activeResultIndex <= 0}
                  onClick={() =>
                    setActiveResultId(
                      filteredAuditResults[activeResultIndex - 1]?.id || "",
                    )
                  }
                >
                  ← 上一位
                </button>
                <button
                  type="button"
                  disabled={
                    activeResultIndex < 0 ||
                    activeResultIndex >= filteredAuditResults.length - 1
                  }
                  onClick={() =>
                    setActiveResultId(
                      filteredAuditResults[activeResultIndex + 1]?.id || "",
                    )
                  }
                >
                  下一位 →
                </button>
              </div>
            </div>

            {activeResult ? (
              <ResultCard result={activeResult} key={activeResult.id} />
            ) : (
              <div className="empty-state audit-filter-empty">
                <i aria-hidden="true" />
                <b>该类型还没有审核记录</b>
                <span>可以切换到其他类型，或从上方发起一次新的审核。</span>
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state audit-empty">
            <i aria-hidden="true" />
            <b>还没有审核记录</b>
            <span>添加项目地址或导入候选人简历，配置 AI 接口后即可开始多维审核。</span>
            <small>默认标准、维度评分、风险与可复核证据都会保留</small>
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
