import { NextRequest, NextResponse } from "next/server";

type PlatformKey =
  | "all"
  | "github"
  | "gitlab"
  | "codeberg"
  | "gitee"
  | "juejin"
  | "csdn";
type PlatformName = "GitHub" | "GitLab" | "Codeberg" | "Gitee" | "稀土掘金" | "CSDN";

type SearchInput = {
  keywords?: string;
  platform?: PlatformKey;
  platforms?: PlatformKey[];
  languages?: string[];
  activeWithin?: number;
  chineseOnly?: boolean;
  sort?: "updated" | "stars";
  page?: number;
};

type NormalizedInput = {
  keywords: string;
  platforms: PlatformKey[];
  languages: string[];
  activeWithin: number;
  chineseOnly: boolean;
  sort: "updated" | "stars";
  page: number;
};

type TalentResult = {
  id: string;
  platform: PlatformName;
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

const chinesePattern = /[\u3400-\u9fff]/;
const financeDictionary = [
  ["基金", "基金"],
  ["投顾", "投顾"],
  ["量化", "量化"],
  ["财富管理", "财富管理"],
  ["理财", "理财"],
  ["投资", "投资"],
  ["证券", "证券"],
  ["股票", "股票"],
  ["回测", "回测"],
  ["fintech", "FinTech"],
  ["finance", "Finance"],
  ["portfolio", "Portfolio"],
  ["investment", "Investment"],
  ["trading", "Trading"],
  ["wealth", "Wealth"],
  ["backtest", "Backtest"],
  ["quant", "Quant"],
  ["fund", "Fund"],
] as const;

function detectTechBlog(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    if (url.hostname === "juejin.cn" || url.hostname.endsWith(".juejin.cn")) {
      return { url: url.toString(), source: "稀土掘金" as const };
    }
    if (url.hostname === "blog.csdn.net" || url.hostname.endsWith(".csdn.net")) {
      return { url: url.toString(), source: "CSDN" as const };
    }
  } catch {
    return null;
  }
  return null;
}

function licenseValue(license: any): string | null {
  const identifier =
    typeof license === "string"
      ? license
      : license?.spdx_id || license?.key || license?.name;
  if (!identifier || ["NOASSERTION", "OTHER", "UNKNOWN"].includes(String(identifier).toUpperCase())) {
    return null;
  }
  return String(identifier);
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "open-source-talent-screener",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    if ([403, 429].includes(response.status)) {
      throw new Error("平台公开接口访问次数已达上限，请稍后再试。");
    }
    throw new Error(`开源平台搜索失败（${response.status}）。`);
  }
  return response.json() as Promise<T>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "open-source-talent-screener",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    if ([403, 429].includes(response.status)) {
      throw new Error("平台公开接口访问次数已达上限，请稍后再试。");
    }
    throw new Error(`内容平台搜索失败（${response.status}）。`);
  }
  return response.json() as Promise<T>;
}

function dateBoundary(months: number) {
  const date = new Date();
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
}

function isAfterBoundary(value: string | undefined, months: number) {
  return Boolean(
    value && new Date(value).getTime() >= new Date(dateBoundary(months)).getTime(),
  );
}

function tokenize(value: string) {
  const matches = value.match(/"[^"]+"|[^\s,，;；]+/g) || [];
  return matches.map((item) => item.replace(/^"|"$/g, "")).filter(Boolean).slice(0, 4);
}

