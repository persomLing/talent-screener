"use client";

import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

type TalentResult = {
  id: string;
  platform: "GitHub" | "GitLab" | "Codeberg" | "Gitee" | "稀土掘金" | "CSDN";
  sourceType: "code" | "article";
  name: string;
  username: string;
  avatarUrl?: string;
  profileUrl: string;
  blogUrl?: string;
  blogSource?: "稀土掘金" | "CSDN";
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
  financeSignals: string[];
  matchReasons: string[];
};

type SearchCriteria = {
  keywords: string;
  platforms: string[];
  languages: string[];
  activeWithin: string;
  chineseOnly: boolean;
  sort: string;
};

const platformOptions = [
  ["github", "GitHub"],
  ["gitlab", "GitLab"],
  ["codeberg", "Codeberg"],
  ["gitee", "Gitee"],
  ["juejin", "稀土掘金"],
  ["csdn", "CSDN"],
] as const;

const SEARCH_CACHE_KEY = "talent-screener:search:v1";
const activityOptions = [
  ["3", "3 个月内"],
  ["6", "6 个月内"],
  ["12", "12 个月内"],
  ["24", "24 个月内"],
] as const;
const sortOptions = [
  ["updated", "最近更新"],
  ["stars", "项目热度"],
] as const;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function criteriaSignature(criteria: SearchCriteria) {
  return JSON.stringify({
    ...criteria,
    platforms: [...criteria.platforms].sort(),
    languages: [...criteria.languages].sort(),
  });
}

function talentIdentity(talent: TalentResult) {
  const profile = talent.profileUrl.trim().replace(/\/+$/, "").toLowerCase();
  return profile || `${talent.platform}:${talent.username.trim().toLowerCase()}`;
}