function stripMarkup(value: string | undefined) {
  return (value || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function looksIndividual(name: string | undefined) {
  if (!name) return false;
  return !/(官方|公司|企业|团队|学院|研究院|实验室|社区|资讯|客服|平台|招聘)/i.test(name);
}

function normalizeArticleDate(value: unknown) {
  if (typeof value === "number" || (typeof value === "string" && /^\d{10,13}$/.test(value))) {
    const numeric = Number(value);
    return new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric).toISOString();
  }
  const parsed = value ? new Date(String(value)) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function articleQueries(keywords: string) {
  const primary = tokenize(keywords)[0];
  return primary
    ? [`${primary} 金融`, `${primary} 量化`, `${primary} 投资`]
    : ["金融 AI", "量化 投资", "基金 投顾"];
}

function technicalArticleQuality(title: string, description: string) {
  const text = `${title} ${description}`;
  const lowValueTitle =
    /(一天一个开源项目|每日开源项目|新闻|资讯|快讯|早报|晚报|日报|周报|热点速递|行业动态|融资消息|正式发布|宣布推出|官方发布|重磅发布|开源项目推荐|项目盘点|新品速览)/i;
  const aggregationSignals =
    /(盘点|汇总|合集|速览|摘要|转载|搬运|精选|推荐榜|排行榜|本周|今日|最新消息)/gi;
  const originalSignals =
    /(实战|源码解析|代码实现|架构设计|技术选型|性能优化|踩坑|复盘|从零实现|完整代码|部署实践|测试策略|基准测试|原理分析|工程化|故障排查|数据处理)/gi;
  const depthSignals =
    /(源码|代码|架构|算法|接口|API|SDK|数据库|缓存|并发|性能|测试|部署|Docker|Kubernetes|Python|Java|Go\b|Rust|TypeScript|React|SQL|RAG|Agent|模型|训练|微调|回测|因子|策略)/gi;
  const aggregationCount = new Set(text.match(aggregationSignals) || []).size;
  const originalCount = new Set(text.match(originalSignals) || []).size;
  const depthCount = new Set(text.match(depthSignals) || []).size;
  const valuable =
    !lowValueTitle.test(title) &&
    !(aggregationCount >= 2 && originalCount === 0) &&
    (originalCount >= 1 || depthCount >= 3);

  return { valuable, originalCount, depthCount };
}

function financeSignals(...texts: Array<string | string[] | undefined>) {
  const haystack = texts
    .flatMap((item) => (Array.isArray(item) ? item : [item || ""]))
    .join(" ")
    .toLowerCase();
  const signals = financeDictionary
    .filter(([term]) => {
      const normalized = term.toLowerCase();
      return /^[a-z]+$/i.test(normalized)
        ? new RegExp(`\\b${normalized}\\b`, "i").test(haystack)
        : haystack.includes(normalized);
    })
    .map(([, label]) => label)
    .slice(0, 5);
  if (
    signals.length === 1 &&
    signals[0] === "量化" &&
    !/(交易|投资|策略|回测|股票|基金|金融|因子|行情)/.test(haystack)
  ) {
    return [];
  }
  return signals;
}

function chineseSignals(...texts: Array<string | undefined>) {
  const labels = ["个人简介含中文", "项目简介含中文", "项目名称含中文"];
  return texts.reduce<string[]>((result, text, index) => {
    if (text && chinesePattern.test(text)) result.push(labels[index]);
    return result;
  }, []);
}

function languageMatches(language: string | undefined, selected: string[]) {
  if (!selected.length) return true;
  return Boolean(
    language &&
      selected.some((item) => item.toLowerCase() === language.toLowerCase()),
  );
}

function discoveryTerms(keywords: string) {
  const userTerms = tokenize(keywords);
  return [...new Set([...userTerms, "fintech", "量化", "基金", "portfolio"])].slice(0, 6);
}

function githubQueries(input: NormalizedInput) {
  const userTerms = tokenize(input.keywords).slice(0, 3);
  const userExpression =
    userTerms.length > 1
      ? `(${userTerms.map((item) => `"${item}"`).join(" OR ")})`
      : userTerms[0]
        ? `"${userTerms[0]}"`
        : "";
  const financeGroups = [
    "(fintech OR finance OR investment)",
    "(基金 OR 量化 OR 投顾)",
    "(portfolio OR wealth OR backtest)",
  ];
  return financeGroups.map((group) =>
    [
      userExpression,
      group,
      `pushed:>=${dateBoundary(input.activeWithin)}`,
      "archived:false",
      "mirror:false",
      "template:false",
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function createReasons(
  license: string,
  language: string | undefined,
  months: number,
  finance: string[],
  chinese: string[],
) {
  const reasons = [
    `${license} 开源许可证`,
    `${language || "多语言"} 项目`,
    `近 ${months} 个月有更新`,
    finance.length ? `金融信号：${finance.slice(0, 2).join("、")}` : "金融领域公开项目",
  ];
  if (chinese.length) reasons.push("发现中文公开信息");
  return reasons;
}

function dedupeProjects<T extends { projectUrl: string; profileUrl?: string }>(items: T[]) {
  return [
    ...new Map(
      items.map((item) => [`${item.profileUrl || "unknown"}::${item.projectUrl}`, item]),
    ).values(),
  ];
}

function dedupeTalentProfiles<T extends { profileUrl?: string; id: string }>(
  items: T[],
) {
  return [
    ...new Map(
      items.map((item) => [
        item.profileUrl?.replace(/\/+$/, "").toLowerCase() || item.id,
        item,
      ]),
    ).values(),
  ];
}

async function searchGitHub(input: NormalizedInput): Promise<TalentResult[]> {
  const sort = input.sort === "stars" ? "stars" : "updated";
  const payloads = await Promise.all(
    githubQueries(input).map((query) =>
      fetchJson<any>(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=${sort}&order=desc&per_page=30&page=${input.page}`,
      ).catch(() => ({ items: [] })),
    ),
  );
  const candidates = [...new Map(
    payloads
      .flatMap((payload) => payload.items || [])
      .filter(
        (repo: any) =>
          ["User", "Organization"].includes(repo.owner?.type) &&
          licenseValue(repo.license) &&
          languageMatches(repo.language, input.languages) &&
          financeSignals(repo.name, repo.description, repo.topics).length > 0,
      )
      .map((repo: any) => [repo.html_url, repo]),
  ).values()].slice(0, 24) as any[];

  const userCache = new Map<string, Promise<any>>();
  const resultGroups = await Promise.all(
    candidates.map(async (repo: any) => {
      const license = licenseValue(repo.license);
      if (!license) return [];
      const finance = financeSignals(repo.name, repo.description, repo.topics);
      const contributors =
        repo.owner.type === "User"
          ? [repo.owner]
          : await fetchJson<any[]>(
              `https://api.github.com/repos/${repo.full_name}/contributors?per_page=6&anon=false`,
            )
              .then((items) =>
                items
                  .filter(
                    (item) =>
                      item?.login &&
                      item.type === "User" &&
                      !/\[bot\]$/i.test(item.login),
                  )
                  .slice(0, 3),
              )
              .catch(() => []);

      const people = await Promise.all(
        contributors.map(async (contributor: any) => {
          if (!userCache.has(contributor.login)) {
            userCache.set(
              contributor.login,
              fetchJson<any>(
                `https://api.github.com/users/${encodeURIComponent(contributor.login)}`,
              ).catch(() => contributor),
            );
          }
          const user = await userCache.get(contributor.login);
          if (!user || user.type !== "User" || /\[bot\]$/i.test(user.login)) return null;
          const chinese = chineseSignals(user.bio, repo.description, repo.name);
          const blog = detectTechBlog(user.blog);
          if (blog) chinese.push(`关联${blog.source}博客`);
          if (input.chineseOnly && !chinese.length) return null;
          const matchReasons = createReasons(
            license,
            repo.language,
            input.activeWithin,
            finance,
            chinese,
          );
          if (repo.owner.type === "Organization") {
            matchReasons.unshift("组织开源项目中的可核验个人贡献者");
          }
          return {
            id: `github:${user.login}:${repo.id}`,
            platform: "GitHub" as const,
            sourceType: "code" as const,
            name: user.name || user.login,
            username: user.login,
            avatarUrl: user.avatar_url,
            profileUrl: user.html_url,
            blogUrl: blog?.url,
            blogSource: blog?.source,
            projectName: repo.full_name,
            projectUrl: repo.html_url,
            description: repo.description || "暂无项目简介",
            contact: user.email || undefined,
            location: user.location || undefined,
            language: repo.language || undefined,
            stars: repo.stargazers_count || 0,
            updatedAt: repo.pushed_at || repo.updated_at,
            license,
            chineseSignals: chinese,
            financeSignals: finance,
            matchReasons,
          };
        }),
      );
      return people.filter(Boolean) as TalentResult[];
    }),
  );
  return resultGroups.flat();
}

async function searchGitLab(input: NormalizedInput): Promise<TalentResult[]> {
  const terms = discoveryTerms(input.keywords);
  const payloads = await Promise.all(
    terms.map((term) =>
      fetchJson<any[]>(
        `https://gitlab.com/api/v4/projects?search=${encodeURIComponent(term)}&visibility=public&simple=true&order_by=${input.sort === "stars" ? "star_count" : "last_activity_at"}&sort=desc&per_page=20&page=${input.page}`,
      ).catch(() => []),
    ),
  );
  const projects = [...new Map(
    payloads
      .flat()
      .filter(
        (project: any) =>
          project.namespace?.kind === "user" &&
          isAfterBoundary(project.last_activity_at, input.activeWithin) &&
          financeSignals(project.name, project.description, project.tag_list).length > 0,
      )
      .map((project: any) => [project.web_url, project]),
  ).values()].slice(0, 24) as any[];

  const results = await Promise.all(
    projects.map(async (project: any) => {
      const [fullProject, users, languages] = await Promise.all([
        fetchJson<any>(
          `https://gitlab.com/api/v4/projects/${project.id}?license=true`,
        ).catch(() => project),
        fetchJson<any[]>(
          `https://gitlab.com/api/v4/users?username=${encodeURIComponent(project.namespace.path)}`,
        ).catch(() => []),
        fetchJson<Record<string, number>>(
          `https://gitlab.com/api/v4/projects/${project.id}/languages`,
        ).catch(() => ({})),
      ]);
      const user = users.find(
        (item) => item.username.toLowerCase() === project.namespace.path.toLowerCase(),
      );
      const license = licenseValue(fullProject.license);
      if (!user || user.bot || !license) return null;
      const dominantLanguage =
        Object.entries(languages).sort((a, b) => b[1] - a[1])[0]?.[0] || undefined;
      if (!languageMatches(dominantLanguage, input.languages)) return null;
      const chinese = chineseSignals(user.bio, project.description, project.name);
      const blog = detectTechBlog(user.website_url);
      if (blog) chinese.push(`关联${blog.source}博客`);
      if (input.chineseOnly && !chinese.length) return null;
      const finance = financeSignals(project.name, project.description, project.tag_list);
      return {
        id: `gitlab:${user.username}:${project.id}`,
        platform: "GitLab" as const,
        sourceType: "code" as const,
        name: user.name || user.username,
        username: user.username,
        avatarUrl: user.avatar_url,
        profileUrl: user.web_url,
        blogUrl: blog?.url,
        blogSource: blog?.source,
        projectName: project.path_with_namespace,
        projectUrl: project.web_url,
        description: project.description || "暂无项目简介",
        contact: user.public_email || undefined,
        location: user.location || undefined,
        language: dominantLanguage,
        stars: project.star_count || 0,
        updatedAt: project.last_activity_at,
        license,
        chineseSignals: chinese,
        financeSignals: finance,
        matchReasons: createReasons(
          license,
          dominantLanguage,
          input.activeWithin,
          finance,
          chinese,
        ),
      };
    }),
  );
  return results.filter(Boolean) as TalentResult[];
}

async function searchCodeberg(input: NormalizedInput): Promise<TalentResult[]> {
  const terms = discoveryTerms(input.keywords);
  const payloads = await Promise.all(
    terms.map((term) =>
      fetchJson<any>(
        `https://codeberg.org/api/v1/repos/search?q=${encodeURIComponent(term)}&includeDesc=true&limit=30&page=${input.page}`,
      ).catch(() => ({ data: [] })),
    ),
  );
  const repositories = [...new Map(
    payloads
      .flatMap((payload) => payload.data || [])
      .filter(
        (repo: any) =>
          !repo.fork &&
          !repo.mirror &&
          !repo.archived &&
          licenseValue(repo.license) &&
          isAfterBoundary(repo.updated_at, input.activeWithin) &&
          languageMatches(repo.language, input.languages) &&
          financeSignals(repo.name, repo.description, repo.topics).length > 0,
      )
      .map((repo: any) => [repo.html_url, repo]),
  ).values()].slice(0, 24) as any[];

  const results = await Promise.all(
    repositories.map(async (repo: any) => {
      const user = await fetchJson<any>(
        `https://codeberg.org/api/v1/users/${encodeURIComponent(repo.owner.login)}`,
      ).catch(() => null);
      const license = licenseValue(repo.license);
      if (!user || !license || user.login !== repo.owner.login) return null;
      const chinese = chineseSignals(user.description, repo.description, repo.name);
      const blog = detectTechBlog(user.website);
      if (blog) chinese.push(`关联${blog.source}博客`);
      if (input.chineseOnly && !chinese.length) return null;
      const finance = financeSignals(repo.name, repo.description, repo.topics);
      return {
        id: `codeberg:${user.login}:${repo.id}`,
        platform: "Codeberg" as const,
        sourceType: "code" as const,
        name: user.full_name || user.login,
        username: user.login,
        avatarUrl: user.avatar_url,
        profileUrl: `https://codeberg.org/${user.login}`,
        blogUrl: blog?.url,
        blogSource: blog?.source,
        projectName: repo.full_name,
        projectUrl: repo.html_url,
        description: repo.description || "暂无项目简介",
        contact: user.email || undefined,
        location: user.location || undefined,
        language: repo.language || undefined,
        stars: repo.stars_count || 0,
        updatedAt: repo.updated_at,
        license,
        chineseSignals: chinese,
        financeSignals: finance,
        matchReasons: createReasons(
          license,
          repo.language,
          input.activeWithin,
          finance,
          chinese,
        ),
      };
    }),
  );
  return results.filter(Boolean) as TalentResult[];
}

async function searchGitee(input: NormalizedInput): Promise<TalentResult[]> {
  const terms = discoveryTerms(input.keywords);
  const payloads = await Promise.all(
    terms.map((term) =>
      fetchJson<any[]>(
        `https://gitee.com/api/v5/search/repositories?q=${encodeURIComponent(term)}&page=${input.page}&per_page=20&sort=${input.sort === "stars" ? "stars_count" : "last_push_at"}&order=desc`,
      ).catch(() => []),
    ),
  );
  const repositories = [...new Map(
    payloads
      .flat()
      .filter(
        (repo: any) =>
          !repo.fork &&
          !repo.mirror &&
          licenseValue(repo.license) &&
          isAfterBoundary(repo.pushed_at || repo.updated_at, input.activeWithin) &&
          languageMatches(repo.language, input.languages) &&
          financeSignals(repo.name, repo.description).length > 0,
      )
      .map((repo: any) => [repo.html_url, repo]),
  ).values()].slice(0, 24) as any[];

  const results = await Promise.all(
    repositories.map(async (repo: any) => {
      const username = repo.owner?.login || repo.owner?.name;
      if (!username) return null;
      const user = await fetchJson<any>(
        `https://gitee.com/api/v5/users/${encodeURIComponent(username)}`,
      ).catch(() => null);
      const license = licenseValue(repo.license);
      if (!user || !license || user.type === "Organization") return null;
      const chinese = chineseSignals(user.bio, repo.description, repo.name);
      const blog = detectTechBlog(user.blog);
      if (blog) chinese.push(`关联${blog.source}博客`);
      if (input.chineseOnly && !chinese.length) return null;
      const finance = financeSignals(repo.name, repo.description);
      return {
        id: `gitee:${user.login || username}:${repo.id}`,
        platform: "Gitee" as const,
        sourceType: "code" as const,
        name: user.name || user.login || username,
        username: user.login || username,
        avatarUrl: user.avatar_url,
        profileUrl: user.html_url || `https://gitee.com/${username}`,
        blogUrl: blog?.url,
        blogSource: blog?.source,
        projectName: repo.full_name,
        projectUrl: repo.html_url,
        description: repo.description || "暂无项目简介",
        contact: user.email || undefined,
        location: user.address || undefined,
        language: repo.language || undefined,
        stars: repo.stargazers_count || 0,
        updatedAt: repo.pushed_at || repo.updated_at,
        license,
        chineseSignals: chinese,
        financeSignals: finance,
        matchReasons: createReasons(
          license,
          repo.language,
          input.activeWithin,
          finance,
          chinese,
        ),
      };
    }),
  );
  return results.filter(Boolean) as TalentResult[];
}

async function searchJuejin(input: NormalizedInput): Promise<TalentResult[]> {
  const payloads = await Promise.all(
    articleQueries(input.keywords).map((term) =>
      postJson<any>("https://api.juejin.cn/search_api/v1/search", {
        key_word: term,
        id_type: 0,
        cursor: String((input.page - 1) * 20),
        limit: 20,
        search_type: 0,
      }).catch(() => ({ data: [] })),
    ),
  );
  const rawItems = payloads.flatMap((payload) => payload.data || []);
  const results = rawItems
    .map((item: any) => {
      const model = item.result_model || item;
      const article = model.article_info || model.article?.article_info || model;
      const author = model.author_user_info || model.article?.author_user_info || {};
      const articleId = article.article_id || model.article_id;
      const title = stripMarkup(article.title || model.title);
      const description = stripMarkup(article.brief_content || model.brief_content);
      const username = author.user_name || author.user_id;
      const finance = financeSignals(title, description, article.tag_ids);
      const quality = technicalArticleQuality(title, description);
      if (
        !articleId ||
        !username ||
        !looksIndividual(author.user_name || username) ||
        !finance.length ||
        !quality.valuable
      ) {
        return null;
      }
      const updatedAt = new Date(
        Number(article.mtime || article.ctime || Date.now() / 1000) * 1000,
      ).toISOString();
      if (!isAfterBoundary(updatedAt, input.activeWithin)) return null;
      const chinese = ["中文技术文章"];
      return {
        id: `juejin:${author.user_id || username}:${articleId}`,
        platform: "稀土掘金" as const,
        sourceType: "article" as const,
        name: author.user_name || username,
        username,
        avatarUrl: author.avatar_large || author.avatar,
        profileUrl: `https://juejin.cn/user/${author.user_id || username}`,
        projectName: title,
        projectUrl: `https://juejin.cn/post/${articleId}`,
        description: description || "公开技术文章",
        location: undefined,
        language: "技术写作",
        stars: Number(article.digg_count || article.view_count || 0),
        updatedAt,
        license: "公开技术文章",
        chineseSignals: chinese,
        financeSignals: finance,
        matchReasons: [
          "稀土掘金个人作者",
          `金融信号：${finance.slice(0, 2).join("、")}`,
          `技术深度信号：${quality.originalCount + quality.depthCount} 项`,
          `近 ${input.activeWithin} 个月发布`,
          "已过滤新闻搬运与项目推荐类内容",
        ],
      };
    })
    .filter(Boolean) as TalentResult[];
  return dedupeProjects(results).slice(0, 30);
}

async function searchCsdn(input: NormalizedInput): Promise<TalentResult[]> {
  const payloads = await Promise.all(
    articleQueries(input.keywords).map((term) =>
      fetchJson<any>(
        `https://so.csdn.net/api/v3/search?q=${encodeURIComponent(term)}&t=blog&p=${input.page}&s=0&tm=0&lv=-1&ft=0&l=&u=&platform=pc`,
      ).catch(() => ({ result_vos: [] })),
    ),
  );
  const rawItems = payloads.flatMap(
    (payload) => payload.result_vos || payload.data || payload.result || [],
  );
  const results = rawItems
    .map((item: any, index: number) => {
      const title = stripMarkup(item.title);
      const description = stripMarkup(item.description || item.content);
      const username = item.user_name || item.nickname || item.author;
      const articleUrl = item.url || item.article_url;
      const finance = financeSignals(title, description, item.tag);
      const quality = technicalArticleQuality(title, description);
      if (
        !articleUrl ||
        !username ||
        !looksIndividual(username) ||
        !finance.length ||
        !quality.valuable
      ) {
        return null;
      }
      const updatedAt = normalizeArticleDate(
        item.created_at || item.create_time || item.date,
      );
      if (!isAfterBoundary(updatedAt, input.activeWithin)) return null;
      const profileUrl =
        item.user_url ||
        item.author_url ||
        `https://blog.csdn.net/${encodeURIComponent(username)}`;
      return {
        id: `csdn:${username}:${item.id || index}:${input.page}`,
        platform: "CSDN" as const,
        sourceType: "article" as const,
        name: username,
        username,
        avatarUrl: item.avatar || item.user_avatar,
        profileUrl,
        projectName: title,
        projectUrl: articleUrl,
        description: description || "公开技术文章",
        language: "技术写作",
        stars: Number(item.digg || item.view || item.view_count || 0),
        updatedAt,
        license: "公开技术文章",
        chineseSignals: ["中文技术文章"],
        financeSignals: finance,
        matchReasons: [
          "CSDN 个人作者",
          `金融信号：${finance.slice(0, 2).join("、")}`,
          `技术深度信号：${quality.originalCount + quality.depthCount} 项`,
          `近 ${input.activeWithin} 个月发布`,
          "已过滤新闻搬运与低原创信息",
        ],
      };
    })
    .filter(Boolean) as TalentResult[];
  return dedupeProjects(results).slice(0, 30);
}

export async function POST(request: NextRequest) {
  try {
    const raw = (await request.json()) as SearchInput;
    const input: NormalizedInput = {
      keywords: raw.keywords?.trim() || "",
      platforms: Array.isArray(raw.platforms)
        ? raw.platforms.filter((item) =>
            ["github", "gitlab", "codeberg", "gitee", "juejin", "csdn"].includes(item),
          )
        : raw.platform && raw.platform !== "all"
          ? [raw.platform]
          : ["github", "gitlab", "codeberg", "gitee", "juejin", "csdn"],
      languages: Array.isArray(raw.languages)
        ? raw.languages.filter((item) => typeof item === "string").slice(0, 8)
        : [],
      activeWithin: Math.min(36, Math.max(1, Number(raw.activeWithin) || 12)),
      chineseOnly: Boolean(raw.chineseOnly),
      sort: raw.sort === "stars" ? "stars" : "updated",
      page: Math.min(5, Math.max(1, Number(raw.page) || 1)),
    };

    const tasks: Array<Promise<TalentResult[]>> = [];
    if (!input.platforms.length) throw new Error("请至少选择一个搜索平台。");
    if (input.platforms.includes("github")) tasks.push(searchGitHub(input));
    if (input.platforms.includes("gitlab")) tasks.push(searchGitLab(input));
    if (input.platforms.includes("codeberg")) tasks.push(searchCodeberg(input));
    if (input.platforms.includes("gitee")) tasks.push(searchGitee(input));
    if (input.platforms.includes("juejin")) tasks.push(searchJuejin(input));
    if (input.platforms.includes("csdn")) tasks.push(searchCsdn(input));

    const settled = await Promise.allSettled(tasks);
    const availableResults = settled.flatMap((item) =>
      item.status === "fulfilled" ? item.value : [],
    );
    if (!availableResults.length && settled.every((item) => item.status === "rejected")) {
      const firstFailure = settled.find((item) => item.status === "rejected");
      throw firstFailure && firstFailure.status === "rejected"
        ? firstFailure.reason
        : new Error("搜索失败。");
    }
    const rankedResults = dedupeProjects(availableResults);
    rankedResults.sort((a, b) =>
      input.sort === "stars"
        ? b.stars - a.stars
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    const results = dedupeTalentProfiles(rankedResults);

    return NextResponse.json({
      results: results.slice(0, 6),
      meta: {
        count: Math.min(results.length, 6),
        page: input.page,
        hasMore: input.page < 5 && results.length >= 6,
        platforms: [...new Set(results.map((item) => item.platform))],
        failedPlatforms: settled
          .map((item, index) => (item.status === "rejected" ? index : -1))
          .filter((index) => index >= 0),
        note: "金融词库已启用；代码平台会从个人项目及组织项目贡献记录中识别个人用户，内容平台返回个人技术作者与文章。",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "搜索失败，请稍后重试。" },
      { status: 400 },
    );
  }
}