function dedupeTalents(items: TalentResult[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = talentIdentity(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function SingleSelectMenu({
  value,
  options,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: string;
  options: ReadonlyArray<readonly [string, string]>;
  disabled: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex(([optionValue]) => optionValue === value),
  );
  const selectedLabel = options[selectedIndex]?.[1] || "请选择";

  useEffect(() => {
    if (!open) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    requestAnimationFrame(() => optionRefs.current[selectedIndex]?.focus());
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, selectedIndex]);

  function choose(nextValue: string) {
    onChange(nextValue);
    setOpen(false);
  }

  function handleOptionKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (index + direction + options.length) % options.length;
    optionRefs.current[nextIndex]?.focus();
  }

  return (
    <div
      className={`single-select ${open ? "is-open" : ""}`}
      ref={rootRef}
    >
      <button
        className="platform-trigger single-select-trigger"
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${ariaLabel}：${selectedLabel}`}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selectedLabel}</span>
        <i aria-hidden="true" />
      </button>
      {open && (
        <div
          className="single-select-menu"
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map(([optionValue, label], index) => {
            const selected = optionValue === value;
            return (
              <button
                type="button"
                role="option"
                aria-selected={selected}
                className={selected ? "selected" : ""}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                onClick={() => choose(optionValue)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
                key={optionValue}
              >
                <span>{label}</span>
                <b aria-hidden="true">{selected ? "✓" : ""}</b>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SearchClient() {
  const [keywords, setKeywords] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(
    platformOptions.map(([value]) => value),
  );
  const [languages, setLanguages] = useState<string[]>([]);
  const [activeWithin, setActiveWithin] = useState("12");
  const [chineseOnly, setChineseOnly] = useState(true);
  const [sort, setSort] = useState("updated");
  const [results, setResults] = useState<TalentResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [viewPage, setViewPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [lastSubmittedCriteria, setLastSubmittedCriteria] = useState<SearchCriteria | null>(null);
  const [resultPlatforms, setResultPlatforms] = useState<TalentResult["platform"][]>([]);
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  const [cacheReady, setCacheReady] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);
  const platformMenuRef = useRef<HTMLDivElement>(null);
  const blogQuery = encodeURIComponent(
    `${keywords.trim() || "AI 量化"} 金融 投资 开源`,
  );

  useEffect(() => {
    try {
      const cached = window.localStorage.getItem(SEARCH_CACHE_KEY);
      if (cached) {
        const value = JSON.parse(cached);
        if (typeof value.keywords === "string") setKeywords(value.keywords);
        if (Array.isArray(value.platforms)) setPlatforms(value.platforms);
        if (Array.isArray(value.languages)) setLanguages(value.languages);
        if (typeof value.activeWithin === "string") setActiveWithin(value.activeWithin);
        if (typeof value.chineseOnly === "boolean") setChineseOnly(value.chineseOnly);
        if (typeof value.sort === "string") setSort(value.sort);
        if (Array.isArray(value.results)) setResults(dedupeTalents(value.results));
        if (typeof value.searched === "boolean") setSearched(value.searched);
        if (Number.isFinite(value.page)) setPage(value.page);
        if (Number.isFinite(value.viewPage)) setViewPage(value.viewPage);
        if (typeof value.hasMore === "boolean") setHasMore(value.hasMore);
        if (value.lastSubmittedCriteria) setLastSubmittedCriteria(value.lastSubmittedCriteria);
      }
    } catch {
      window.localStorage.removeItem(SEARCH_CACHE_KEY);
    } finally {
      setCacheReady(true);
    }
  }, []);

  useEffect(() => {
    if (!cacheReady) return;
    try {
      window.localStorage.setItem(
        SEARCH_CACHE_KEY,
        JSON.stringify({
          keywords,
          platforms,
          languages,
          activeWithin,
          chineseOnly,
          sort,
          results: results.slice(0, 120),
          searched,
          page,
          viewPage,
          hasMore,
          lastSubmittedCriteria,
        }),
      );
    } catch {
      // 搜索仍可继续使用，只是不保留超出浏览器容量的数据。
    }
  }, [
    activeWithin,
    cacheReady,
    chineseOnly,
    hasMore,
    keywords,
    languages,
    lastSubmittedCriteria,
    page,
    platforms,
    results,
    searched,
    sort,
    viewPage,
  ]);

  useEffect(() => {
    if (!platformMenuOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (
        platformMenuRef.current &&
        !platformMenuRef.current.contains(event.target as Node)
      ) {
        setPlatformMenuOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setPlatformMenuOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [platformMenuOpen]);

  function toggleLanguage(language: string) {
    setLanguages((current) =>
      current.includes(language)
        ? current.filter((item) => item !== language)
        : [...current, language],
    );
  }

  function togglePlatform(platform: string) {
    setPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform],
    );
  }

  const draftCriteria: SearchCriteria = {
    keywords,
    platforms,
    languages,
    activeWithin,
    chineseOnly,
    sort,
  };
  const criteriaDirty =
    searched &&
    lastSubmittedCriteria !== null &&
    criteriaSignature(draftCriteria) !== criteriaSignature(lastSubmittedCriteria);
  const availableResultPlatforms = [
    ...new Set(results.map((talent) => talent.platform)),
  ];
  const filteredResults = resultPlatforms.length
    ? results.filter((talent) => resultPlatforms.includes(talent.platform))
    : results;
  const totalViewPages = Math.max(1, Math.ceil(filteredResults.length / 6));
  const safeViewPage = Math.min(viewPage, totalViewPages);
  const visibleResults = filteredResults.slice(
    (safeViewPage - 1) * 6,
    safeViewPage * 6,
  );

  function toggleResultPlatform(platform: TalentResult["platform"]) {
    setViewPage(1);
    setResultPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform],
    );
  }

  async function runSearch(targetPage: number, reuseSubmittedCriteria: boolean) {
    const criteria = reuseSubmittedCriteria
      ? lastSubmittedCriteria ?? draftCriteria
      : draftCriteria;
    if (!criteria.platforms.length) {
      setError("请至少选择一个搜索平台。");
      return;
    }
    setError("");
    setLoading(true);
    setPlatformMenuOpen(false);
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...criteria,
          activeWithin: Number(criteria.activeWithin),
          page: targetPage,
        }),
      });
      const responseText = await response.text();
      let payload: any = {};
      try {
        payload = responseText ? JSON.parse(responseText) : {};
      } catch {
        throw new Error("搜索服务返回了无法识别的内容，请检查网络或代理配置。");
      }
      if (!response.ok) throw new Error(payload.error || "搜索失败，请稍后重试。");
      const incoming = Array.isArray(payload.results) ? payload.results : [];
      const nextResults =
        targetPage === 1
          ? dedupeTalents(incoming)
          : dedupeTalents([...results, ...incoming]);
      setResults(nextResults);
      setViewPage(
        targetPage === 1 ? 1 : Math.max(1, Math.ceil(nextResults.length / 6)),
      );
      if (targetPage === 1) setResultPlatforms([]);
      if (!reuseSubmittedCriteria) {
        setLastSubmittedCriteria(criteria);
      }
      setSearched(true);
      setPage(targetPage);
      setHasMore(Boolean(payload.meta?.hasMore));
    } catch (err) {
      setError(err instanceof Error ? err.message : "搜索失败，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    await runSearch(1, false);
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
          <a className="active" href="/search">
            人才搜索
          </a>
          <a href="/audit">AI 审核</a>
        </nav>
      </header>

      <section className="search-hero">
        <div>
          <span className="section-kicker">Talent Discovery</span>
          <h1>先找到人，再审核人。</h1>
          <p>同时搜索代码平台和中文技术内容平台：底层默认检索基金、投顾、量化、财富管理、投资、FinTech、Portfolio 等金融主题。</p>
        </div>

        <form
          className={`search-box ${loading ? "searching" : ""}`}
          onSubmit={search}
          aria-busy={loading}
        >
          <div className="keyword-row">
            <label>
              <span>想找什么人才</span>
              <input
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                disabled={loading}
                placeholder="可选：MCP、Agent、vLLM、React（留空则只按金融词库）"
              />
            </label>
          </div>

          <div className="filter-row">
            <div className="platform-field">
              <span>平台（可多选）</span>
              <div
                className={`platform-multiselect ${platformMenuOpen ? "is-open" : ""}`}
                ref={platformMenuRef}
              >
                <button
                  className="platform-trigger"
                  type="button"
                  disabled={loading}
                  aria-haspopup="dialog"
                  aria-expanded={platformMenuOpen}
                  onClick={() => setPlatformMenuOpen((current) => !current)}
                >
                  <span>
                    {platforms.length === platformOptions.length
                      ? "全部平台"
                      : platforms.length === 0
                        ? "请选择平台"
                        : platforms.length <= 2
                          ? platformOptions
                              .filter(([value]) => platforms.includes(value))
                              .map(([, label]) => label)
                              .join("、")
                          : `已选 ${platforms.length} 个平台`}
                  </span>
                  {platforms.length > 0 && platforms.length < platformOptions.length && (
                    <b>{platforms.length}</b>
                  )}
                  <i aria-hidden="true" />
                </button>
                {platformMenuOpen && (
                  <div className="platform-menu" role="dialog" aria-label="选择搜索平台">
                    <div className="platform-menu-head">
                      <div>
                        <b>选择搜索平台</b>
                        <span>可同时选择多个来源</span>
                      </div>
                      <span>{platforms.length} / {platformOptions.length}</span>
                    </div>
                    <div className="platform-menu-actions">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setPlatforms(platformOptions.map(([value]) => value))}
                      >
                        全选
                      </button>
                      <button type="button" disabled={loading} onClick={() => setPlatforms([])}>
                        清空
                      </button>
                    </div>
                    <div className="platform-menu-list">
                      {platformOptions.map(([value, label]) => {
                        const selected = platforms.includes(value);
                        return (
                          <button
                            type="button"
                            aria-pressed={selected}
                            className={selected ? "selected" : ""}
                            disabled={loading}
                            onClick={() => togglePlatform(value)}
                            key={value}
                          >
                            <span className="platform-check" aria-hidden="true">
                              {selected ? "✓" : ""}
                            </span>
                            <span>{label}</span>
                            <small>{selected ? "已选择" : "点击选择"}</small>
                          </button>
                        );
                      })}
                    </div>
                    <div className="platform-menu-foot">
                      <span>选择后不会立即搜索</span>
                      <button type="button" onClick={() => setPlatformMenuOpen(false)}>
                        完成
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <label>
              <span>最近活跃</span>
              <SingleSelectMenu
                value={activeWithin}
                options={activityOptions}
                disabled={loading}
                ariaLabel="最近活跃"
                onChange={setActiveWithin}
              />
            </label>
            <label>
              <span>排序</span>
              <SingleSelectMenu
                value={sort}
                options={sortOptions}
                disabled={loading}
                ariaLabel="排序"
                onChange={setSort}
              />
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={chineseOnly}
                disabled={loading}
                onChange={(event) => setChineseOnly(event.target.checked)}
              />
              <span>仅看有中文信息</span>
            </label>
          </div>
          <div className="multi-filter">
            <span>编程语言（可多选）</span>
            <div>
              {["TypeScript", "Python", "Java", "Go", "Rust", "JavaScript", "C++", "Kotlin"].map(
                (language) => (
                  <button
                    type="button"
                    disabled={loading}
                    className={languages.includes(language) ? "selected" : ""}
                    onClick={() => toggleLanguage(language)}
                    key={language}
                  >
                    {language}
                  </button>
                ),
              )}
              <button
                type="button"
                disabled={loading}
                className={languages.length === 0 ? "selected" : ""}
                onClick={() => setLanguages([])}
              >
                不限
              </button>
            </div>
          </div>
          <div className="finance-dictionary">
            <span>金融底层词库</span>
            <div>
              {["基金 / Fund", "投顾 / Wealth", "量化 / Quant", "投资 / Investment", "回测 / Backtest", "FinTech"].map(
                (item) => (
                  <b key={item}>{item}</b>
                ),
              )}
            </div>
            <small>始终启用</small>
          </div>
          <div className="blog-sources">
            <div>
              <span>中文内容补充源</span>
              <small>用于验证中文表达与个人技术沉淀，不替代开源项目证据</small>
            </div>
            <a
              href={`https://juejin.cn/search?query=${blogQuery}`}
              target="_blank"
              rel="noreferrer"
            >
              稀土掘金搜索 ↗
            </a>
            <a
              href={`https://so.csdn.net/so/search?q=${blogQuery}`}
              target="_blank"
              rel="noreferrer"
            >
              CSDN 搜索 ↗
            </a>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="search-actions">
            <div className={`search-action-note ${criteriaDirty ? "changed" : ""}`}>
              <b>
                {criteriaDirty
                  ? "筛选条件已修改"
                  : searched
                    ? "当前显示上一次搜索结果"
                    : "准备好后再发起查询"}
              </b>
              <span>
                {criteriaDirty
                  ? "修改不会自动查询，点击“搜索人才”后才会替换当前结果。"
                  : "只有点击“搜索人才”才会请求平台数据。"}
              </span>
            </div>
            <button className="search-button" type="submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner" />
                  搜索中
                </>
              ) : (
                "搜索人才"
              )}
            </button>
          </div>
        </form>
      </section>

      <section className="search-results" ref={resultsRef}>
        {loading && (
          <div className="search-transition" role="status" aria-live="polite">
            <div className="transition-copy">
              <span className="transition-orbit" aria-hidden="true">
                <i />
              </span>
              <div>
                <b>正在扩大候选池</b>
                <small>筛选条件已锁定，本轮完成后可继续调整</small>
              </div>
            </div>
            <div className="transition-stages">
              <span className="active">检索金融项目</span>
              <span>识别个人贡献者</span>
              <span>整理公开证据</span>
            </div>
            <div className="transition-track">
              <i />
            </div>
          </div>
        )}
        <div className="search-results-head">
          <div>
            <span className="section-kicker">个人贡献者</span>
            <h2>
              {searched
                ? resultPlatforms.length
                  ? `第 ${safeViewPage} 页 · 显示 ${visibleResults.length} / ${filteredResults.length} 位`
                  : `第 ${safeViewPage} 页 · 已缓存 ${results.length} 位候选人`
                : "等待开始搜索"}
            </h2>
          </div>
          <div className="result-rule">
            <span className="status-dot status-pass" />
            代码项目与个人技术作者分开标记
          </div>
        </div>

        {results.length > 0 && (
          <div className="result-platform-filter">
            <div>
              <b>按结果平台筛选</b>
              <span>仅筛选当前结果，不会重新请求数据</span>
            </div>
            <div className="result-platform-options" role="group" aria-label="按结果平台筛选">
              <button
                type="button"
                className={resultPlatforms.length === 0 ? "selected" : ""}
                onClick={() => {
                  setResultPlatforms([]);
                  setViewPage(1);
                }}
              >
                全部 <span>{results.length}</span>
              </button>
              {availableResultPlatforms.map((platform) => (
                <button
                  type="button"
                  className={resultPlatforms.includes(platform) ? "selected" : ""}
                  aria-pressed={resultPlatforms.includes(platform)}
                  onClick={() => toggleResultPlatform(platform)}
                  key={platform}
                >
                  {platform}
                  <span>
                    {results.filter((talent) => talent.platform === platform).length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {searched && (totalViewPages > 1 || hasMore) && (
          <nav className="results-pagination" aria-label="人才搜索结果分页">
            <div>
              <b>已加载 {results.length} 位候选人</b>
              <span>每页最多 6 位，上一页读取缓存且不重复请求</span>
            </div>
            <div>
              <button
                type="button"
                disabled={loading || safeViewPage <= 1}
                onClick={() => setViewPage((current) => Math.max(1, current - 1))}
              >
                ← 上一页
              </button>
              <span>{safeViewPage} / {totalViewPages}</span>
              <button
                type="button"
                disabled={
                  loading || (safeViewPage >= totalViewPages && !hasMore)
                }
                onClick={() => {
                  if (safeViewPage < totalViewPages) {
                    setViewPage((current) => current + 1);
                  } else {
                    void runSearch(page + 1, true);
                  }
                }}
              >
                {loading
                  ? "正在搜索更多…"
                  : safeViewPage < totalViewPages
                    ? "下一页 →"
                    : "搜索更多候选人 →"}
              </button>
            </div>
          </nav>
        )}

        {results.length ? (
          <div className="talent-grid">
            {visibleResults.map((talent) => {
              const auditUrl = `/audit?project=${encodeURIComponent(talent.projectUrl)}&profile=${encodeURIComponent(talent.profileUrl)}`;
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
                    <div className="source-badges">
                      <b className={talent.sourceType === "article" ? "article-badge" : "code-badge"}>
                        {talent.sourceType === "article" ? "技术文章" : "开源项目"}
                      </b>
                      {talent.chineseSignals.length > 0 && <b className="cn-badge">中文信息</b>}
                    </div>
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
                    <div className="finance-tags">
                      {talent.financeSignals.map((signal) => (
                        <b key={signal}>{signal}</b>
                      ))}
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

                  <div className={`talent-actions ${talent.blogUrl ? "has-blog" : ""}`}>
                    <a href={talent.profileUrl} target="_blank" rel="noreferrer">
                      查看用户
                    </a>
                    {talent.blogUrl && (
                      <a href={talent.blogUrl} target="_blank" rel="noreferrer">
                        {talent.blogSource}博客
                      </a>
                    )}
                    <a className="audit-action" href={auditUrl}>
                      送去 AI 审核 →
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={`empty-state ${searched ? "no-results" : "ready-to-search"}`}>
            <i aria-hidden="true" />
            <b>
              {searched
                ? "没有找到符合当前条件的人才"
                : "设置筛选条件，开始发现人才"}
            </b>
            <span>
              {searched
                ? "可以放宽中文信息、编程语言或活跃时间后重新搜索。"
                : "将从 GitHub、GitLab、Codeberg、Gitee、稀土掘金和 CSDN 检索公开信息。"}
            </span>
            {!searched && <small>金融底层词库始终启用</small>}
          </div>
        )}

      </section>

      <footer>
        <span>搜索只负责发现个人贡献者，最终是否入库以 AI 审核页的证据结论为准。</span>
        <a href="/audit">进入 AI 审核 →</a>
      </footer>
    </main>
  );
}
